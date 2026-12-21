"""Idempotently seed `cross_disciplinary_courses` from `backend/data/cross_courses/courses.json`.

Usage (from backend/):
    uv run python scripts/seed_cross_courses.py
"""
from __future__ import annotations

import asyncio
import json
import sys
from pathlib import Path

from sqlalchemy import delete

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.db.models import CrossDisciplinaryCourse  # noqa: E402
from app.db.session import AsyncSessionLocal  # noqa: E402

SEED_JSON = BACKEND_DIR / "data" / "cross_courses" / "courses.json"


async def seed_from_file(path: Path = SEED_JSON) -> dict[str, int]:
    payload = json.loads(path.read_text(encoding="utf-8"))
    courses = payload["courses"]
    semesters = sorted({c["semester"] for c in courses})

    counts: dict[str, int] = {}
    async with AsyncSessionLocal() as db:
        for sem in semesters:
            await db.execute(
                delete(CrossDisciplinaryCourse).where(
                    CrossDisciplinaryCourse.semester == sem
                )
            )
            sem_rows = [c for c in courses if c["semester"] == sem]
            db.add_all(
                [
                    CrossDisciplinaryCourse(
                        semester=c["semester"],
                        source=c["source"],
                        seq=c.get("seq"),
                        dept=c.get("dept", ""),
                        code=c["code"],
                        name=c["name"],
                        credit=c.get("credit"),
                        category=c.get("category", ""),
                        class_no=c.get("class_no", ""),
                        class_name=c.get("class_name", ""),
                        capacity=c.get("capacity"),
                        enrolled=c.get("enrolled", ""),
                        available=c.get("available"),
                        weeks=c.get("weeks", ""),
                        teachers=c.get("teachers", ""),
                        schedule=c.get("schedule", ""),
                        location=c.get("location", ""),
                        campus=c.get("campus", ""),
                        is_cs_college=bool(c.get("is_cs_college", False)),
                        note=c.get("note", ""),
                    )
                    for c in sem_rows
                ]
            )
            counts[sem] = len(sem_rows)
        await db.commit()
    return counts


async def main() -> None:
    counts = await seed_from_file()
    total = sum(counts.values())
    print(f"Seeded {total} cross_disciplinary_courses rows: {counts}")


if __name__ == "__main__":
    asyncio.run(main())
