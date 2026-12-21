"""HTTP routes for /classes/me/textbooks/* (教材征订、收款对账、发书核对)."""

from __future__ import annotations

from typing import Annotated
from urllib.parse import quote

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Response, UploadFile
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import User
from app.deps import get_current_user, get_db
from app.schemas.textbooks import (
    BatchBookPricesIn,
    CxgSyncIn,
    CxgSyncPayloadOut,
    PaymentVerifyIn,
    PickupUpdateIn,
    StudentOrderUpsertIn,
    TextbookBookCreateIn,
    TextbookBookUpdateIn,
    TextbookCampaignCreateIn,
    TextbookCampaignDetailOut,
    TextbookCampaignListOut,
    TextbookCampaignUpdateIn,
)
from app.services import classes as class_svc
from app.services import textbooks as svc

router = APIRouter(prefix="/classes/me/textbooks", tags=["textbooks"])
CurrentUser = Annotated[User, Depends(get_current_user)]
Database = Annotated[AsyncSession, Depends(get_db)]


async def _ensure_member_in_class(db: AsyncSession, sid: str, class_id: int) -> None:
    target = await db.get(User, sid)
    if target is None or target.class_id != class_id:
        raise HTTPException(status_code=404, detail="该同学不在本班级")


@router.get("", response_model=TextbookCampaignListOut)
async def list_campaigns(user: CurrentUser, db: Database) -> TextbookCampaignListOut:
    class_id = class_svc.ensure_in_class(user)
    return TextbookCampaignListOut(
        items=await svc.list_campaigns(db, user, class_id),
        can_manage=svc.can_manage(user, class_id),
    )


@router.post("", response_model=TextbookCampaignDetailOut, status_code=201)
async def create_campaign(
    body: TextbookCampaignCreateIn, user: CurrentUser, db: Database
) -> TextbookCampaignDetailOut:
    class_id = class_svc.ensure_in_class(user)
    class_svc.ensure_committee(user, class_id)
    campaign = await svc.create_campaign(db, class_id, user, body)
    return await svc.build_campaign_detail(db, campaign, user, class_id)


@router.post("/sync-cxg", response_model=TextbookCampaignDetailOut)
async def sync_from_cxg(
    body: CxgSyncIn, user: CurrentUser, db: Database
) -> TextbookCampaignDetailOut:
    """Idempotent import/update of textbook catalog & roster from Changxianggu userscript."""
    class_id = class_svc.ensure_in_class(user)
    class_svc.ensure_committee(user, class_id)
    campaign = await svc.sync_from_cxg(db, class_id, user, body)
    return await svc.build_campaign_detail(db, campaign, user, class_id)


@router.get("/{campaign_id}", response_model=TextbookCampaignDetailOut)
async def get_campaign(
    campaign_id: str, user: CurrentUser, db: Database
) -> TextbookCampaignDetailOut:
    class_id = class_svc.ensure_in_class(user)
    campaign = await svc.get_campaign_or_404(db, campaign_id, class_id)
    return await svc.build_campaign_detail(db, campaign, user, class_id)


@router.patch("/{campaign_id}", response_model=TextbookCampaignDetailOut)
async def update_campaign(
    campaign_id: str, body: TextbookCampaignUpdateIn, user: CurrentUser, db: Database
) -> TextbookCampaignDetailOut:
    class_id = class_svc.ensure_in_class(user)
    class_svc.ensure_committee(user, class_id)
    campaign = await svc.get_campaign_or_404(db, campaign_id, class_id)
    campaign = await svc.update_campaign(db, campaign, body)
    return await svc.build_campaign_detail(db, campaign, user, class_id)


@router.delete("/{campaign_id}", status_code=204)
async def delete_campaign(campaign_id: str, user: CurrentUser, db: Database) -> None:
    class_id = class_svc.ensure_in_class(user)
    class_svc.ensure_committee(user, class_id)
    campaign = await svc.get_campaign_or_404(db, campaign_id, class_id)
    await svc.delete_campaign(db, campaign)


