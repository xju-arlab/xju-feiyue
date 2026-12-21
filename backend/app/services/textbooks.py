"""Business logic for /classes/me/textbooks/* (教材征订、收款对账、发书核对)."""

from __future__ import annotations

import asyncio
import csv
import hashlib
import io
import logging
import secrets
import time
from datetime import UTC, datetime
from pathlib import Path
from urllib.parse import urlparse
from uuid import uuid4

import httpx
from fastapi import HTTPException, UploadFile
from PIL import Image, ImageOps, UnidentifiedImageError
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import (
    TextbookBook,
    TextbookCampaign,
    TextbookOrder,
    TextbookOrderItem,
    User,
)
from app.schemas.textbooks import (
    BatchBookPricesIn,
    CxgBookIn,
    CxgSyncBookPayloadOut,
    CxgSyncIn,
    CxgSyncPayloadOut,
    CxgSyncStudentPayloadOut,
    MemberOrderOut,
    PaymentStatsOut,
    PaymentVerifyIn,
    PickupStatsOut,
    PickupUpdateIn,
    SelectionStatsOut,
    StudentOrderUpsertIn,
    TextbookBookCreateIn,
    TextbookBookOut,
    TextbookBookUpdateIn,
    TextbookCampaignCreateIn,
    TextbookCampaignDetailOut,
    TextbookCampaignSummaryOut,
    TextbookCampaignUpdateIn,
)
from app.services import classes as class_svc
from app.services.auth import is_admin
from app.settings import settings

UPLOAD_ROOT = Path(__file__).resolve().parents[2] / "uploads" / "textbooks"
_log = logging.getLogger("xju_feiyue.textbooks")
ALLOWED_COVER_HOST_SUFFIXES = (".changxianggu.com", "changxianggu.com")
COVER_FULL_MAX_SIZE = (900, 1280)
COVER_THUMB_MAX_SIZE = (220, 300)
ALLOWED_IMAGE_TYPES = {
    "image/png": ".png",
    "image/jpeg": ".jpg",
    "image/jpg": ".jpg",
    "image/webp": ".webp",
}
ALLOWED_PIL_FORMATS = {
    "PNG": ".png",
    "JPEG": ".jpg",
    "WEBP": ".webp",
}
MAX_IMAGE_BYTES = 10 * 1024 * 1024  # 10 MB

POLITICAL_KEYWORDS = (
    "习近平",
    "马克思主义",
    "毛泽东思想",
    "思想道德与法治",
    "中国近现代史纲要",
    "形势与政策",
    "思政",
)


DEFAULT_DISCOUNT_NOTE = (
    "除思政类及个别教材无折扣外，其余约 78 折；估定价仅供参考，最终以发书结算价为准。"  # noqa: RUF001
)


def _now() -> datetime:
    return datetime.now(UTC)


def _ensure_aware(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC)


def _normalize_roster_sids(sids: list[str] | None) -> list[str] | None:
    if sids is None:
        return None
    return list(dict.fromkeys(s.strip() for s in sids if s.strip()))


def can_manage(user: User, class_id: int) -> bool:
    return class_svc.is_committee_of(user, class_id) or is_admin(user)


def infer_discount_rate(course_name: str, title: str, explicit: float | None = None) -> float:
    if explicit is not None:
        return explicit
    combined = f"{course_name} {title}"
    if any(k in combined for k in POLITICAL_KEYWORDS):
        return 1.0
    return 0.78


def normalize_course_type(course_name: str, course_type: str | None) -> str:
    raw = (course_type or "").strip()
    if any(k in course_name for k in ("选修", "限选", "任选")):
        if not raw or raw == "必修":
            return "选修"
    return raw or "必修"


def _round2(val: float) -> float:
    return round(val + 1e-9, 2)


async def get_campaign_or_404(
    db: AsyncSession, campaign_id: str, class_id: int
) -> TextbookCampaign:
    c = await db.get(TextbookCampaign, campaign_id)
    if c is None or c.class_id != class_id:
        raise HTTPException(status_code=404, detail="教材征订批次不存在")
    return c


async def get_book_or_404(
    db: AsyncSession, campaign_id: str, book_id: str
) -> TextbookBook:
    b = await db.get(TextbookBook, book_id)
    if b is None or b.campaign_id != campaign_id:
        raise HTTPException(status_code=404, detail="教材条目不存在")
    return b


async def _load_books(db: AsyncSession, campaign_id: str) -> list[TextbookBook]:
    stmt = (
        select(TextbookBook)
        .where(TextbookBook.campaign_id == campaign_id)
        .order_by(TextbookBook.sort_order, TextbookBook.created_at, TextbookBook.id)
    )
    return list((await db.execute(stmt)).scalars().all())


async def _load_orders(db: AsyncSession, campaign_id: str) -> dict[str, TextbookOrder]:
    stmt = select(TextbookOrder).where(TextbookOrder.campaign_id == campaign_id)
    rows = (await db.execute(stmt)).scalars().all()
    return {r.sid: r for r in rows}


async def _load_items(
    db: AsyncSession, campaign_id: str
) -> dict[str, list[TextbookOrderItem]]:
    stmt = select(TextbookOrderItem).where(TextbookOrderItem.campaign_id == campaign_id)
    rows = (await db.execute(stmt)).scalars().all()
    grouped: dict[str, list[TextbookOrderItem]] = {}
    for item in rows:
        grouped.setdefault(item.sid, []).append(item)
    return grouped


def _is_locked_for_student(campaign: TextbookCampaign) -> bool:
    if campaign.stage != "collecting":
        return True
    dl = _ensure_aware(campaign.deadline_at)
    if dl is not None and _now() > dl:
        return True
    return False


