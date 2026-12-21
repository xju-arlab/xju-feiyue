"""Real HTTP coverage for /classes/me/textbooks/* (ordering, payment, pickup, CXG sync, CSV)."""
# ruff: noqa: RUF001

from __future__ import annotations

import csv
import io
from datetime import UTC, datetime, timedelta

import pytest
from PIL import Image

from app.services import textbooks as svc
from app.services.auth import create_access_token

ROOT = "/classes/me/textbooks"

COMMITTEE_SID = "20240001001"
MEMBER1_SID = "20240001002"
MEMBER2_SID = "20240001003"
ADMIN_MEMBER_SID = "20240001004"
OTHER_COMMITTEE_SID = "20240002001"
CLASSLESS_SID = "20240003001"
ADMIN_NO_CLASS_SID = "20240009001"


def auth(sid: str = COMMITTEE_SID) -> dict[str, str]:
    return {"Authorization": f"Bearer {create_access_token(sid)}"}


def make_image_bytes(fmt: str = "PNG", size: tuple[int, int] = (16, 16)) -> bytes:
    buf = io.BytesIO()
    color = (40, 120, 80)
    Image.new("RGB", size, color).save(buf, format=fmt)
    return buf.getvalue()


@pytest.fixture(autouse=True)
def isolated_upload_root(tmp_path, monkeypatch):
    upload_dir = tmp_path / "textbooks"
    monkeypatch.setattr(svc, "UPLOAD_ROOT", upload_dir)
    return upload_dir


async def create_campaign(client, sid: str = COMMITTEE_SID, **overrides) -> dict:
    payload = {
        "title": "2026 秋季教材征订",
        "semester": "2026-2027-1",
        "deadlineAt": (datetime.now(UTC) + timedelta(days=7)).isoformat(),
        "notice": "请按需勾选教材",
    } | overrides
    r = await client.post(ROOT, json=payload, headers=auth(sid))
    assert r.status_code == 201, r.text
    return r.json()


async def add_book(client, campaign_id: str, sid: str = COMMITTEE_SID, **overrides) -> dict:
    payload = {
        "courseName": "操作系统",
        "courseType": "必修",
        "teacher": "张老师",
        "title": "计算机操作系统（第四版）",
        "isbn": "9787560633503",
        "publisher": "西安电子科技大学出版社",
        "author": "汤小丹",
        "edition": "第4版",
        "estimatedPrice": 50.0,
        "mandatory": False,
    } | overrides
    r = await client.post(f"{ROOT}/{campaign_id}/books", json=payload, headers=auth(sid))
    assert r.status_code == 201, r.text
    return r.json()


# ---------------------------------------------------------------------------
# 1. Campaign CRUD, stage transitions, timezone, permissions, class isolation
# ---------------------------------------------------------------------------


async def test_campaign_crud_stages_timezone_and_permissions(client, class_setup):
    # Unauthenticated -> 401; classless / classless-admin -> 403
    assert (await client.get(ROOT)).status_code == 401
    for sid in (CLASSLESS_SID, ADMIN_NO_CLASS_SID):
        assert (await client.get(ROOT, headers=auth(sid))).status_code == 403
        assert (
            await client.post(ROOT, json={"title": "x"}, headers=auth(sid))
        ).status_code == 403

    # Whitespace-only title rejected with 422
    assert (
        await client.post(ROOT, json={"title": "   "}, headers=auth())
    ).status_code == 422

    # +08:00 timezone must normalize to UTC on SQLite (no 8h drift)
    created = await create_campaign(
        client,
        deadlineAt="2026-11-12T23:59:00+08:00",
        platformDeadlineAt="2026-11-15T18:00:00+08:00",
    )
    cid = created["id"]
    assert created["deadlineAt"] == "2026-11-12T15:59:00Z"
    assert created["platformDeadlineAt"] == "2026-11-15T10:00:00Z"
    assert created["stage"] == "collecting"
    assert created["canManage"] is True
    assert created["members"] is not None and len(created["members"]) == 4

    # List visibility + canManage flag for member vs committee vs admin_member
    for sid, expected_mgr in [
        (MEMBER1_SID, False),
        (COMMITTEE_SID, True),
        (ADMIN_MEMBER_SID, True),
    ]:
        lst = await client.get(ROOT, headers=auth(sid))
        assert lst.status_code == 200
        body = lst.json()
        assert body["canManage"] is expected_mgr
        assert len(body["items"]) == 1
        assert body["items"][0]["id"] == cid

    # Non-committee GET /{id} hides members list
    member_detail = await client.get(f"{ROOT}/{cid}", headers=auth(MEMBER1_SID))
    assert member_detail.status_code == 200
    assert member_detail.json()["canManage"] is False
    assert member_detail.json()["members"] is None

    # Admin who belongs to the class can update stages & clear deadlineAt
    for next_stage in ("locked", "paying", "distributing", "archived", "collecting"):
        upd = await client.patch(
            f"{ROOT}/{cid}",
            json={"stage": next_stage, "paymentNote": f"stage:{next_stage}"},
            headers=auth(ADMIN_MEMBER_SID),
        )
        assert upd.status_code == 200, upd.text
        assert upd.json()["stage"] == next_stage
        assert upd.json()["paymentNote"] == f"stage:{next_stage}"

    cleared = await client.patch(
        f"{ROOT}/{cid}", json={"deadlineAt": None}, headers=auth()
    )
    assert cleared.status_code == 200
    assert cleared.json()["deadlineAt"] is None

    # Non-committee 403 on all committee endpoints
    detail_with_book = await add_book(client, cid)
    bid = detail_with_book["books"][0]["id"]
    png = make_image_bytes("PNG")
    m_headers = auth(MEMBER1_SID)

    assert (await client.post(ROOT, json={"title": "nope"}, headers=m_headers)).status_code == 403
    assert (
        await client.post(
            f"{ROOT}/sync-cxg",
            json={
                "books": [
                    {"cxgColKey": "k1", "courseName": "C", "title": "T"}
                ]
            },
            headers=m_headers,
        )
    ).status_code == 403
    assert (await client.patch(f"{ROOT}/{cid}", json={"title": "x"}, headers=m_headers)).status_code == 403
    assert (await client.delete(f"{ROOT}/{cid}", headers=m_headers)).status_code == 403
    assert (
        await client.post(
            f"{ROOT}/{cid}/books",
            json={"courseName": "C", "title": "T"},
            headers=m_headers,
        )
    ).status_code == 403
    assert (
        await client.patch(f"{ROOT}/{cid}/books/{bid}", json={"title": "T2"}, headers=m_headers)
    ).status_code == 403
    assert (
        await client.post(
            f"{ROOT}/{cid}/books/batch-prices",
            json={"items": [{"bookId": bid, "finalPrice": 10.0}]},
            headers=m_headers,
        )
    ).status_code == 403
    assert (await client.delete(f"{ROOT}/{cid}/books/{bid}", headers=m_headers)).status_code == 403
    assert (
        await client.post(
            f"{ROOT}/{cid}/books/{bid}/actual-cover",
            files={"file": ("c.png", png, "image/png")},
            headers=m_headers,
        )
    ).status_code == 403
    assert (
        await client.post(
            f"{ROOT}/{cid}/qr/wechat",
            files={"file": ("qr.png", png, "image/png")},
            headers=m_headers,
        )
    ).status_code == 403
    assert (
        await client.put(
            f"{ROOT}/{cid}/orders/{MEMBER2_SID}",
            json={"mode": "all"},
            headers=m_headers,
        )
    ).status_code == 403
    assert (
        await client.patch(
            f"{ROOT}/{cid}/orders/{MEMBER2_SID}/payment",
            json={"paymentStatus": "verified"},
            headers=m_headers,
        )
    ).status_code == 403
    assert (
        await client.patch(
            f"{ROOT}/{cid}/orders/{MEMBER2_SID}/pickup",
            json={"pickupAll": True},
            headers=m_headers,
        )
    ).status_code == 403
    assert (await client.get(f"{ROOT}/{cid}/cxg-sync-payload", headers=m_headers)).status_code == 403
    assert (await client.get(f"{ROOT}/{cid}/export", headers=m_headers)).status_code == 403

    # Delete campaign succeeds and removes it from list
    deleted = await client.delete(f"{ROOT}/{cid}", headers=auth())
    assert deleted.status_code == 204
    assert (await client.get(ROOT, headers=auth())).json()["items"] == []
    assert (await client.get(f"{ROOT}/{cid}", headers=auth())).status_code == 404