@router.post("/{campaign_id}/books", response_model=TextbookCampaignDetailOut, status_code=201)
async def add_book(
    campaign_id: str, body: TextbookBookCreateIn, user: CurrentUser, db: Database
) -> TextbookCampaignDetailOut:
    class_id = class_svc.ensure_in_class(user)
    class_svc.ensure_committee(user, class_id)
    campaign = await svc.get_campaign_or_404(db, campaign_id, class_id)
    await svc.add_book(db, campaign, body)
    return await svc.build_campaign_detail(db, campaign, user, class_id)


@router.patch("/{campaign_id}/books/{book_id}", response_model=TextbookCampaignDetailOut)
async def update_book(
    campaign_id: str,
    book_id: str,
    body: TextbookBookUpdateIn,
    user: CurrentUser,
    db: Database,
) -> TextbookCampaignDetailOut:
    class_id = class_svc.ensure_in_class(user)
    class_svc.ensure_committee(user, class_id)
    campaign = await svc.get_campaign_or_404(db, campaign_id, class_id)
    book = await svc.get_book_or_404(db, campaign.id, book_id)
    await svc.update_book(db, campaign, book, body)
    return await svc.build_campaign_detail(db, campaign, user, class_id)


@router.post("/{campaign_id}/books/batch-prices", response_model=TextbookCampaignDetailOut)
async def batch_update_prices(
    campaign_id: str, body: BatchBookPricesIn, user: CurrentUser, db: Database
) -> TextbookCampaignDetailOut:
    class_id = class_svc.ensure_in_class(user)
    class_svc.ensure_committee(user, class_id)
    campaign = await svc.get_campaign_or_404(db, campaign_id, class_id)
    await svc.batch_update_prices(db, campaign, body)
    return await svc.build_campaign_detail(db, campaign, user, class_id)


@router.delete("/{campaign_id}/books/{book_id}", response_model=TextbookCampaignDetailOut)
async def delete_book(
    campaign_id: str, book_id: str, user: CurrentUser, db: Database
) -> TextbookCampaignDetailOut:
    class_id = class_svc.ensure_in_class(user)
    class_svc.ensure_committee(user, class_id)
    campaign = await svc.get_campaign_or_404(db, campaign_id, class_id)
    book = await svc.get_book_or_404(db, campaign.id, book_id)
    await svc.delete_book(db, campaign, book)
    return await svc.build_campaign_detail(db, campaign, user, class_id)


@router.post(
    "/{campaign_id}/books/{book_id}/actual-cover",
    response_model=TextbookCampaignDetailOut,
)
async def upload_actual_cover(
    campaign_id: str,
    book_id: str,
    file: Annotated[UploadFile, File()],
    user: CurrentUser,
    db: Database,
) -> TextbookCampaignDetailOut:
    class_id = class_svc.ensure_in_class(user)
    class_svc.ensure_committee(user, class_id)
    campaign = await svc.get_campaign_or_404(db, campaign_id, class_id)
    book = await svc.get_book_or_404(db, campaign.id, book_id)
    try:
        await svc.save_book_actual_cover(db, class_id, book, file)
    finally:
        await file.close()
    return await svc.build_campaign_detail(db, campaign, user, class_id)


@router.post("/{campaign_id}/qr/{channel}", response_model=TextbookCampaignDetailOut)
async def upload_qr(
    campaign_id: str,
    channel: str,
    file: Annotated[UploadFile, File()],
    user: CurrentUser,
    db: Database,
) -> TextbookCampaignDetailOut:
    class_id = class_svc.ensure_in_class(user)
    class_svc.ensure_committee(user, class_id)
    campaign = await svc.get_campaign_or_404(db, campaign_id, class_id)
    try:
        await svc.save_campaign_qr(db, class_id, campaign, channel, file)
    finally:
        await file.close()
    return await svc.build_campaign_detail(db, campaign, user, class_id)


@router.put("/{campaign_id}/my-order", response_model=TextbookCampaignDetailOut)
async def put_my_order(
    campaign_id: str, body: StudentOrderUpsertIn, user: CurrentUser, db: Database
) -> TextbookCampaignDetailOut:
    class_id = class_svc.ensure_in_class(user)
    campaign = await svc.get_campaign_or_404(db, campaign_id, class_id)
    await svc.upsert_student_order(
        db, campaign, user.sid, user, body, is_committee_override=False
    )
    return await svc.build_campaign_detail(db, campaign, user, class_id)