def _build_member_order(
    member: User,
    order: TextbookOrder | None,
    items: list[TextbookOrderItem],
    books_by_id: dict[str, TextbookBook],
    roster_set: set[str] | None,
) -> MemberOrderOut:
    valid_items = [it for it in items if it.book_id in books_by_id]
    book_ids = [it.book_id for it in valid_items]
    picked_ids = [it.book_id for it in valid_items if it.picked_up]

    est_total = 0.0
    est_has_unpriced = False
    has_missing_final = False
    final_total = 0.0
    for bid in book_ids:
        b = books_by_id[bid]
        if b.estimated_price > 0:
            est_total += b.estimated_price * b.discount_rate
        else:
            est_has_unpriced = True
        if b.final_price is None:
            has_missing_final = True
        else:
            final_total += b.final_price

    if not book_ids:
        payable: float | None = 0.0
    elif has_missing_final:
        payable = None
    else:
        payable = _round2(final_total)

    responded = order is not None and order.submitted_at is not None
    payment_status = order.payment_status if order else "unpaid"
    if responded and (not book_ids or payable == 0.0) and payment_status == "unpaid":
        payment_status = "exempt"

    return MemberOrderOut(
        sid=member.sid,
        name=member.name,
        nickname=member.nickname,
        responded=responded,
        mode=order.mode if responded else None,  # type: ignore[arg-type]
        book_ids=book_ids,
        picked_up_book_ids=picked_ids,
        student_note=order.student_note if order else "",
        submitted_at=order.submitted_at if order else None,
        updated_by_sid=order.updated_by_sid if order else None,
        estimated_total=_round2(est_total),
        estimated_has_unpriced=est_has_unpriced,
        payable_amount=payable,
        payment_status=payment_status,  # type: ignore[arg-type]
        payment_proof_url=order.payment_proof_url if order else None,
        payment_ref=order.payment_ref if order else "",
        paid_amount=order.paid_amount if order else None,
        payment_submitted_at=order.payment_submitted_at if order else None,
        payment_verified_at=order.payment_verified_at if order else None,
        payment_note=order.payment_note if order else "",
        in_cxg_roster=(member.sid in roster_set) if roster_set is not None else None,
    )


async def list_campaigns(
    db: AsyncSession, user: User, class_id: int
) -> list[TextbookCampaignSummaryOut]:
    stmt = (
        select(TextbookCampaign)
        .where(TextbookCampaign.class_id == class_id)
        .order_by(TextbookCampaign.created_at.desc())
    )
    campaigns = list((await db.execute(stmt)).scalars().all())
    members = await class_svc.list_class_members(db, class_id)
    member_sids = {m.sid for m in members}
    member_count = len(member_sids)
    out: list[TextbookCampaignSummaryOut] = []
    for c in campaigns:
        books = await _load_books(db, c.id)
        valid_book_ids = {b.id for b in books}
        orders = await _load_orders(db, c.id)
        items = await _load_items(db, c.id)
        responded = sum(
            1 for sid, o in orders.items() if sid in member_sids and o.submitted_at is not None
        )
        my_order = orders.get(user.sid)
        my_items = [it for it in items.get(user.sid, []) if it.book_id in valid_book_ids]
        my_responded = my_order is not None and my_order.submitted_at is not None
        my_status = my_order.payment_status if my_order else "unpaid"
        if my_responded and not my_items and my_status == "unpaid":
            my_status = "exempt"
        out.append(
            TextbookCampaignSummaryOut(
                id=c.id,
                title=c.title,
                semester=c.semester,
                stage=c.stage,  # type: ignore[arg-type]
                deadline_at=c.deadline_at,
                platform_deadline_at=c.platform_deadline_at,
                book_count=len(books),
                member_count=member_count,
                responded_count=responded,
                my_mode=my_order.mode if my_responded else None,  # type: ignore[arg-type]
                my_book_count=len(my_items),
                my_payment_status=my_status,  # type: ignore[arg-type]
                created_at=c.created_at,
                updated_at=c.updated_at,
            )
        )
    return out


async def build_campaign_detail(
    db: AsyncSession, campaign: TextbookCampaign, user: User, class_id: int
) -> TextbookCampaignDetailOut:
    books = await _load_books(db, campaign.id)
    members = await class_svc.list_class_members(db, class_id)
    orders_map = await _load_orders(db, campaign.id)
    items_map = await _load_items(db, campaign.id)
    books_by_id = {b.id: b for b in books}
    roster_set = set(campaign.cxg_roster_sids) if campaign.cxg_roster_sids else None

    selected_counts: dict[str, int] = {b.id: 0 for b in books}
    picked_counts: dict[str, int] = {b.id: 0 for b in books}

    member_outs: list[MemberOrderOut] = []
    for m in members:
        m_items = items_map.get(m.sid, [])
        for it in m_items:
            if it.book_id in selected_counts:
                selected_counts[it.book_id] += 1
                if it.picked_up:
                    picked_counts[it.book_id] += 1
        member_outs.append(
            _build_member_order(m, orders_map.get(m.sid), m_items, books_by_id, roster_set)
        )

    book_outs: list[TextbookBookOut] = []
    for b in books:
        est_disc = _round2(b.estimated_price * b.discount_rate) if b.estimated_price > 0 else None
        book_outs.append(
            TextbookBookOut(
                id=b.id,
                sort_order=b.sort_order,
                cxg_col_key=b.cxg_col_key,
                cxg_book_id=b.cxg_book_id,
                cxg_course_id=b.cxg_course_id,
                cxg_course_book_id=b.cxg_course_book_id,
                course_name=b.course_name,
                course_type=b.course_type,
                teacher=b.teacher,
                title=b.title,
                isbn=b.isbn,
                publisher=b.publisher,
                author=b.author,
                edition=b.edition,
                official_cover_url=b.official_cover_url,
                sample_pdf_url=b.sample_pdf_url,
                actual_cover_url=b.actual_cover_url,
                estimated_price=b.estimated_price,
                discount_rate=b.discount_rate,
                estimated_discounted_price=est_disc,
                final_price=b.final_price,
                mandatory=b.mandatory,
                edition_change_note=b.edition_change_note,
                selected_count=selected_counts[b.id],
                picked_up_count=picked_counts[b.id],
            )
        )

    sel_stats = SelectionStatsOut(
        total_members=len(member_outs),
        responded_count=sum(1 for m in member_outs if m.responded),
        unresponded_count=sum(1 for m in member_outs if not m.responded),
        all_count=sum(1 for m in member_outs if m.mode == "all"),
        partial_count=sum(1 for m in member_outs if m.mode == "partial"),
        none_count=sum(1 for m in member_outs if m.mode == "none"),
    )

    ordered_books = [b for b in books if selected_counts[b.id] > 0]
    all_final_prices_set = len(ordered_books) > 0 and all(
        b.final_price is not None for b in ordered_books
    )
    est_class_total = _round2(sum(m.estimated_total for m in member_outs))

    total_receivable = 0.0
    total_received = 0.0
    total_pending = 0.0
    total_unpaid = 0.0
    payers_total = 0
    payers_verified = 0
    payers_submitted = 0
    payers_unpaid = 0
    payers_issue = 0

    for m in member_outs:
        if not m.book_ids or m.payment_status == "exempt":
            continue
        due = m.payable_amount if m.payable_amount is not None else 0.0
        if m.payable_amount is not None and due > 0:
            payers_total += 1
            total_receivable += due
            if m.payment_status == "verified":
                payers_verified += 1
                total_received += m.paid_amount if m.paid_amount is not None else due
            elif m.payment_status == "submitted":
                payers_submitted += 1
                total_pending += due
            elif m.payment_status == "issue":
                payers_issue += 1
                total_unpaid += due
            else:
                payers_unpaid += 1
                total_unpaid += due
        elif m.payment_status == "verified" and m.paid_amount is not None:
            payers_verified += 1
            total_received += m.paid_amount

    pay_stats = PaymentStatsOut(
        all_final_prices_set=all_final_prices_set,
        estimated_class_total=est_class_total,
        total_receivable=_round2(total_receivable),
        total_received=_round2(total_received),
        total_pending_review=_round2(total_pending),
        total_unpaid=_round2(total_unpaid),
        payers_total=payers_total,
        payers_verified=payers_verified,
        payers_submitted=payers_submitted,
        payers_unpaid=payers_unpaid,
        payers_issue=payers_issue,
    )

    total_copies = sum(len(m.book_ids) for m in member_outs)
    picked_copies = sum(len(m.picked_up_book_ids) for m in member_outs)
    students_with_books = sum(1 for m in member_outs if len(m.book_ids) > 0)
    students_fully_picked = sum(
        1 for m in member_outs if len(m.book_ids) > 0 and len(m.picked_up_book_ids) == len(m.book_ids)
    )
    pickup_stats = PickupStatsOut(
        total_copies=total_copies,
        picked_up_copies=picked_copies,
        students_with_books=students_with_books,
        students_fully_picked_up=students_fully_picked,
    )

    my_order = next((m for m in member_outs if m.sid == user.sid), None)
    if my_order is None:
        my_order = _build_member_order(
            user, orders_map.get(user.sid), items_map.get(user.sid, []), books_by_id, roster_set
        )

    mgr = can_manage(user, class_id)
    return TextbookCampaignDetailOut(
        id=campaign.id,
        title=campaign.title,
        semester=campaign.semester,
        stage=campaign.stage,  # type: ignore[arg-type]
        deadline_at=campaign.deadline_at,
        platform_deadline_at=campaign.platform_deadline_at,
        discount_note=campaign.discount_note,
        notice=campaign.notice,
        wechat_qr_url=campaign.wechat_qr_url,
        alipay_qr_url=campaign.alipay_qr_url,
        payment_note=campaign.payment_note,
        cxg_account=campaign.cxg_account,
        cxg_roster_count=len(roster_set) if roster_set is not None else 0,
        can_manage=mgr,
        is_locked_for_student=_is_locked_for_student(campaign),
        created_at=campaign.created_at,
        updated_at=campaign.updated_at,
        books=book_outs,
        my_order=my_order,
        selection_stats=sel_stats,
        payment_stats=pay_stats,
        pickup_stats=pickup_stats,
        members=member_outs if mgr else None,
    )