async def test_class_isolation_across_two_classes(client, class_setup):
    c1 = await create_campaign(client)
    c1_id = c1["id"]
    b1_id = (await add_book(client, c1_id))["books"][0]["id"]
    other = auth(OTHER_COMMITTEE_SID)
    png = make_image_bytes("PNG")

    # Class 2 cannot list, inspect, modify, order, pay, sync, or export class 1's campaign
    assert (await client.get(ROOT, headers=other)).json()["items"] == []
    assert (await client.get(f"{ROOT}/{c1_id}", headers=other)).status_code == 404
    assert (await client.patch(f"{ROOT}/{c1_id}", json={"title": "hijack"}, headers=other)).status_code == 404
    assert (await client.delete(f"{ROOT}/{c1_id}", headers=other)).status_code == 404
    assert (
        await client.post(
            f"{ROOT}/sync-cxg",
            json={
                "campaignId": c1_id,
                "books": [{"cxgColKey": "k1", "courseName": "C", "title": "T"}],
            },
            headers=other,
        )
    ).status_code == 404
    assert (
        await client.post(
            f"{ROOT}/{c1_id}/books",
            json={"courseName": "C", "title": "T"},
            headers=other,
        )
    ).status_code == 404
    assert (
        await client.patch(f"{ROOT}/{c1_id}/books/{b1_id}", json={"title": "x"}, headers=other)
    ).status_code == 404
    assert (
        await client.post(
            f"{ROOT}/{c1_id}/books/batch-prices",
            json={"items": [{"bookId": b1_id, "finalPrice": 1.0}]},
            headers=other,
        )
    ).status_code == 404
    assert (await client.delete(f"{ROOT}/{c1_id}/books/{b1_id}", headers=other)).status_code == 404
    assert (
        await client.post(
            f"{ROOT}/{c1_id}/books/{b1_id}/actual-cover",
            files={"file": ("c.png", png, "image/png")},
            headers=other,
        )
    ).status_code == 404
    assert (
        await client.post(
            f"{ROOT}/{c1_id}/qr/wechat",
            files={"file": ("q.png", png, "image/png")},
            headers=other,
        )
    ).status_code == 404
    assert (
        await client.put(f"{ROOT}/{c1_id}/my-order", json={"mode": "all"}, headers=other)
    ).status_code == 404
    assert (
        await client.post(f"{ROOT}/{c1_id}/my-payment", data={"payment_ref": "x"}, headers=other)
    ).status_code == 404
    assert (
        await client.put(
            f"{ROOT}/{c1_id}/orders/{MEMBER1_SID}", json={"mode": "all"}, headers=other
        )
    ).status_code == 404
    assert (
        await client.patch(
            f"{ROOT}/{c1_id}/orders/{MEMBER1_SID}/payment",
            json={"paymentStatus": "verified"},
            headers=other,
        )
    ).status_code == 404
    assert (
        await client.patch(
            f"{ROOT}/{c1_id}/orders/{MEMBER1_SID}/pickup",
            json={"pickupAll": True},
            headers=other,
        )
    ).status_code == 404
    assert (await client.get(f"{ROOT}/{c1_id}/cxg-sync-payload", headers=other)).status_code == 404
    assert (await client.get(f"{ROOT}/{c1_id}/export", headers=other)).status_code == 404

    # Class 1 committee cannot target class 2's student on order / payment / pickup routes
    assert (
        await client.put(
            f"{ROOT}/{c1_id}/orders/{OTHER_COMMITTEE_SID}",
            json={"mode": "all"},
            headers=auth(),
        )
    ).status_code == 404
    assert (
        await client.patch(
            f"{ROOT}/{c1_id}/orders/{OTHER_COMMITTEE_SID}/payment",
            json={"paymentStatus": "verified"},
            headers=auth(),
        )
    ).status_code == 404
    assert (
        await client.patch(
            f"{ROOT}/{c1_id}/orders/{OTHER_COMMITTEE_SID}/pickup",
            json={"pickupAll": True},
            headers=auth(),
        )
    ).status_code == 404


