"""成绩单中转 /notes/transcript-stash：POST 暂存 + 本人 GET 取回(取后即删)。"""
from __future__ import annotations

import base64
import json

import pytest
from httpx import AsyncClient

PDF = b"%PDF-1.4\nfake transcript bytes\n%%EOF"


@pytest.mark.asyncio
async def test_stash_then_owner_fetch(
    client: AsyncClient, demo_user, auth_headers: dict[str, str]
) -> None:
    # 书签回传（无鉴权，带学号）。
    r = await client.post(
        "/notes/transcript-stash",
        data={"sid": demo_user.sid},
        files={"file": ("查看成绩.pdf", PDF, "application/pdf")},
    )
    assert r.status_code == 200, r.text
    assert r.json() == {"ok": True}

    # 本人取回 → 拿到 PDF 字节。
    r = await client.get("/notes/transcript-stash", headers=auth_headers)
    assert r.status_code == 200
    assert r.headers["content-type"] == "application/pdf"
    assert r.content == PDF

    # 取后即删 → 再取 204。
    r = await client.get("/notes/transcript-stash", headers=auth_headers)
    assert r.status_code == 204


@pytest.mark.asyncio
async def test_stash_bundle_with_selection(
    client: AsyncClient, demo_user, auth_headers: dict[str, str]
) -> None:
    selection = {
        "currentSemester": "2026-2027学年第二学期",
        "nj": "2024",
        "zydm": "1040",
        "zymc": "计算机科学与技术",
        "courses": [
            {
                "code": "122000149",
                "course": "[122000149]大数据分析",
                "name": "大数据分析",
                "credit": 2.0,
                "category": "理论课 专业-24/选修课-24",
                "status": "选中",
                "semester": "2026-2027学年第二学期",
                "crossDept": False,
            }
        ],
    }
    r = await client.post(
        "/notes/transcript-stash",
        data={"sid": demo_user.sid, "selection": json.dumps(selection, ensure_ascii=False)},
        files={"file": ("查看成绩.pdf", PDF, "application/pdf")},
    )
    assert r.status_code == 200, r.text

    r = await client.get(
        "/notes/transcript-stash?format=bundle", headers=auth_headers
    )
    assert r.status_code == 200
    body = r.json()
    assert base64.b64decode(body["pdf_base64"]) == PDF
    assert body["selection"] == selection

    # 取后即删 → 再取 204。
    r = await client.get(
        "/notes/transcript-stash?format=bundle", headers=auth_headers
    )
    assert r.status_code == 204


@pytest.mark.asyncio
async def test_stash_malformed_selection_degrades_gracefully(
    client: AsyncClient, demo_user, auth_headers: dict[str, str]
) -> None:
    r = await client.post(
        "/notes/transcript-stash",
        data={"sid": demo_user.sid, "selection": "{broken json"},
        files={"file": ("查看成绩.pdf", PDF, "application/pdf")},
    )
    assert r.status_code == 200

    r = await client.get(
        "/notes/transcript-stash?format=bundle", headers=auth_headers
    )
    assert r.status_code == 200
    body = r.json()
    assert base64.b64decode(body["pdf_base64"]) == PDF
    assert body["selection"] is None


@pytest.mark.asyncio
async def test_get_requires_auth(client: AsyncClient) -> None:
    r = await client.get("/notes/transcript-stash")
    assert r.status_code == 401


@pytest.mark.asyncio
async def test_rejects_non_pdf(client: AsyncClient) -> None:
    r = await client.post(
        "/notes/transcript-stash",
        data={"sid": "20211010001"},
        files={"file": ("x.pdf", b"not a pdf", "application/pdf")},
    )
    assert r.status_code == 400