async def create_campaign(
    db: AsyncSession, class_id: int, user: User, body: TextbookCampaignCreateIn
) -> TextbookCampaign:
    c = TextbookCampaign(
        id=uuid4().hex,
        class_id=class_id,
        title=body.title.strip(),
        semester=body.semester.strip(),
        stage="collecting",
        deadline_at=_ensure_aware(body.deadline_at),
        platform_deadline_at=_ensure_aware(body.platform_deadline_at),
        discount_note=(
            body.discount_note.strip()
            if body.discount_note is not None
            else DEFAULT_DISCOUNT_NOTE
        ),
        notice=body.notice.strip(),
        created_by_sid=user.sid,
    )
    db.add(c)
    await db.commit()
    await db.refresh(c)
    return c


async def update_campaign(
    db: AsyncSession, campaign: TextbookCampaign, body: TextbookCampaignUpdateIn
) -> TextbookCampaign:
    payload = body.model_dump(exclude_unset=True)
    if "title" in payload and payload["title"] is not None:
        campaign.title = payload["title"].strip()
    if "semester" in payload and payload["semester"] is not None:
        campaign.semester = payload["semester"].strip()
    if "stage" in payload and payload["stage"] is not None:
        campaign.stage = payload["stage"]
    if "deadline_at" in payload:
        campaign.deadline_at = _ensure_aware(payload["deadline_at"])
    if "platform_deadline_at" in payload:
        campaign.platform_deadline_at = _ensure_aware(payload["platform_deadline_at"])
    if "discount_note" in payload and payload["discount_note"] is not None:
        campaign.discount_note = payload["discount_note"].strip()
    if "notice" in payload and payload["notice"] is not None:
        campaign.notice = payload["notice"].strip()
    if "payment_note" in payload and payload["payment_note"] is not None:
        campaign.payment_note = payload["payment_note"].strip()
    campaign.updated_at = _now()
    await db.commit()
    await db.refresh(campaign)
    return campaign


async def delete_campaign(db: AsyncSession, campaign: TextbookCampaign) -> None:
    await db.execute(
        delete(TextbookOrderItem).where(TextbookOrderItem.campaign_id == campaign.id)
    )
    await db.execute(delete(TextbookOrder).where(TextbookOrder.campaign_id == campaign.id))
    await db.execute(delete(TextbookBook).where(TextbookBook.campaign_id == campaign.id))
    await db.delete(campaign)
    await db.commit()


def _norm_key(text: str | None) -> str:
    if not text:
        return ""
    s = text.strip().lower()
    for ch in (" ", "\t", "\n", "\r", "-", "—", "·", "\uff08", "\uff09", "(", ")", "《", "》"):
        s = s.replace(ch, "")
    return s


def _norm_course(course_name: str | None) -> str:
    s = (course_name or "").strip()
    for suffix in (
        "\uff08必修\uff09",
        "(必修)",
        "\uff08选修\uff09",
        "(选修)",
        "\uff08限选\uff09",
        "(限选)",
        "\uff08任选\uff09",
        "(任选)",
    ):
        s = s.replace(suffix, "")
    return _norm_key(s)


def _norm_isbn(isbn: str | None) -> str:
    return "".join(ch for ch in (isbn or "") if ch.isalnum()).upper()