# ---------------------------------------------------------------------------
# 2. Discount inference, book delete cleanup & POST /sync-cxg idempotency
# ---------------------------------------------------------------------------


async def test_book_discount_inference_and_delete_cleanup(client, class_setup):
    c = await create_campaign(client)
    cid = c["id"]

    # Political book without explicit discountRate infers 1.0; regular book infers 0.78
    d1 = await add_book(
        client,
        cid,
        courseName="习近平新时代中国特色社会主义思想概论",
        title="习近平新时代中国特色社会主义思想概论",
        estimatedPrice=30.0,
    )
    d2 = await add_book(
        client,
        cid,
        courseName="计算机网络",
        title="计算机网络（第八版）",
        estimatedPrice=0.0,
    )
    b_pol, b_net = d2["books"][0], d2["books"][1]
    assert b_pol["discountRate"] == 1.0
    assert b_pol["estimatedDiscountedPrice"] == 30.0
    assert b_net["discountRate"] == 0.78
    assert b_net["estimatedDiscountedPrice"] is None
    assert d1["books"][0]["id"] == b_pol["id"]

    # Member orders all -> 2 books -> delete one -> myBookCount updates cleanly
    r_ord = await client.put(
        f"{ROOT}/{cid}/my-order", json={"mode": "all"}, headers=auth(MEMBER1_SID)
    )
    assert r_ord.status_code == 200
    assert r_ord.json()["myOrder"]["estimatedHasUnpriced"] is True

    r_del = await client.delete(f"{ROOT}/{cid}/books/{b_net['id']}", headers=auth())
    assert r_del.status_code == 200
    assert len(r_del.json()["books"]) == 1

    lst = await client.get(ROOT, headers=auth(MEMBER1_SID))
    assert lst.json()["items"][0]["myBookCount"] == 1
    assert lst.json()["items"][0]["bookCount"] == 1


async def test_sync_cxg_idempotency_preserves_prices_covers_and_orders(client, class_setup):
    # First sync creates campaign + 2 books (and deduplicates duplicate cxgColKey + roster)
    payload1 = {
        "title": "2026-2027第一学期教材征订",
        "semester": "2026-2027-1",
        "cxgAccount": "cl_cs24_3",
        "platformDeadlineAt": "2026-09-10T23:59:00+08:00",
        "cxgRosterSids": [COMMITTEE_SID, MEMBER1_SID, MEMBER1_SID, "  "],
        "books": [
            {
                "cxgColKey": "100_200_300_9787040000001",
                "cxgBookId": "4416919",
                "courseName": "编译原理",
                "teacher": "李老师",
                "title": "编译原理（第3版）",
                "isbn": "9787040000001",
                "officialCoverUrl": "https://oss0-cdn.changxianggu.com/book/cover/1.jpg",
                "samplePdfUrl": "https://oss0.changxianggu.com/book/chapter/1.pdf",
                "estimatedPrice": 60.0,
                "mandatory": False,
            },
            {
                # Duplicate cxgColKey in same payload must update, not create a 2nd row
                "cxgColKey": "100_200_300_9787040000001",
                "cxgBookId": "4416919",
                "courseName": "编译原理",
                "teacher": "李老师",
                "title": "编译原理（第3版）",
                "estimatedPrice": 62.0,
                "mandatory": False,
            },
            {
                "cxgColKey": "101_201_301_9787040000002",
                "cxgBookId": "4416920",
                "courseName": "马克思主义基本原理",
                "teacher": "王老师",
                "title": "马克思主义基本原理（2023年版）",
                "estimatedPrice": 28.0,
                "mandatory": True,
            },
        ],
    }
    r1 = await client.post(f"{ROOT}/sync-cxg", json=payload1, headers=auth())
    assert r1.status_code == 200, r1.text
    d1 = r1.json()
    cid = d1["id"]
    assert len(d1["books"]) == 2
    assert d1["cxgRosterCount"] == 2
    assert d1["platformDeadlineAt"] == "2026-09-10T15:59:00Z"

    b_comp, b_marx = d1["books"][0], d1["books"][1]
    assert b_comp["estimatedPrice"] == 62.0
    assert b_comp["discountRate"] == 0.78
    assert b_marx["discountRate"] == 1.0
    assert b_marx["mandatory"] is True

    # Roster membership flag check
    members_by_sid = {m["sid"]: m for m in d1["members"]}
    assert members_by_sid[MEMBER1_SID]["inCxgRoster"] is True
    assert members_by_sid[MEMBER2_SID]["inCxgRoster"] is False

    # Committee sets finalPrice, editionChangeNote, actualCoverUrl; student orders & picks up
    await client.patch(
        f"{ROOT}/{cid}/books/{b_comp['id']}",
        json={"finalPrice": 46.8, "editionChangeNote": "出版社发新版第4版"},
        headers=auth(),
    )
    r_cov = await client.post(
        f"{ROOT}/{cid}/books/{b_comp['id']}/actual-cover",
        files={"file": ("real.jpg", make_image_bytes("JPEG"), "image/jpeg")},
        headers=auth(),
    )
    assert r_cov.status_code == 200
    saved_cover_url = r_cov.json()["books"][0]["actualCoverUrl"]
    assert saved_cover_url is not None and saved_cover_url.endswith(".webp")

    await client.put(
        f"{ROOT}/{cid}/my-order", json={"mode": "all"}, headers=auth(MEMBER1_SID)
    )
    await client.patch(
        f"{ROOT}/{cid}/orders/{MEMBER1_SID}/pickup",
        json={"bookId": b_comp["id"], "pickedUp": True},
        headers=auth(),
    )

    # Re-sync with same cxgAccount: updates title/estimatedPrice, adds 3rd book, omits mandatory on b_marx
    payload2 = {
        "cxgAccount": "cl_cs24_3",
        "cxgRosterSids": [COMMITTEE_SID, MEMBER1_SID, MEMBER2_SID],
        "books": [
            {
                "cxgColKey": "100_200_300_9787040000001",
                "courseName": "编译原理",
                "teacher": "李老师",
                "title": "编译原理（第3版·修订）",
                "estimatedPrice": 65.0,
            },
            {
                "cxgColKey": "101_201_301_9787040000002",
                "courseName": "马克思主义基本原理",
                "teacher": "王老师",
                "title": "马克思主义基本原理（2023年版）",
                "estimatedPrice": 28.0,
            },
            {
                "cxgColKey": "102_202_302_9787040000003",
                "courseName": "软件工程",
                "teacher": "赵老师",
                "title": "软件工程导论",
                "estimatedPrice": 40.0,
            },
        ],
    }
    r2 = await client.post(f"{ROOT}/sync-cxg", json=payload2, headers=auth())
    assert r2.status_code == 200, r2.text
    d2 = r2.json()
    assert d2["id"] == cid
    assert len(d2["books"]) == 3
    assert d2["cxgRosterCount"] == 3

    b_comp_after = next(b for b in d2["books"] if b["cxgColKey"] == "100_200_300_9787040000001")
    b_marx_after = next(b for b in d2["books"] if b["cxgColKey"] == "101_201_301_9787040000002")
    assert b_comp_after["id"] == b_comp["id"]
    assert b_comp_after["title"] == "编译原理（第3版·修订）"
    assert b_comp_after["estimatedPrice"] == 65.0
    assert b_comp_after["finalPrice"] == 46.8
    assert b_comp_after["actualCoverUrl"] == saved_cover_url
    assert b_comp_after["editionChangeNote"] == "出版社发新版第4版"
    assert b_marx_after["mandatory"] is True  # preserved when omitted on re-sync

    # Existing student selections & pickup status preserved
    m1 = next(m for m in d2["members"] if m["sid"] == MEMBER1_SID)
    assert set(m1["bookIds"]) == {b_comp["id"], b_marx["id"]}
    assert m1["pickedUpBookIds"] == [b_comp["id"]]