@router.put("/{campaign_id}/orders/{sid}", response_model=TextbookCampaignDetailOut)
async def put_member_order(
    campaign_id: str,
    sid: str,
    body: StudentOrderUpsertIn,
    user: CurrentUser,
    db: Database,
) -> TextbookCampaignDetailOut:
    class_id = class_svc.ensure_in_class(user)
    class_svc.ensure_committee(user, class_id)
    campaign = await svc.get_campaign_or_404(db, campaign_id, class_id)
    await _ensure_member_in_class(db, sid, class_id)
    await svc.upsert_student_order(
        db, campaign, sid, user, body, is_committee_override=True
    )
    return await svc.build_campaign_detail(db, campaign, user, class_id)


@router.post("/{campaign_id}/my-payment", response_model=TextbookCampaignDetailOut)
async def submit_my_payment(
    campaign_id: str,
    user: CurrentUser,
    db: Database,
    payment_ref: Annotated[str, Form()] = "",
    payment_ref_camel: Annotated[str, Form(alias="paymentRef")] = "",
    file: Annotated[UploadFile | None, File()] = None,
) -> TextbookCampaignDetailOut:
    class_id = class_svc.ensure_in_class(user)
    campaign = await svc.get_campaign_or_404(db, campaign_id, class_id)
    effective_ref = payment_ref or payment_ref_camel
    try:
        await svc.submit_my_payment(db, class_id, campaign, user, effective_ref, file)
    finally:
        if file is not None:
            await file.close()
    return await svc.build_campaign_detail(db, campaign, user, class_id)


@router.patch("/{campaign_id}/orders/{sid}/payment", response_model=TextbookCampaignDetailOut)
async def verify_member_payment(
    campaign_id: str,
    sid: str,
    body: PaymentVerifyIn,
    user: CurrentUser,
    db: Database,
) -> TextbookCampaignDetailOut:
    class_id = class_svc.ensure_in_class(user)
    class_svc.ensure_committee(user, class_id)
    campaign = await svc.get_campaign_or_404(db, campaign_id, class_id)
    await _ensure_member_in_class(db, sid, class_id)
    await svc.verify_payment(db, campaign, sid, user, body)
    return await svc.build_campaign_detail(db, campaign, user, class_id)


@router.patch("/{campaign_id}/orders/{sid}/pickup", response_model=TextbookCampaignDetailOut)
async def update_member_pickup(
    campaign_id: str,
    sid: str,
    body: PickupUpdateIn,
    user: CurrentUser,
    db: Database,
) -> TextbookCampaignDetailOut:
    class_id = class_svc.ensure_in_class(user)
    class_svc.ensure_committee(user, class_id)
    campaign = await svc.get_campaign_or_404(db, campaign_id, class_id)
    await _ensure_member_in_class(db, sid, class_id)
    await svc.update_pickup(db, campaign, sid, user, body)
    return await svc.build_campaign_detail(db, campaign, user, class_id)


@router.get("/{campaign_id}/cxg-sync-payload", response_model=CxgSyncPayloadOut)
async def get_cxg_sync_payload(
    campaign_id: str, user: CurrentUser, db: Database
) -> CxgSyncPayloadOut:
    """Compact selection matrix for ScriptCat to diff & auto-check on Changxianggu."""
    class_id = class_svc.ensure_in_class(user)
    class_svc.ensure_committee(user, class_id)
    campaign = await svc.get_campaign_or_404(db, campaign_id, class_id)
    return await svc.build_cxg_sync_payload(db, campaign, class_id)


@router.get("/{campaign_id}/export")
async def export_csv(
    campaign_id: str,
    user: CurrentUser,
    db: Database,
    kind: str = Query(default="selection", pattern="^(selection|payment|pickup)$"),
) -> Response:
    class_id = class_svc.ensure_in_class(user)
    class_svc.ensure_committee(user, class_id)
    campaign = await svc.get_campaign_or_404(db, campaign_id, class_id)
    data, fname = await svc.build_export_csv(db, campaign, user, class_id, kind)
    disposition = f"attachment; filename=textbooks.csv; filename*=UTF-8''{quote(fname, safe='')}"
    return Response(
        content=data,
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": disposition,
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "private, no-store",
        },
    )