async def _find_matching_campaign_for_cxg(
    db: AsyncSession, class_id: int, body: CxgSyncIn
) -> TextbookCampaign | None:
    """Resolve an existing non-archived campaign idempotently for Changxianggu sync."""
    if body.campaign_id:
        return await get_campaign_or_404(db, body.campaign_id, class_id)

    stmt = (
        select(TextbookCampaign)
        .where(
            TextbookCampaign.class_id == class_id,
            TextbookCampaign.stage != "archived",
        )
        .order_by(TextbookCampaign.created_at.desc())
    )
    candidates = list((await db.execute(stmt)).scalars().all())
    if not candidates:
        return None

    # 1) Explicit Changxianggu account match
    acct = (body.cxg_account or "").strip()
    if acct:
        for c in candidates:
            if (c.cxg_account or "").strip() == acct:
                return c

    # Preload books & order counts for fingerprint matching
    cand_ids = [c.id for c in candidates]
    book_rows = list(
        (
            await db.execute(
                select(TextbookBook).where(TextbookBook.campaign_id.in_(cand_ids))
            )
        )
        .scalars()
        .all()
    )
    books_by_cid: dict[str, list[TextbookBook]] = {cid: [] for cid in cand_ids}
    for b in book_rows:
        books_by_cid.setdefault(b.campaign_id, []).append(b)

    order_rows = list(
        (
            await db.execute(
                select(TextbookOrder.campaign_id).where(
                    TextbookOrder.campaign_id.in_(cand_ids),
                    TextbookOrder.submitted_at.is_not(None),
                )
            )
        )
        .scalars()
        .all()
    )
    orders_by_cid: dict[str, int] = {}
    for cid in order_rows:
        orders_by_cid[cid] = orders_by_cid.get(cid, 0) + 1

    # 2) Book fingerprint overlap (strongest idempotent signal across reloads/renames)
    in_col_keys = {b.cxg_col_key.strip() for b in body.books if (b.cxg_col_key or "").strip()}
    in_cb_ids = {
        b.cxg_course_book_id.strip() for b in body.books if (b.cxg_course_book_id or "").strip()
    }
    in_book_ids = {b.cxg_book_id.strip() for b in body.books if (b.cxg_book_id or "").strip()}
    in_isbns = {_norm_isbn(b.isbn) for b in body.books if _norm_isbn(b.isbn)}
    in_pairs = {
        (_norm_key(b.title), _norm_course(b.course_name))
        for b in body.books
        if _norm_key(b.title)
    }

    best_fp: tuple[int, int, int, TextbookCampaign] | None = None
    for idx, c in enumerate(candidates):
        c_books = books_by_cid.get(c.id, [])
        if not c_books:
            continue
        strong_hits = 0
        soft_hits = 0
        for b in c_books:
            if (b.cxg_col_key or "").strip() in in_col_keys:
                strong_hits += 1
            elif (b.cxg_course_book_id or "").strip() in in_cb_ids:
                strong_hits += 1
            elif (b.cxg_book_id or "").strip() in in_book_ids:
                strong_hits += 1
            elif _norm_isbn(b.isbn) and _norm_isbn(b.isbn) in in_isbns:
                soft_hits += 1
            elif (_norm_key(b.title), _norm_course(b.course_name)) in in_pairs:
                soft_hits += 1
        denom = max(1, min(len(c_books), len(body.books)))
        if strong_hits > 0 or (soft_hits > 0 and soft_hits * 2 >= denom):
            # Prefer campaign with existing orders, then highest overlap, then newest
            score = (1 if orders_by_cid.get(c.id, 0) > 0 else 0, strong_hits * 10 + soft_hits, -idx)
            if best_fp is None or score > best_fp[:3]:
                best_fp = (score[0], score[1], score[2], c)
    if best_fp is not None:
        return best_fp[3]

    # 3) Exact title or semester match among active campaigns
    in_title = (body.title or "").strip()
    in_sem = body.semester.strip()
    if in_title:
        title_matches = [c for c in candidates if c.title.strip() == in_title]
        if title_matches:
            title_matches.sort(key=lambda c: (orders_by_cid.get(c.id, 0) > 0, c.updated_at), reverse=True)
            return title_matches[0]
    if in_sem:
        sem_matches = [c for c in candidates if c.semester.strip() == in_sem]
        if sem_matches:
            return sem_matches[0]

    # 4) Reuse an empty collecting shell campaign (e.g. just created via "+ 新建批次")
    for c in candidates:
        if c.stage == "collecting" and not books_by_cid.get(c.id):
            return c

    return None


def _match_existing_book(
    item: CxgBookIn,
    existing_books: list[TextbookBook],
    matched_ids: set[str],
) -> TextbookBook | None:
    """Multi-tier idempotent book matcher within a campaign."""
    unmatched = [b for b in existing_books if b.id not in matched_ids]
    col_key = (item.cxg_col_key or "").strip()
    if col_key:
        for b in unmatched:
            if (b.cxg_col_key or "").strip() == col_key:
                return b

    cb_id = (item.cxg_course_book_id or "").strip()
    if cb_id:
        for b in unmatched:
            if (b.cxg_course_book_id or "").strip() == cb_id:
                return b

    c_id = (item.cxg_course_id or "").strip()
    b_id = (item.cxg_book_id or "").strip()
    if c_id and b_id:
        for b in unmatched:
            if (b.cxg_course_id or "").strip() == c_id and (b.cxg_book_id or "").strip() == b_id:
                return b

    in_isbn = _norm_isbn(item.isbn)
    in_course = _norm_course(item.course_name)
    if in_isbn:
        isbn_hits = [b for b in unmatched if _norm_isbn(b.isbn) == in_isbn]
        if len(isbn_hits) == 1:
            return isbn_hits[0]
        for b in isbn_hits:
            if in_course and _norm_course(b.course_name) == in_course:
                return b

    in_title = _norm_key(item.title)
    if in_title and in_course:
        for b in unmatched:
            if _norm_key(b.title) == in_title and _norm_course(b.course_name) == in_course:
                return b

    return None