# ---------------------------------------------------------------------------
# 3. Student ordering (3 modes only), mandatory lock, deadline & stage locks
# ---------------------------------------------------------------------------


async def test_ordering_modes_mandatory_lock_and_overrides(client, class_setup):
    c = await create_campaign(client)
    cid = c["id"]
    await add_book(client, cid, title="必选教材A", mandatory=True, estimatedPrice=40.0)
    await add_book(client, cid, title="可选教材B", mandatory=False, estimatedPrice=50.0)
    detail = await add_book(client, cid, title="可选教材C", mandatory=False, estimatedPrice=60.0)
    b_mand, b_opt1, b_opt2 = detail["books"]

    # Invalid mode `required_only` must be rejected (422) — ONLY 3 modes exist
    assert (
        await client.put(
            f"{ROOT}/{cid}/my-order",
            json={"mode": "required_only"},
            headers=auth(MEMBER1_SID),
        )
    ).status_code == 422

    # mode="partial" with empty or invalid bookIds rejected (400)
    assert (
        await client.put(
            f"{ROOT}/{cid}/my-order",
            json={"mode": "partial", "bookIds": []},
            headers=auth(MEMBER1_SID),
        )
    ).status_code == 400
    assert (
        await client.put(
            f"{ROOT}/{cid}/my-order",
            json={"mode": "partial", "bookIds": ["nonexistent-id"]},
            headers=auth(MEMBER1_SID),
        )
    ).status_code == 400

    # mode="all" selects all 3 books
    r_all = await client.put(
        f"{ROOT}/{cid}/my-order",
        json={"mode": "all", "studentNote": "全都要"},
        headers=auth(COMMITTEE_SID),
    )
    assert r_all.status_code == 200
    assert set(r_all.json()["myOrder"]["bookIds"]) == {b_mand["id"], b_opt1["id"], b_opt2["id"]}
    assert r_all.json()["myOrder"]["mode"] == "all"
    assert r_all.json()["myOrder"]["studentNote"] == "全都要"

    # mode="partial" with only b_opt1 still enforces b_mand
    r_part = await client.put(
        f"{ROOT}/{cid}/my-order",
        json={"mode": "partial", "bookIds": [b_opt1["id"]]},
        headers=auth(MEMBER1_SID),
    )
    assert r_part.status_code == 200
    assert set(r_part.json()["myOrder"]["bookIds"]) == {b_mand["id"], b_opt1["id"]}
    assert r_part.json()["myOrder"]["mode"] == "partial"

    # mode="none" STILL enforces mandatory book!
    r_none = await client.put(
        f"{ROOT}/{cid}/my-order",
        json={"mode": "none", "studentNote": "我有二手书"},
        headers=auth(MEMBER2_SID),
    )
    assert r_none.status_code == 200
    assert r_none.json()["myOrder"]["mode"] == "none"
    assert r_none.json()["myOrder"]["bookIds"] == [b_mand["id"]]
    assert r_none.json()["myOrder"]["paymentStatus"] == "unpaid"

    # Check selectionStats (3 responded: 1 all, 1 partial, 1 none; 1 unresponded: admin_member)
    stats = r_none.json()["selectionStats"]
    assert stats == {
        "totalMembers": 4,
        "respondedCount": 3,
        "unrespondedCount": 1,
        "allCount": 1,
        "partialCount": 1,
        "noneCount": 1,
    }

    # Deadline lock: set deadlineAt in the past -> student blocked (400), committee can override
    past = (datetime.now(UTC) - timedelta(hours=1)).isoformat()
    locked_by_dl = await client.patch(f"{ROOT}/{cid}", json={"deadlineAt": past}, headers=auth())
    assert locked_by_dl.json()["isLockedForStudent"] is True

    assert (
        await client.put(
            f"{ROOT}/{cid}/my-order",
            json={"mode": "all"},
            headers=auth(MEMBER1_SID),
        )
    ).status_code == 400

    override1 = await client.put(
        f"{ROOT}/{cid}/orders/{MEMBER1_SID}",
        json={"mode": "partial", "bookIds": [b_opt2["id"]]},
        headers=auth(),
    )
    assert override1.status_code == 200
    m1 = next(m for m in override1.json()["members"] if m["sid"] == MEMBER1_SID)
    assert set(m1["bookIds"]) == {b_mand["id"], b_opt2["id"]}
    assert m1["updatedBySid"] == COMMITTEE_SID

    # Stage lock: clear deadlineAt, switch stage to "locked" -> student blocked, committee overrides
    await client.patch(
        f"{ROOT}/{cid}", json={"deadlineAt": None, "stage": "locked"}, headers=auth()
    )
    assert (
        await client.put(
            f"{ROOT}/{cid}/my-order",
            json={"mode": "all"},
            headers=auth(MEMBER1_SID),
        )
    ).status_code == 400
    override2 = await client.put(
        f"{ROOT}/{cid}/orders/{ADMIN_MEMBER_SID}",
        json={"mode": "none"},
        headers=auth(),
    )
    assert override2.status_code == 200


