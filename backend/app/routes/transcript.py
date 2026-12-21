"""通识与专业成绩单中转（学分统计「自动导入」用）。

为什么要中转：feiyue 与教务系统(jwxt)不同源，前端无法跨域拉 PDF；jwxt 登录跳转 +
CAS 的 COOP 又会切断 window.opener，使 postMessage 回传不可靠。改由运行在 jwxt 页内的
「导入飞跃」扩展/书签把导出的 PDF（及可选的选课结果 JSON）**POST 到这里按学号暂存**，
学分统计页轮询取回——不依赖 opener，登录跳转/COOP 都不影响。

挂在 `/notes/*` 下（既有 nginx 已代理该前缀，无需新增 location）。路径是静态的
`transcript-stash`，不与 notes 的 `/notes/{note_id}`（仅 PATCH/DELETE）冲突。

暂存仅内存、5 分钟 TTL。POST 无鉴权（扩展在 jwxt 页、没有 feiyue token），按学号存；
GET 需 feiyue 登录，只返回**本人**学号对应的暂存件，取后即删。
"""
from __future__ import annotations

import base64
import json
import time
from typing import Any

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Response, UploadFile
from fastapi.responses import JSONResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import CrossDisciplinaryCourse, User
from app.deps import get_current_user, get_db

router = APIRouter(prefix="/notes", tags=["transcript"])

_TTL_SECONDS = 300.0
_MAX_BYTES = 10 * 1024 * 1024
_MAX_SELECTION_BYTES = 512 * 1024
# sid -> (pdf_bytes, selection_dict_or_none, expiry_epoch)。单进程内存即可：暂存件几秒内就被本人取走。
_STASH: dict[str, tuple[bytes, dict[str, Any] | None, float]] = {}


def _gc(now: float) -> None:
    for sid in [s for s, (_, _, exp) in _STASH.items() if exp < now]:
        _STASH.pop(sid, None)


def _parse_selection(raw: str | None) -> dict[str, Any] | None:
    """宽容解析可选的选课结果 JSON：超长或格式异常时降级为 None，不影响主成绩单 PDF。"""
    if not raw:
        return None
    if len(raw.encode("utf-8")) > _MAX_SELECTION_BYTES:
        return None
    try:
        parsed = json.loads(raw)
    except (ValueError, TypeError):
        return None
    return parsed if isinstance(parsed, dict) else None


@router.post("/transcript-stash")
async def stash_transcript(
    sid: str = Form(...),
    file: UploadFile = File(...),
    selection: str | None = Form(None),
) -> dict[str, bool]:
    """扩展/书签回传：暂存某学号的成绩单 PDF 与可选的选课结果 JSON（无鉴权，按学号存）。"""
    data = await file.read()
    if not data or len(data) > _MAX_BYTES or data[:5] != b"%PDF-":
        raise HTTPException(status_code=400, detail="无效或过大的 PDF")
    key = sid.strip()
    if not key:
        raise HTTPException(status_code=400, detail="缺少学号")
    parsed_selection = _parse_selection(selection)
    now = time.time()
    _gc(now)
    _STASH[key] = (data, parsed_selection, now + _TTL_SECONDS)
    return {"ok": True}


@router.get("/transcript-stash")
async def get_transcript(
    format: str | None = Query(None),
    user: User = Depends(get_current_user),
) -> Response:
    """学分统计页轮询取回**本人**的暂存件；无则 204，有则返回并删除。

    默认返回原始 `application/pdf`（保持向后兼容）；`?format=bundle` 返回 JSON：
    `{"pdf_base64": "...", "selection": {...} | null}`。
    """
    _gc(time.time())
    item = _STASH.pop(user.sid, None)
    if not item:
        return Response(status_code=204)
    pdf_bytes, selection, _ = item
    if format == "bundle":
        return JSONResponse(
            content={
                "pdf_base64": base64.b64encode(pdf_bytes).decode("ascii"),
                "selection": selection,
            }
        )
    return Response(content=pdf_bytes, media_type="application/pdf")


@router.get("/cross-disciplinary-courses")
async def list_cross_disciplinary_courses(
    semester: str | None = Query(None),
    exclude_cs: bool = Query(False, alias="excludeCs"),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    """查询数据库中的学科交叉课 / 跨专业选修课清单（按学期与可选过滤计算机学院）。"""
    sem_rows = (
        await db.execute(
            select(CrossDisciplinaryCourse.semester)
            .distinct()
            .order_by(CrossDisciplinaryCourse.semester.desc())
        )
    ).scalars().all()

    stmt = select(CrossDisciplinaryCourse).order_by(
        CrossDisciplinaryCourse.semester.desc(),
        CrossDisciplinaryCourse.dept.asc(),
        CrossDisciplinaryCourse.code.asc(),
        CrossDisciplinaryCourse.class_no.asc(),
    )
    if semester:
        stmt = stmt.where(CrossDisciplinaryCourse.semester == semester.strip())
    if exclude_cs:
        stmt = stmt.where(CrossDisciplinaryCourse.is_cs_college.is_(False))

    rows = (await db.execute(stmt)).scalars().all()
    return {
        "semesters": list(sem_rows),
        "total": len(rows),
        "courses": [
            {
                "id": c.id,
                "semester": c.semester,
                "source": c.source,
                "seq": c.seq,
                "dept": c.dept,
                "code": c.code,
                "name": c.name,
                "credit": c.credit,
                "category": c.category,
                "classNo": c.class_no,
                "className": c.class_name,
                "capacity": c.capacity,
                "enrolled": c.enrolled,
                "available": c.available,
                "weeks": c.weeks,
                "teachers": c.teachers,
                "schedule": c.schedule,
                "location": c.location,
                "campus": c.campus,
                "isCsCollege": c.is_cs_college,
                "note": c.note,
            }
            for c in rows
        ],
    }