async def sync_from_cxg(
    db: AsyncSession, class_id: int, user: User, body: CxgSyncIn
) -> TextbookCampaign:
    campaign = await _find_matching_campaign_for_cxg(db, class_id, body)
    normalized_roster = _normalize_roster_sids(body.cxg_roster_sids)
    acct = (body.cxg_account or "").strip() or None

    if campaign is None:
        title = (body.title or "").strip() or (
            f"{body.semester.strip()} 教材征订" if body.semester.strip() else "本学期教材征订"
        )
        campaign = TextbookCampaign(
            id=uuid4().hex,
            class_id=class_id,
            title=title,
            semester=body.semester.strip(),
            stage="collecting",
            deadline_at=_ensure_aware(body.deadline_at),
            platform_deadline_at=_ensure_aware(body.platform_deadline_at),
            discount_note=(
                body.discount_note.strip()
                if body.discount_note
                else DEFAULT_DISCOUNT_NOTE
            ),
            cxg_account=acct,
            cxg_roster_sids=normalized_roster,
            created_by_sid=user.sid,
        )
        db.add(campaign)
        await db.flush()
    else:
        if not campaign.title.strip() and body.title and body.title.strip():
            campaign.title = body.title.strip()
        if body.semester.strip():
            campaign.semester = body.semester.strip()
        if acct:
            campaign.cxg_account = acct
        if body.discount_note:
            campaign.discount_note = body.discount_note.strip()
        if body.platform_deadline_at is not None:
            campaign.platform_deadline_at = _ensure_aware(body.platform_deadline_at)
        if body.deadline_at is not None and campaign.deadline_at is None:
            campaign.deadline_at = _ensure_aware(body.deadline_at)
        if normalized_roster is not None:
            campaign.cxg_roster_sids = normalized_roster
        campaign.updated_at = _now()

    existing_books = await _load_books(db, campaign.id)
    by_col_key = {b.cxg_col_key: b for b in existing_books if b.cxg_col_key}
    matched_ids: set[str] = set()

    # Concurrently fetch & convert external Changxianggu covers into local WebP + thumb.
    cached_covers = await asyncio.gather(
        *(cache_external_cover(class_id, item.official_cover_url) for item in body.books)
    )

    for idx, (item, cached_cover_url) in enumerate(zip(body.books, cached_covers, strict=True)):
        existing = by_col_key.get(item.cxg_col_key) if item.cxg_col_key else None
        if existing is None:
            existing = _match_existing_book(item, existing_books, matched_ids)
        disc = infer_discount_rate(item.course_name, item.title, item.discount_rate)
        if existing is None:
            new_book = TextbookBook(
                id=uuid4().hex,
                campaign_id=campaign.id,
                sort_order=idx,
                cxg_col_key=item.cxg_col_key,
                cxg_book_id=item.cxg_book_id,
                cxg_course_id=item.cxg_course_id,
                cxg_course_book_id=item.cxg_course_book_id,
                course_name=item.course_name.strip(),
                course_type=normalize_course_type(item.course_name, item.course_type),
                teacher=item.teacher.strip(),
                title=item.title.strip(),
                isbn=item.isbn.strip(),
                publisher=item.publisher.strip(),
                author=item.author.strip(),
                edition=item.edition.strip(),
                official_cover_url=cached_cover_url,
                sample_pdf_url=item.sample_pdf_url,
                estimated_price=item.estimated_price,
                discount_rate=disc,
                mandatory=item.mandatory,
            )
            db.add(new_book)
            existing_books.append(new_book)
            matched_ids.add(new_book.id)
            if item.cxg_col_key:
                by_col_key[item.cxg_col_key] = new_book
        else:
            matched_ids.add(existing.id)
            if item.cxg_col_key:
                existing.cxg_col_key = item.cxg_col_key
                by_col_key[item.cxg_col_key] = existing
            existing.sort_order = idx
            existing.cxg_book_id = item.cxg_book_id or existing.cxg_book_id
            existing.cxg_course_id = item.cxg_course_id or existing.cxg_course_id
            existing.cxg_course_book_id = item.cxg_course_book_id or existing.cxg_course_book_id
            existing.course_name = item.course_name.strip()
            existing.course_type = normalize_course_type(item.course_name, item.course_type)
            existing.teacher = item.teacher.strip()
            existing.title = item.title.strip()
            if item.isbn.strip():
                existing.isbn = item.isbn.strip()
            if item.publisher.strip():
                existing.publisher = item.publisher.strip()
            if item.author.strip():
                existing.author = item.author.strip()
            if item.edition.strip():
                existing.edition = item.edition.strip()
            if cached_cover_url and not (
                existing.official_cover_url
                and "/uploads/textbooks/" in existing.official_cover_url
                and "/uploads/textbooks/" not in cached_cover_url
            ):
                existing.official_cover_url = cached_cover_url
            if item.sample_pdf_url:
                existing.sample_pdf_url = item.sample_pdf_url
            existing.estimated_price = item.estimated_price
            if item.discount_rate is not None:
                existing.discount_rate = item.discount_rate
            if "mandatory" in item.model_fields_set:
                existing.mandatory = item.mandatory

    await db.commit()
    await db.refresh(campaign)
    return campaign


async def add_book(
    db: AsyncSession, campaign: TextbookCampaign, body: TextbookBookCreateIn
) -> TextbookBook:
    existing = await _load_books(db, campaign.id)
    sort_order = body.sort_order if body.sort_order is not None else len(existing)
    book = TextbookBook(
        id=uuid4().hex,
        campaign_id=campaign.id,
        sort_order=sort_order,
        course_name=body.course_name.strip(),
        course_type=body.course_type.strip() or "必修",
        teacher=body.teacher.strip(),
        title=body.title.strip(),
        isbn=body.isbn.strip(),
        publisher=body.publisher.strip(),
        author=body.author.strip(),
        edition=body.edition.strip(),
        official_cover_url=body.official_cover_url,
        sample_pdf_url=body.sample_pdf_url,
        estimated_price=body.estimated_price,
        discount_rate=infer_discount_rate(body.course_name, body.title, body.discount_rate),
        final_price=body.final_price,
        mandatory=body.mandatory,
        edition_change_note=body.edition_change_note.strip(),
    )
    db.add(book)
    campaign.updated_at = _now()
    await db.commit()
    await db.refresh(book)
    return book


async def update_book(
    db: AsyncSession, campaign: TextbookCampaign, book: TextbookBook, body: TextbookBookUpdateIn
) -> TextbookBook:
    payload = body.model_dump(exclude_unset=True)
    for field in ("course_name", "course_type", "teacher", "title", "isbn", "publisher", "author", "edition", "edition_change_note"):
        if field in payload and payload[field] is not None:
            setattr(book, field, payload[field].strip())
    if "estimated_price" in payload and payload["estimated_price"] is not None:
        book.estimated_price = payload["estimated_price"]
    if "discount_rate" in payload and payload["discount_rate"] is not None:
        book.discount_rate = payload["discount_rate"]
    if payload.get("clear_final_price"):
        book.final_price = None
    elif "final_price" in payload:
        book.final_price = payload["final_price"]
    if "mandatory" in payload and payload["mandatory"] is not None:
        book.mandatory = payload["mandatory"]
    if "sort_order" in payload and payload["sort_order"] is not None:
        book.sort_order = payload["sort_order"]
    campaign.updated_at = _now()
    await db.commit()
    await db.refresh(book)
    return book