async def test_mode_none_without_mandatory_is_exempt(client, class_setup):
    c = await create_campaign(client)
    cid = c["id"]
    await add_book(client, cid, title="普通书", mandatory=False, estimatedPrice=40.0)

    r = await client.put(
        f"{ROOT}/{cid}/my-order", json={"mode": "none"}, headers=auth(MEMBER1_SID)
    )
    assert r.status_code == 200
    my_order = r.json()["myOrder"]
    assert my_order["bookIds"] == []
    assert my_order["payableAmount"] == 0.0
    assert my_order["paymentStatus"] == "exempt"

    # Adding an elective book disables student mode="all" to prevent mis-ordering
    await add_book(client, cid, title="具身智能导论", courseName="具身智能", courseType="选修")
    r_elective_all = await client.put(
        f"{ROOT}/{cid}/my-order", json={"mode": "all"}, headers=auth(MEMBER1_SID)
    )
    assert r_elective_all.status_code == 400
    assert "选修" in r_elective_all.json()["detail"]

    # Student with 0 books cannot submit payment proof
    pay = await client.post(
        f"{ROOT}/{cid}/my-payment",
        data={"payment_ref": "test"},
        headers=auth(MEMBER1_SID),
    )
    assert pay.status_code == 400


# ---------------------------------------------------------------------------
# 4. Batch final prices, finalPrice null vs 0, QR & proof uploads, paymentStats
# ---------------------------------------------------------------------------


