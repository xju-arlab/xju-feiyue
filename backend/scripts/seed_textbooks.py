"""Idempotently seed a sample textbook campaign for the local demo class (计算机24-3).

Usage (from backend/):
    uv run python scripts/seed_textbooks.py

Never drops existing data; matches by (class_id, cxg_account) so re-running
updates the demo catalog in place while preserving manual edits/orders.
"""
# ruff: noqa: RUF001

from __future__ import annotations

import asyncio
import sys
from datetime import UTC, datetime, timedelta
from pathlib import Path

from sqlalchemy import select

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.db.models import StudentClass, User  # noqa: E402
from app.db.session import AsyncSessionLocal  # noqa: E402
from app.schemas.textbooks import CxgBookIn, CxgSyncIn  # noqa: E402
from app.services import textbooks as svc  # noqa: E402

DEMO_CLASS_SHORT_NAME = "计算机24-3"
DEMO_CXG_ACCOUNT = "demo_cs24_3"

SAMPLE_BOOKS = [
    CxgBookIn(
        cxg_col_key="demo_os_9787560633503",
        cxg_book_id="demo_1",
        course_name="操作系统原理",
        course_type="必修",
        teacher="张明",
        title="计算机操作系统（第四版）",
        isbn="9787560633503",
        publisher="西安电子科技大学出版社",
        author="汤小丹 / 梁红兵 / 哲凤屏",
        edition="第4版",
        estimated_price=49.0,
        mandatory=False,
    ),
    CxgBookIn(
        cxg_col_key="demo_net_9787121411748",
        cxg_book_id="demo_2",
        course_name="计算机网络",
        course_type="必修",
        teacher="李华",
        title="计算机网络（第8版）",
        isbn="9787121411748",
        publisher="电子工业出版社",
        author="谢希仁",
        edition="第8版",
        estimated_price=59.8,
        mandatory=False,
    ),
    CxgBookIn(
        cxg_col_key="demo_xj_9787040605594",
        cxg_book_id="demo_3",
        course_name="习近平新时代中国特色社会主义思想概论",
        course_type="必修",
        teacher="王芳",
        title="习近平新时代中国特色社会主义思想概论",
        isbn="9787040605594",
        publisher="高等教育出版社",
        author="本书编写组",
        edition="2023年版",
        estimated_price=28.0,
        mandatory=True,
    ),
    CxgBookIn(
        cxg_col_key="demo_db_9787040406641",
        cxg_book_id="demo_4",
        course_name="数据库系统概论",
        course_type="必修",
        teacher="陈刚",
        title="数据库系统概论（第6版）",
        isbn="9787040406641",
        publisher="高等教育出版社",
        author="王珊 / 杜小勇 / 陈红",
        edition="第6版",
        estimated_price=0.0,
        mandatory=False,
    ),
]


async def seed_demo_textbooks() -> str:
    async with AsyncSessionLocal() as db:
        clazz = (
            await db.execute(
                select(StudentClass).where(StudentClass.short_name == DEMO_CLASS_SHORT_NAME)
            )
        ).scalar_one_or_none()
        if clazz is None:
            raise SystemExit(
                f"Class {DEMO_CLASS_SHORT_NAME!r} not found. Run scripts/seed.py first."
            )

        members = list(
            (
                await db.execute(
                    select(User).where(User.class_id == clazz.id).order_by(User.sid)
                )
            )
            .scalars()
            .all()
        )
        actor = next((m for m in members if m.is_class_committee), members[0] if members else None)
        if actor is None:
            raise SystemExit(f"No members found in class {DEMO_CLASS_SHORT_NAME!r}.")

        now = datetime.now(UTC)
        payload = CxgSyncIn(
            title="2026-2027学年第一学期教材征订（演示）",
            semester="2026-2027-1",
            cxg_account=DEMO_CXG_ACCOUNT,
            deadline_at=now + timedelta(days=5),
            platform_deadline_at=now + timedelta(days=7),
            cxg_roster_sids=[m.sid for m in members],
            books=SAMPLE_BOOKS,
        )
        campaign = await svc.sync_from_cxg(db, clazz.id, actor, payload)
        return campaign.id


async def main() -> None:
    cid = await seed_demo_textbooks()
    print(f"Seeded demo textbook campaign id={cid} ({len(SAMPLE_BOOKS)} books)")


if __name__ == "__main__":
    asyncio.run(main())