async def delete_book(
    db: AsyncSession, campaign: TextbookCampaign, book: TextbookBook
) -> None:
    await db.execute(
        delete(TextbookOrderItem).where(
            TextbookOrderItem.campaign_id == campaign.id,
            TextbookOrderItem.book_id == book.id,
        )
    )
    await db.delete(book)
    campaign.updated_at = _now()
    await db.commit()


async def batch_update_prices(
    db: AsyncSession, campaign: TextbookCampaign, body: BatchBookPricesIn
) -> None:
    books = {b.id: b for b in await _load_books(db, campaign.id)}
    for item in body.items:
        b = books.get(item.book_id)
        if b is None:
            continue
        if "final_price" in item.model_fields_set:
            b.final_price = item.final_price
        if item.discount_rate is not None:
            b.discount_rate = item.discount_rate
        if item.edition_change_note is not None:
            b.edition_change_note = item.edition_change_note.strip()
    campaign.updated_at = _now()
    await db.commit()


async def upsert_student_order(
    db: AsyncSession,
    campaign: TextbookCampaign,
    target_sid: str,
    actor: User,
    body: StudentOrderUpsertIn,
    *,
    is_committee_override: bool,
) -> None:
    if not is_committee_override and _is_locked_for_student(campaign):
        raise HTTPException(
            status_code=400, detail="当前征订已锁单或已截止，如需修改请联系班委"  # noqa: RUF001
        )

    books = await _load_books(db, campaign.id)
    valid_ids = {b.id for b in books}
    mandatory_ids = {b.id for b in books if b.mandatory}
    has_electives = any("选" in b.course_type or "选修" in b.course_name for b in books)

    if body.mode == "all":
        if not is_committee_override and has_electives:
            raise HTTPException(
                status_code=400,
                detail="本批次包含选修书目，已禁用「全部订」，请使用「部分订」逐本勾选",  # noqa: RUF001
            )
        chosen_ids = set(valid_ids)
    elif body.mode == "none":
        chosen_ids = set(mandatory_ids)
    else:
        selected_valid = set(body.book_ids) & valid_ids
        if not selected_valid:
            raise HTTPException(
                status_code=400,
                detail="部分订购请至少选择一本有效教材，若不订购请选择「全部不订」",  # noqa: RUF001
            )
        chosen_ids = selected_valid | mandatory_ids

    now = _now()
    order = await db.get(TextbookOrder, (campaign.id, target_sid))
    if order is None:
        order = TextbookOrder(
            campaign_id=campaign.id,
            sid=target_sid,
            mode=body.mode,
            student_note=body.student_note.strip(),
            submitted_at=now,
            updated_by_sid=actor.sid,
            payment_status="exempt" if not chosen_ids else "unpaid",
            updated_at=now,
        )
        db.add(order)
    else:
        order.mode = body.mode
        order.student_note = body.student_note.strip()
        order.submitted_at = now
        order.updated_by_sid = actor.sid
        order.updated_at = now
        if not chosen_ids and order.payment_status == "unpaid":
            order.payment_status = "exempt"
        elif chosen_ids and order.payment_status == "exempt":
            order.payment_status = "unpaid"

    existing_items_stmt = select(TextbookOrderItem).where(
        TextbookOrderItem.campaign_id == campaign.id,
        TextbookOrderItem.sid == target_sid,
    )
    existing_items = {
        it.book_id: it for it in (await db.execute(existing_items_stmt)).scalars().all()
    }

    for bid in set(existing_items.keys()) - chosen_ids:
        await db.execute(
            delete(TextbookOrderItem).where(
                TextbookOrderItem.campaign_id == campaign.id,
                TextbookOrderItem.sid == target_sid,
                TextbookOrderItem.book_id == bid,
            )
        )
    for bid in chosen_ids - set(existing_items.keys()):
        db.add(
            TextbookOrderItem(
                campaign_id=campaign.id,
                sid=target_sid,
                book_id=bid,
                picked_up=False,
            )
        )

    await db.commit()


async def _save_validated_image(file: UploadFile, subdir: str, prefix: str) -> str:
    content_type = (file.content_type or "").lower()
    if content_type and content_type not in ALLOWED_IMAGE_TYPES and content_type != "application/octet-stream":
        raise HTTPException(status_code=400, detail="仅支持 png / jpg / webp 图片")
    data = await file.read(MAX_IMAGE_BYTES + 1)
    if not data:
        raise HTTPException(status_code=400, detail="图片文件为空")
    if len(data) > MAX_IMAGE_BYTES:
        raise HTTPException(status_code=400, detail="图片不能超过 10 MB")
    try:
        with Image.open(io.BytesIO(data)) as img:
            fmt = img.format
            img.verify()
    except (UnidentifiedImageError, OSError, SyntaxError, ValueError) as e:
        raise HTTPException(status_code=400, detail="无法解析图片内容") from e

    ext = ALLOWED_PIL_FORMATS.get(fmt or "")
    if not ext:
        raise HTTPException(status_code=400, detail="仅支持 png / jpg / webp 图片")

    target_dir = UPLOAD_ROOT / subdir
    target_dir.mkdir(parents=True, exist_ok=True)
    fname = f"{prefix}-{int(time.time())}-{secrets.token_hex(4)}{ext}"
    (target_dir / fname).write_bytes(data)
    return f"{settings.public_base_url.rstrip('/')}/uploads/textbooks/{subdir}/{fname}"


def _save_webp_cover_pair_sync(data: bytes, subdir: str, stem: str) -> str:
    """Decode image bytes, normalize EXIF orientation, and write full + thumb WebP files."""
    with Image.open(io.BytesIO(data)) as raw:
        fmt = raw.format
        if fmt not in ALLOWED_PIL_FORMATS:
            raise ValueError(f"unsupported image format: {fmt}")
        img = ImageOps.exif_transpose(raw)
        has_alpha = img.mode in ("RGBA", "LA") or (
            img.mode == "P" and "transparency" in img.info
        )
        converted = img.convert("RGBA" if has_alpha else "RGB")

    target_dir = UPLOAD_ROOT / subdir
    target_dir.mkdir(parents=True, exist_ok=True)

    full_img = converted.copy()
    full_img.thumbnail(COVER_FULL_MAX_SIZE, Image.Resampling.LANCZOS)
    full_path = target_dir / f"{stem}.webp"
    full_img.save(full_path, format="WEBP", quality=84, method=4)

    thumb_img = converted.copy()
    thumb_img.thumbnail(COVER_THUMB_MAX_SIZE, Image.Resampling.LANCZOS)
    thumb_path = target_dir / f"{stem}_thumb.webp"
    thumb_img.save(thumb_path, format="WEBP", quality=80, method=4)

    return f"{settings.public_base_url.rstrip('/')}/uploads/textbooks/{subdir}/{stem}.webp"