async def test_payments_batch_prices_qr_proofs_and_realtime_stats(
    client, class_setup, monkeypatch
):
    c = await create_campaign(client)
    cid = c["id"]
    await add_book(client, cid, title="书A", estimatedPrice=100.0)
    await add_book(client, cid, title="书B", estimatedPrice=50.0)
    detail = await add_book(client, cid, title="免费讲义C", estimatedPrice=0.0)
    b_a, b_b, b_free = detail["books"]

    # Orders:
    # - committee: A + B + C (all)
    # - member1:   A + B
    # - member2:   A
    # - admin_member: C only (will be free when finalPrice=0)
    await client.put(f"{ROOT}/{cid}/my-order", json={"mode": "all"}, headers=auth(COMMITTEE_SID))
    await client.put(
        f"{ROOT}/{cid}/my-order",
        json={"mode": "partial", "bookIds": [b_a["id"], b_b["id"]]},
        headers=auth(MEMBER1_SID),
    )
    await client.put(
        f"{ROOT}/{cid}/my-order",
        json={"mode": "partial", "bookIds": [b_a["id"]]},
        headers=auth(MEMBER2_SID),
    )
    await client.put(
        f"{ROOT}/{cid}/my-order",
        json={"mode": "partial", "bookIds": [b_free["id"]]},
        headers=auth(ADMIN_MEMBER_SID),
    )

    # Before final prices are set: allFinalPricesSet is False & payableAmount is None
    before = (await client.get(f"{ROOT}/{cid}", headers=auth())).json()
    assert before["paymentStats"]["allFinalPricesSet"] is False
    assert before["myOrder"]["payableAmount"] is None

    # Batch final prices: A=80.0, B=30.0, C=0.0 (explicit zero != null!)
    batch = await client.post(
        f"{ROOT}/{cid}/books/batch-prices",
        json={
            "items": [
                {"bookId": b_a["id"], "finalPrice": 80.0},
                {"bookId": b_b["id"], "finalPrice": 30.0},
                {"bookId": b_free["id"], "finalPrice": 0.0, "editionChangeNote": "学院免费发放"},
            ]
        },
        headers=auth(),
    )
    assert batch.status_code == 200, batch.text
    b_json = batch.json()
    assert b_json["paymentStats"]["allFinalPricesSet"] is True

    # Updating only editionChangeNote in batch-prices must NOT wipe finalPrice
    batch2 = await client.post(
        f"{ROOT}/{cid}/books/batch-prices",
        json={"items": [{"bookId": b_a["id"], "editionChangeNote": "已核价"}]},
        headers=auth(),
    )
    assert batch2.status_code == 200
    assert batch2.json()["books"][0]["finalPrice"] == 80.0
    assert batch2.json()["books"][0]["editionChangeNote"] == "已核价"

    # Admin member ordered only b_free (finalPrice=0.0) -> payableAmount==0.0 & exempt
    members_map = {m["sid"]: m for m in batch2.json()["members"]}
    assert members_map[ADMIN_MEMBER_SID]["payableAmount"] == 0.0
    assert members_map[ADMIN_MEMBER_SID]["paymentStatus"] == "exempt"
    assert members_map[COMMITTEE_SID]["payableAmount"] == 110.0
    assert members_map[MEMBER1_SID]["payableAmount"] == 110.0
    assert members_map[MEMBER2_SID]["payableAmount"] == 80.0

    # Upload WeChat & Alipay QR codes + image validation edge cases
    png = make_image_bytes("PNG")
    webp = make_image_bytes("WEBP")
    gif = make_image_bytes("GIF")

    assert (
        await client.post(
            f"{ROOT}/{cid}/qr/invalid",
            files={"file": ("qr.png", png, "image/png")},
            headers=auth(),
        )
    ).status_code == 400
    assert (
        await client.post(
            f"{ROOT}/{cid}/qr/wechat",
            files={"file": ("bad.svg", b"<svg/>", "image/svg+xml")},
            headers=auth(),
        )
    ).status_code == 400
    assert (
        await client.post(
            f"{ROOT}/{cid}/qr/wechat",
            files={"file": ("empty.png", b"", "image/png")},
            headers=auth(),
        )
    ).status_code == 400
    assert (
        await client.post(
            f"{ROOT}/{cid}/qr/wechat",
            files={"file": ("corrupt.png", b"not-an-image", "image/png")},
            headers=auth(),
        )
    ).status_code == 400
    # GIF disguised as image/png must be rejected
    assert (
        await client.post(
            f"{ROOT}/{cid}/qr/wechat",
            files={"file": ("fake.png", gif, "image/png")},
            headers=auth(),
        )
    ).status_code == 400

    # Oversized image rejected
    monkeypatch.setattr(svc, "MAX_IMAGE_BYTES", 32)
    assert (
        await client.post(
            f"{ROOT}/{cid}/qr/wechat",
            files={"file": ("big.png", png, "image/png")},
            headers=auth(),
        )
    ).status_code == 400
    monkeypatch.setattr(svc, "MAX_IMAGE_BYTES", 10 * 1024 * 1024)

    r_wx = await client.post(
        f"{ROOT}/{cid}/qr/wechat",
        files={"file": ("wx.png", png, "image/png")},
        headers=auth(),
    )
    assert r_wx.status_code == 200
    assert r_wx.json()["wechatQrUrl"].endswith(".png")

    r_ali = await client.post(
        f"{ROOT}/{cid}/qr/alipay",
        files={"file": ("ali.webp", webp, "image/webp")},
        headers=auth(),
    )
    assert r_ali.status_code == 200
    assert r_ali.json()["alipayQrUrl"].endswith(".webp")

    # Student uploads payment proof (camelCase paymentRef accepted!)
    r_pay1 = await client.post(
        f"{ROOT}/{cid}/my-payment",
        data={"paymentRef": "微信转账-成员乙"},
        files={"file": ("proof.png", png, "image/png")},
        headers=auth(MEMBER1_SID),
    )
    assert r_pay1.status_code == 200, r_pay1.text
    p1 = r_pay1.json()["myOrder"]
    assert p1["paymentStatus"] == "submitted"
    assert p1["paymentRef"] == "微信转账-成员乙"
    assert p1["paymentProofUrl"].endswith(".png")

    # Member2 submits with snake_case payment_ref and no file
    r_pay2 = await client.post(
        f"{ROOT}/{cid}/my-payment",
        data={"payment_ref": "支付宝-成员丙"},
        headers=auth(MEMBER2_SID),
    )
    assert r_pay2.status_code == 200
    assert r_pay2.json()["myOrder"]["paymentRef"] == "支付宝-成员丙"

    # Real-time stats right after 2 submissions (committee unpaid=110, m1 submitted=110, m2 submitted=80)
    s_mid = r_pay2.json()["paymentStats"]
    assert s_mid == {
        "allFinalPricesSet": True,
        "estimatedClassTotal": s_mid["estimatedClassTotal"],
        "totalReceivable": 300.0,
        "totalReceived": 0.0,
        "totalPendingReview": 190.0,
        "totalUnpaid": 110.0,
        "payersTotal": 3,
        "payersVerified": 0,
        "payersSubmitted": 2,
        "payersUnpaid": 1,
        "payersIssue": 0,
    }

    # Verify committee (no paidAmount -> uses payable 110.0)
    await client.patch(
        f"{ROOT}/{cid}/orders/{COMMITTEE_SID}/payment",
        json={"paymentStatus": "verified", "paymentNote": "班委自付"},
        headers=auth(),
    )
    # Verify member1 WITH paidAmount override (105.5 instead of 110.0)
    r_ver = await client.patch(
        f"{ROOT}/{cid}/orders/{MEMBER1_SID}/payment",
        json={"paymentStatus": "verified", "paidAmount": 105.5, "paymentNote": "少收4.5找零"},
        headers=auth(),
    )
    assert r_ver.status_code == 200
    s_ver = r_ver.json()["paymentStats"]
    assert s_ver["totalReceivable"] == 300.0
    assert s_ver["totalReceived"] == 215.5  # 110.0 + 105.5
    assert s_ver["totalPendingReview"] == 80.0
    assert s_ver["totalUnpaid"] == 0.0
    assert s_ver["payersTotal"] == 3
    assert s_ver["payersVerified"] == 2
    assert s_ver["payersSubmitted"] == 1

    # Clearing paidAmount via explicit null falls back to payableAmount (110.0)
    r_reset_override = await client.patch(
        f"{ROOT}/{cid}/orders/{MEMBER1_SID}/payment",
        json={"paymentStatus": "verified", "paidAmount": None},
        headers=auth(),
    )
    assert r_reset_override.json()["paymentStats"]["totalReceived"] == 220.0

    # Mark member2 as "issue" -> counts under payersIssue & totalUnpaid
    r_issue = await client.patch(
        f"{ROOT}/{cid}/orders/{MEMBER2_SID}/payment",
        json={"paymentStatus": "issue", "paymentNote": "少转5元"},
        headers=auth(),
    )
    s_issue = r_issue.json()["paymentStats"]
    assert s_issue["payersIssue"] == 1
    assert s_issue["payersSubmitted"] == 0
    assert s_issue["totalUnpaid"] == 80.0
    assert s_issue["totalPendingReview"] == 0.0

    # Mark member2 as "exempt" -> excluded from payersTotal & totalReceivable
    r_exempt = await client.patch(
        f"{ROOT}/{cid}/orders/{MEMBER2_SID}/payment",
        json={"paymentStatus": "exempt", "paymentNote": "助学免缴"},
        headers=auth(),
    )
    s_exempt = r_exempt.json()["paymentStats"]
    assert s_exempt["payersTotal"] == 2
    assert s_exempt["totalReceivable"] == 220.0
    assert s_exempt["totalUnpaid"] == 0.0

    # Clear finalPrice on b_a via PATCH book -> allFinalPricesSet drops to False
    r_clear = await client.patch(
        f"{ROOT}/{cid}/books/{b_a['id']}",
        json={"clearFinalPrice": True},
        headers=auth(),
    )
    assert r_clear.status_code == 200
    assert r_clear.json()["books"][0]["finalPrice"] is None
    assert r_clear.json()["paymentStats"]["allFinalPricesSet"] is False


# ---------------------------------------------------------------------------
# 5. Actual cover upload & pickup verification (single book + pickupAll)
# ---------------------------------------------------------------------------


async def test_actual_cover_and_pickup_verification(client, class_setup):
    c = await create_campaign(client)
    cid = c["id"]
    await add_book(client, cid, title="数据结构")
    detail = await add_book(client, cid, title="算法导论")
    b1, b2 = detail["books"]

    await client.put(f"{ROOT}/{cid}/my-order", json={"mode": "all"}, headers=auth(MEMBER1_SID))
    await client.put(
        f"{ROOT}/{cid}/my-order",
        json={"mode": "partial", "bookIds": [b1["id"]]},
        headers=auth(MEMBER2_SID),
    )

    # Upload actual cover for b1
    r_cov = await client.post(
        f"{ROOT}/{cid}/books/{b1['id']}/actual-cover",
        files={"file": ("cover.png", make_image_bytes("PNG"), "image/png")},
        headers=auth(),
    )
    assert r_cov.status_code == 200
    actual_url = r_cov.json()["books"][0]["actualCoverUrl"]
    assert actual_url is not None and actual_url.endswith(".webp")
    # Companion WebP thumbnail should exist beside the full WebP image
    rel = actual_url.split("/uploads/textbooks/", 1)[1]
    assert (svc.UPLOAD_ROOT / rel).is_file()
    assert (svc.UPLOAD_ROOT / rel.replace(".webp", "_thumb.webp")).is_file()

    # Missing bookId when pickupAll=False -> 400; non-ordered book -> 404
    assert (
        await client.patch(
            f"{ROOT}/{cid}/orders/{MEMBER1_SID}/pickup",
            json={"pickedUp": True},
            headers=auth(),
        )
    ).status_code == 400
    assert (
        await client.patch(
            f"{ROOT}/{cid}/orders/{MEMBER2_SID}/pickup",
            json={"bookId": b2["id"], "pickedUp": True},
            headers=auth(),
        )
    ).status_code == 404

    # Single-book pickup for member1
    r_p1 = await client.patch(
        f"{ROOT}/{cid}/orders/{MEMBER1_SID}/pickup",
        json={"bookId": b1["id"], "pickedUp": True},
        headers=auth(),
    )
    assert r_p1.status_code == 200
    d_p1 = r_p1.json()
    assert d_p1["pickupStats"] == {
        "totalCopies": 3,
        "pickedUpCopies": 1,
        "studentsWithBooks": 2,
        "studentsFullyPickedUp": 0,
    }
    assert d_p1["books"][0]["pickedUpCount"] == 1

    # Undo single-book pickup
    r_undo = await client.patch(
        f"{ROOT}/{cid}/orders/{MEMBER1_SID}/pickup",
        json={"bookId": b1["id"], "pickedUp": False},
        headers=auth(),
    )
    assert r_undo.json()["pickupStats"]["pickedUpCopies"] == 0

    # pickupAll for member1 & member2
    r_all1 = await client.patch(
        f"{ROOT}/{cid}/orders/{MEMBER1_SID}/pickup",
        json={"pickupAll": True, "pickedUp": True},
        headers=auth(),
    )
    assert r_all1.json()["pickupStats"] == {
        "totalCopies": 3,
        "pickedUpCopies": 2,
        "studentsWithBooks": 2,
        "studentsFullyPickedUp": 1,
    }
    r_all2 = await client.patch(
        f"{ROOT}/{cid}/orders/{MEMBER2_SID}/pickup",
        json={"pickupAll": True, "pickedUp": True},
        headers=auth(),
    )
    assert r_all2.json()["pickupStats"] == {
        "totalCopies": 3,
        "pickedUpCopies": 3,
        "studentsWithBooks": 2,
        "studentsFullyPickedUp": 2,
    }


# ---------------------------------------------------------------------------
# 6. CXG sync payload & CSV exports (selection, payment, pickup with UTF-8 BOM)
# ---------------------------------------------------------------------------