def _is_allowed_external_cover_url(url: str) -> bool:
    try:
        parsed = urlparse(url)
    except ValueError:
        return False
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        return False
    host = parsed.hostname.lower()
    return any(
        host == suffix or (suffix.startswith(".") and host.endswith(suffix))
        for suffix in ALLOWED_COVER_HOST_SUFFIXES
    )


async def cache_external_cover(class_id: int, url: str | None) -> str | None:
    """Fetch a Changxianggu official cover once and persist resized local WebP + thumb."""
    if not url:
        return None
    cleaned = url.strip()
    if not cleaned or "/uploads/textbooks/" in cleaned:
        return cleaned or None
    if not _is_allowed_external_cover_url(cleaned):
        return cleaned

    https_url = "https://" + cleaned[7:] if cleaned.startswith("http://") else cleaned
    stem = hashlib.sha1(https_url.encode("utf-8")).hexdigest()[:16]
    subdir = f"{class_id}/official"
    target_dir = UPLOAD_ROOT / subdir
    if (target_dir / f"{stem}.webp").is_file() and (target_dir / f"{stem}_thumb.webp").is_file():
        return f"{settings.public_base_url.rstrip('/')}/uploads/textbooks/{subdir}/{stem}.webp"

    headers = {
        "Referer": "https://www.changxianggu.com/",
        "User-Agent": (
            "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
            "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
        ),
    }
    candidates = [https_url] if https_url == cleaned else [https_url, cleaned]
    try:
        async with httpx.AsyncClient(timeout=12.0, follow_redirects=True) as client:
            data: bytes | None = None
            for candidate in candidates:
                resp = await client.get(candidate, headers=headers)
                if resp.status_code == 200 and resp.content and len(resp.content) <= MAX_IMAGE_BYTES:
                    data = resp.content
                    break
            if not data:
                return https_url
        return await asyncio.to_thread(_save_webp_cover_pair_sync, data, subdir, stem)
    except Exception as exc:  # cover caching is best-effort
        _log.warning("Failed to cache cover %s: %s", https_url, exc)
        return https_url


async def save_book_actual_cover(
    db: AsyncSession, class_id: int, book: TextbookBook, file: UploadFile
) -> str:
    content_type = (file.content_type or "").lower()
    if (
        content_type
        and content_type not in ALLOWED_IMAGE_TYPES
        and content_type != "application/octet-stream"
    ):
        raise HTTPException(status_code=400, detail="仅支持 png / jpg / webp 图片")
    data = await file.read(MAX_IMAGE_BYTES + 1)
    if not data:
        raise HTTPException(status_code=400, detail="图片文件为空")
    if len(data) > MAX_IMAGE_BYTES:
        raise HTTPException(status_code=400, detail="图片不能超过 10 MB")
    stem = f"{book.id[:12]}-{int(time.time())}-{secrets.token_hex(4)}"
    try:
        url = await asyncio.to_thread(_save_webp_cover_pair_sync, data, f"{class_id}/covers", stem)
    except (UnidentifiedImageError, OSError, SyntaxError, ValueError) as e:
        raise HTTPException(status_code=400, detail="仅支持有效的 png / jpg / webp 图片") from e
    book.actual_cover_url = url
    await db.commit()
    return url


async def save_campaign_qr(
    db: AsyncSession,
    class_id: int,
    campaign: TextbookCampaign,
    channel: str,
    file: UploadFile,
) -> str:
    if channel not in ("wechat", "alipay"):
        raise HTTPException(status_code=400, detail="仅支持 wechat 或 alipay 收款码")
    url = await _save_validated_image(file, f"{class_id}/qr", f"{campaign.id[:8]}-{channel}")
    if channel == "wechat":
        campaign.wechat_qr_url = url
    else:
        campaign.alipay_qr_url = url
    campaign.updated_at = _now()
    await db.commit()
    return url


async def submit_my_payment(
    db: AsyncSession,
    class_id: int,
    campaign: TextbookCampaign,
    user: User,
    payment_ref: str,
    file: UploadFile | None,
) -> None:
    order = await db.get(TextbookOrder, (campaign.id, user.sid))
    valid_book_ids = {b.id for b in await _load_books(db, campaign.id)}
    items_stmt = select(TextbookOrderItem).where(
        TextbookOrderItem.campaign_id == campaign.id,
        TextbookOrderItem.sid == user.sid,
    )
    items = [
        it for it in (await db.execute(items_stmt)).scalars().all() if it.book_id in valid_book_ids
    ]
    if order is None or not items:
        raise HTTPException(status_code=400, detail="你本次未订购教材，无需缴费")  # noqa: RUF001

    proof_url = order.payment_proof_url
    if file is not None and file.filename:
        proof_url = await _save_validated_image(
            file, f"{class_id}/proofs/{campaign.id[:8]}", user.sid
        )

    order.payment_proof_url = proof_url
    order.payment_ref = payment_ref.strip()[:120]
    order.payment_status = "submitted"
    order.payment_submitted_at = _now()
    order.updated_at = _now()
    await db.commit()


async def verify_payment(
    db: AsyncSession,
    campaign: TextbookCampaign,
    target_sid: str,
    actor: User,
    body: PaymentVerifyIn,
) -> None:
    order = await db.get(TextbookOrder, (campaign.id, target_sid))
    now = _now()
    if order is None:
        order = TextbookOrder(
            campaign_id=campaign.id,
            sid=target_sid,
            mode="none",
            payment_status=body.payment_status,
            paid_amount=_round2(body.paid_amount) if body.paid_amount is not None else None,
            payment_note=(body.payment_note or "").strip(),
            payment_verified_at=now if body.payment_status == "verified" else None,
            payment_verified_by_sid=actor.sid if body.payment_status == "verified" else None,
            updated_at=now,
        )
        db.add(order)
    else:
        order.payment_status = body.payment_status
        if "paid_amount" in body.model_fields_set:
            order.paid_amount = _round2(body.paid_amount) if body.paid_amount is not None else None
        if body.payment_note is not None:
            order.payment_note = body.payment_note.strip()
        if body.payment_status == "verified":
            order.payment_verified_at = now
            order.payment_verified_by_sid = actor.sid
        else:
            order.payment_verified_at = None
            order.payment_verified_by_sid = None
        order.updated_at = now
    await db.commit()