async def test_cxg_sync_payload_and_csv_exports(client, class_setup):
    r_sync = await client.post(
        f"{ROOT}/sync-cxg",
        json={
            "title": "测试导出批次",
            "cxgAccount": "cl_export",
            "books": [
                {
                    "cxgColKey": "col_1",
                    "cxgBookId": "11",
                    "courseName": "离散数学",
                    "title": "离散数学及其应用",
                    "estimatedPrice": 50.0,
                },
                {
                    "cxgColKey": "col_2",
                    "cxgBookId": "22",
                    "courseName": "概率论",
                    "title": "概率论与数理统计",
                    "estimatedPrice": 40.0,
                },
            ],
        },
        headers=auth(),
    )
    cid = r_sync.json()["id"]
    b1, b2 = r_sync.json()["books"]

    await client.post(
        f"{ROOT}/{cid}/books/batch-prices",
        json={
            "items": [
                {"bookId": b1["id"], "finalPrice": 39.0},
                {"bookId": b2["id"], "finalPrice": 31.2},
            ]
        },
        headers=auth(),
    )
    await client.put(f"{ROOT}/{cid}/my-order", json={"mode": "all"}, headers=auth(MEMBER1_SID))
    await client.put(
        f"{ROOT}/{cid}/my-order",
        json={"mode": "partial", "bookIds": [b1["id"]], "studentNote": "只买离散"},
        headers=auth(MEMBER2_SID),
    )
    await client.patch(
        f"{ROOT}/{cid}/orders/{MEMBER1_SID}/payment",
        json={"paymentStatus": "verified", "paidAmount": 70.0, "paymentNote": "抹零"},
        headers=auth(),
    )
    await client.patch(
        f"{ROOT}/{cid}/orders/{MEMBER1_SID}/pickup",
        json={"bookId": b1["id"], "pickedUp": True},
        headers=auth(),
    )

    # GET /{id}/cxg-sync-payload
    payload_res = await client.get(f"{ROOT}/{cid}/cxg-sync-payload", headers=auth())
    assert payload_res.status_code == 200
    payload = payload_res.json()
    assert payload["campaignId"] == cid
    assert [b["cxgColKey"] for b in payload["books"]] == ["col_1", "col_2"]
    assert set(payload["unrespondedSids"]) == {COMMITTEE_SID, ADMIN_MEMBER_SID}
    st_map = {s["sid"]: s for s in payload["students"]}
    assert st_map[MEMBER1_SID]["responded"] is True
    assert set(st_map[MEMBER1_SID]["cxgColKeys"]) == {"col_1", "col_2"}
    assert st_map[MEMBER2_SID]["cxgColKeys"] == ["col_1"]
    assert st_map[COMMITTEE_SID]["responded"] is False

    # Invalid export kind -> 422
    assert (await client.get(f"{ROOT}/{cid}/export?kind=bogus", headers=auth())).status_code == 422

    # CSV exports: selection, payment, pickup — all UTF-8 BOM + hardened headers
    for kind in ("selection", "payment", "pickup"):
        res = await client.get(f"{ROOT}/{cid}/export?kind={kind}", headers=auth())
        assert res.status_code == 200, res.text
        assert res.content.startswith(b"\xef\xbb\xbf")
        assert res.headers["x-content-type-options"] == "nosniff"
        assert res.headers["cache-control"] == "private, no-store"
        assert "attachment;" in res.headers["content-disposition"]

        rows = list(csv.reader(io.StringIO(res.content.decode("utf-8-sig"))))
        assert len(rows) >= 5
        if kind == "selection":
            assert rows[0][:4] == ["学号", "姓名", "选书状态", "订购本数"]
            m2_row = next(r for r in rows if r and r[0] == MEMBER2_SID)
            assert m2_row[2] == "部分订" and m2_row[3] == "1"
            assert m2_row[4] == "√" and m2_row[5] == ""
            assert rows[-1][0] == "合计"
        elif kind == "payment":
            assert rows[0][:6] == [
                "学号",
                "姓名",
                "订购本数",
                "预估折后参考(元)",
                "最终应付(元)",
                "实收核销(元)",
            ]
            m1_row = next(r for r in rows if r and r[0] == MEMBER1_SID)
            assert m1_row[4] == "70.20" and m1_row[5] == "70.00" and m1_row[6] == "已确认收款"
            assert rows[-1][0] == "合计"
        else:
            assert rows[0][:4] == ["学号", "姓名", "订购本数", "已领本数"]
            m1_row = next(r for r in rows if r and r[0] == MEMBER1_SID)
            assert m1_row[2] == "2" and m1_row[3] == "1"
            assert m1_row[4] == "已领" and m1_row[5] == "待领"


async def test_sync_cxg_idempotent_without_campaign_id_or_account(client, class_setup):
    """Repeated sync-cxg calls with no campaignId and no cxgAccount must reuse the same campaign and books."""
    base_payload = {
        "title": "计算机24-3 教材征订",
        "cxgRosterSids": [COMMITTEE_SID, MEMBER1_SID],
        "books": [
            {
                "cxgColKey": "10_20_30_9787121411748",
                "cxgBookId": "4416901",
                "cxgCourseBookId": "30",
                "courseName": "计算机网络原理（必修）",
                "title": "计算机网络（第8版）",
                "isbn": "9787121411748",
                "estimatedPrice": 49.0,
            },
            {
                "cxgColKey": "11_21_31_9787111815204",
                "cxgBookId": "4416902",
                "cxgCourseBookId": "31",
                "courseName": "具身智能（选修）",
                "title": "具身智能导论",
                "isbn": "9787111815204",
                "estimatedPrice": 59.0,
            },
        ],
    }

    r1 = await client.post(f"{ROOT}/sync-cxg", json=base_payload, headers=auth())
    assert r1.status_code == 200, r1.text
    d1 = r1.json()
    cid = d1["id"]
    book_ids_1 = [b["id"] for b in d1["books"]]
    assert len(book_ids_1) == 2
    assert d1["books"][1]["courseType"] == "选修"

    # Monitor customizes title, deadline, and a student submits an order
    await client.patch(
        f"{ROOT}/{cid}",
        json={"title": "2026秋 计算机24-3 教材征订", "deadlineAt": "2026-12-22T23:59:00+08:00"},
        headers=auth(),
    )
    r_ord = await client.put(
        f"{ROOT}/{cid}/my-order",
        json={"mode": "partial", "bookIds": [book_ids_1[0]]},
        headers=auth(MEMBER1_SID),
    )
    assert r_ord.status_code == 200

    # Second sync with NO campaignId, NO cxgAccount, and original default title -> must reuse cid & preserve title/deadline/orders
    r2 = await client.post(f"{ROOT}/sync-cxg", json=base_payload, headers=auth())
    assert r2.status_code == 200, r2.text
    d2 = r2.json()
    assert d2["id"] == cid
    assert d2["title"] == "2026秋 计算机24-3 教材征订"
    assert d2["deadlineAt"] == "2026-12-22T15:59:00Z"
    assert [b["id"] for b in d2["books"]] == book_ids_1
    assert d2["selectionStats"]["respondedCount"] == 1

    # Third sync with changed cxgColKey format (e.g., script upgrade) still matches via cxgCourseBookId / ISBN
    upgraded_payload = {
        **base_payload,
        "books": [
            {**base_payload["books"][0], "cxgColKey": "new_col_key_0"},
            {**base_payload["books"][1], "cxgColKey": "new_col_key_1"},
        ],
    }
    r3 = await client.post(f"{ROOT}/sync-cxg", json=upgraded_payload, headers=auth())
    assert r3.status_code == 200, r3.text
    d3 = r3.json()
    assert d3["id"] == cid
    assert [b["id"] for b in d3["books"]] == book_ids_1

    # Confirm only 1 campaign exists in the class
    lst = await client.get(ROOT, headers=auth())
    assert len(lst.json()["items"]) == 1

    # Confirm export payload includes isbn and cxgCourseBookId
    sync_pl = await client.get(f"{ROOT}/{cid}/cxg-sync-payload", headers=auth())
    assert sync_pl.status_code == 200
    pl_books = sync_pl.json()["books"]
    assert pl_books[0]["isbn"] == "9787121411748"
    assert pl_books[0]["cxgCourseBookId"] == "30"