async def update_pickup(
    db: AsyncSession,
    campaign: TextbookCampaign,
    target_sid: str,
    actor: User,
    body: PickupUpdateIn,
) -> None:
    now = _now()
    stmt = select(TextbookOrderItem).where(
        TextbookOrderItem.campaign_id == campaign.id,
        TextbookOrderItem.sid == target_sid,
    )
    if not body.pickup_all:
        if not body.book_id:
            raise HTTPException(status_code=400, detail="请指定书目或选择一键全部领取")
        stmt = stmt.where(TextbookOrderItem.book_id == body.book_id)

    rows = list((await db.execute(stmt)).scalars().all())
    if not rows:
        raise HTTPException(status_code=404, detail="该同学没有对应的已订教材记录")

    for row in rows:
        row.picked_up = body.picked_up
        row.picked_up_at = now if body.picked_up else None
        row.picked_up_by_sid = actor.sid if body.picked_up else None
    await db.commit()


async def build_cxg_sync_payload(
    db: AsyncSession, campaign: TextbookCampaign, class_id: int
) -> CxgSyncPayloadOut:
    books = await _load_books(db, campaign.id)
    members = await class_svc.list_class_members(db, class_id)
    orders_map = await _load_orders(db, campaign.id)
    items_map = await _load_items(db, campaign.id)
    col_key_by_id = {b.id: b.cxg_col_key for b in books}

    students: list[CxgSyncStudentPayloadOut] = []
    unresponded: list[str] = []
    for m in members:
        o = orders_map.get(m.sid)
        responded = o is not None and o.submitted_at is not None
        if not responded:
            unresponded.append(m.sid)
        m_items = items_map.get(m.sid, [])
        b_ids = [it.book_id for it in m_items if it.book_id in col_key_by_id]
        c_keys = [col_key_by_id[bid] for bid in b_ids if col_key_by_id[bid]]
        students.append(
            CxgSyncStudentPayloadOut(
                sid=m.sid,
                name=m.name,
                responded=responded,
                mode=o.mode if responded else None,  # type: ignore[arg-type]
                book_ids=b_ids,
                cxg_col_keys=c_keys,
            )
        )

    return CxgSyncPayloadOut(
        campaign_id=campaign.id,
        title=campaign.title,
        stage=campaign.stage,  # type: ignore[arg-type]
        books=[
            CxgSyncBookPayloadOut(
                id=b.id,
                cxg_col_key=b.cxg_col_key,
                cxg_book_id=b.cxg_book_id,
                cxg_course_book_id=b.cxg_course_book_id,
                isbn=b.isbn,
                course_name=b.course_name,
                title=b.title,
                mandatory=b.mandatory,
            )
            for b in books
        ],
        students=students,
        unresponded_sids=unresponded,
    )


MODE_LABELS = {
    "all": "全部订",
    "partial": "部分订",
    "none": "全部不订",
    None: "未填报",
}

PAY_LABELS = {
    "unpaid": "未缴费",
    "submitted": "已上传待核对",
    "verified": "已确认收款",
    "issue": "金额异常",
    "exempt": "无需缴费",
}


async def build_export_csv(
    db: AsyncSession, campaign: TextbookCampaign, user: User, class_id: int, kind: str
) -> tuple[bytes, str]:
    detail = await build_campaign_detail(db, campaign, user, class_id)
    members = detail.members or []
    books = detail.books

    buf = io.StringIO()
    writer = csv.writer(buf)

    if kind == "payment":
        writer.writerow(
            [
                "学号",
                "姓名",
                "订购本数",
                "预估折后参考(元)",
                "最终应付(元)",
                "实收核销(元)",
                "收款状态",
                "转账说明/单号",
                "班委备注",
            ]
        )
        for m in members:
            writer.writerow(
                [
                    m.sid,
                    m.name,
                    len(m.book_ids),
                    f"{m.estimated_total:.2f}",
                    f"{m.payable_amount:.2f}" if m.payable_amount is not None else "待录单价",
                    f"{m.paid_amount:.2f}"
                    if m.paid_amount is not None
                    else (
                        f"{m.payable_amount:.2f}"
                        if m.payment_status == "verified" and m.payable_amount is not None
                        else ""
                    ),
                    PAY_LABELS.get(m.payment_status, m.payment_status),
                    m.payment_ref,
                    m.payment_note,
                ]
            )
        writer.writerow([])
        writer.writerow(
            [
                "合计",
                f"需缴 {detail.payment_stats.payers_total} 人 / 已核销 {detail.payment_stats.payers_verified} 人",
                detail.pickup_stats.total_copies,
                f"{detail.payment_stats.estimated_class_total:.2f}",
                f"{detail.payment_stats.total_receivable:.2f}",
                f"{detail.payment_stats.total_received:.2f}",
                f"待核对 ¥{detail.payment_stats.total_pending_review:.2f}",
                f"未缴 ¥{detail.payment_stats.total_unpaid:.2f}",
                "",
            ]
        )
        fname = f"{campaign.title}_收款对账表.csv"
    elif kind == "pickup":
        header = ["学号", "姓名", "订购本数", "已领本数"] + [
            f"{b.title}({b.course_name})" for b in books
        ]
        writer.writerow(header)
        for m in members:
            ordered = set(m.book_ids)
            picked = set(m.picked_up_book_ids)
            row: list[object] = [m.sid, m.name, len(ordered), len(picked)]
            for b in books:
                if b.id not in ordered:
                    row.append("-")
                elif b.id in picked:
                    row.append("已领")
                else:
                    row.append("待领")
            writer.writerow(row)
        fname = f"{campaign.title}_发书核对表.csv"
    else:
        header = ["学号", "姓名", "选书状态", "订购本数"] + [
            f"{b.title}" for b in books
        ] + ["预估参考(元)", "学生备注", "签字确认"]
        writer.writerow(header)
        for m in members:
            ordered = set(m.book_ids)
            row = [
                m.sid,
                m.name,
                MODE_LABELS.get(m.mode, "未填报"),
                len(ordered),
            ]
            for b in books:
                row.append("√" if b.id in ordered else "")
            row.extend([f"{m.estimated_total:.2f}", m.student_note, ""])
            writer.writerow(row)
        summary_row: list[object] = ["合计", f"已填报 {detail.selection_stats.responded_count}/{detail.selection_stats.total_members}", "", detail.pickup_stats.total_copies]
        for b in books:
            summary_row.append(b.selected_count)
        summary_row.extend([f"{detail.payment_stats.estimated_class_total:.2f}", "", ""])
        writer.writerow(summary_row)
        fname = f"{campaign.title}_选书签字确认表.csv"

    return ("\ufeff" + buf.getvalue()).encode("utf-8"), fname
