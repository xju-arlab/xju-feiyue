"""Pydantic schemas for /classes/me/textbooks/* (教材征订、收款对账、发书核对)."""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import Field, field_validator

from app.schemas._base import CamelModel, UtcDateTime

CampaignStage = Literal["collecting", "locked", "paying", "distributing", "archived"]
OrderMode = Literal["all", "partial", "none"]
PaymentStatus = Literal["unpaid", "submitted", "verified", "issue", "exempt"]


class TextbookCampaignSummaryOut(CamelModel):
    id: str
    title: str
    semester: str = ""
    stage: CampaignStage = "collecting"
    deadline_at: UtcDateTime | None = None
    platform_deadline_at: UtcDateTime | None = None
    book_count: int = 0
    member_count: int = 0
    responded_count: int = 0
    my_mode: OrderMode | None = None
    my_book_count: int = 0
    my_payment_status: PaymentStatus = "unpaid"
    created_at: UtcDateTime
    updated_at: UtcDateTime


class TextbookCampaignListOut(CamelModel):
    items: list[TextbookCampaignSummaryOut] = Field(default_factory=list)
    can_manage: bool = False


def _strip_if_str(value: object) -> object:
    return value.strip() if isinstance(value, str) else value


class TextbookCampaignCreateIn(CamelModel):
    title: str = Field(min_length=1, max_length=160)
    semester: str = Field(default="", max_length=48)
    deadline_at: datetime | None = None
    platform_deadline_at: datetime | None = None
    discount_note: str | None = Field(default=None, max_length=255)
    notice: str = Field(default="", max_length=4000)

    @field_validator("title", mode="before")
    @classmethod
    def _strip_title(cls, value: object) -> object:
        return _strip_if_str(value)


class TextbookCampaignUpdateIn(CamelModel):
    title: str | None = Field(default=None, min_length=1, max_length=160)
    semester: str | None = Field(default=None, max_length=48)
    stage: CampaignStage | None = None
    deadline_at: datetime | None = None
    platform_deadline_at: datetime | None = None
    discount_note: str | None = Field(default=None, max_length=255)
    notice: str | None = Field(default=None, max_length=4000)
    payment_note: str | None = Field(default=None, max_length=255)

    @field_validator("title", mode="before")
    @classmethod
    def _strip_title(cls, value: object) -> object:
        return _strip_if_str(value)


class TextbookBookCreateIn(CamelModel):
    course_name: str = Field(min_length=1, max_length=160)
    course_type: str = Field(default="必修", max_length=32)
    teacher: str = Field(default="", max_length=80)
    title: str = Field(min_length=1, max_length=200)
    isbn: str = Field(default="", max_length=40)
    publisher: str = Field(default="", max_length=120)
    author: str = Field(default="", max_length=120)
    edition: str = Field(default="", max_length=64)
    official_cover_url: str | None = Field(default=None, max_length=512)
    sample_pdf_url: str | None = Field(default=None, max_length=512)
    estimated_price: float = Field(default=0.0, ge=0.0)
    discount_rate: float | None = Field(default=None, gt=0.0, le=1.0)
    final_price: float | None = Field(default=None, ge=0.0)
    mandatory: bool = False
    edition_change_note: str = Field(default="", max_length=255)
    sort_order: int | None = None

    @field_validator("course_name", "title", mode="before")
    @classmethod
    def _strip_required(cls, value: object) -> object:
        return _strip_if_str(value)


class TextbookBookUpdateIn(CamelModel):
    course_name: str | None = Field(default=None, min_length=1, max_length=160)
    course_type: str | None = Field(default=None, max_length=32)
    teacher: str | None = Field(default=None, max_length=80)
    title: str | None = Field(default=None, min_length=1, max_length=200)
    isbn: str | None = Field(default=None, max_length=40)
    publisher: str | None = Field(default=None, max_length=120)
    author: str | None = Field(default=None, max_length=120)
    edition: str | None = Field(default=None, max_length=64)
    estimated_price: float | None = Field(default=None, ge=0.0)
    discount_rate: float | None = Field(default=None, gt=0.0, le=1.0)
    final_price: float | None = Field(default=None, ge=0.0)
    clear_final_price: bool = False
    mandatory: bool | None = None
    edition_change_note: str | None = Field(default=None, max_length=255)
    sort_order: int | None = None

    @field_validator("course_name", "title", mode="before")
    @classmethod
    def _strip_required(cls, value: object) -> object:
        return _strip_if_str(value)


class BookPriceItemIn(CamelModel):
    book_id: str
    final_price: float | None = Field(default=None, ge=0.0)
    discount_rate: float | None = Field(default=None, gt=0.0, le=1.0)
    edition_change_note: str | None = Field(default=None, max_length=255)


class BatchBookPricesIn(CamelModel):
    items: list[BookPriceItemIn] = Field(min_length=1)


class CxgBookIn(CamelModel):
    cxg_col_key: str = Field(min_length=1, max_length=128)
    cxg_book_id: str | None = Field(default=None, max_length=32)
    cxg_course_id: str | None = Field(default=None, max_length=32)
    cxg_course_book_id: str | None = Field(default=None, max_length=32)
    course_name: str = Field(min_length=1, max_length=160)
    course_type: str = Field(default="必修", max_length=32)
    teacher: str = Field(default="", max_length=80)
    title: str = Field(min_length=1, max_length=200)
    isbn: str = Field(default="", max_length=40)
    publisher: str = Field(default="", max_length=120)
    author: str = Field(default="", max_length=120)
    edition: str = Field(default="", max_length=64)
    official_cover_url: str | None = Field(default=None, max_length=512)
    sample_pdf_url: str | None = Field(default=None, max_length=512)
    estimated_price: float = Field(default=0.0, ge=0.0)
    discount_rate: float | None = Field(default=None, gt=0.0, le=1.0)
    mandatory: bool = False

    @field_validator("cxg_col_key", "course_name", "title", mode="before")
    @classmethod
    def _strip_required(cls, value: object) -> object:
        return _strip_if_str(value)


class CxgSyncIn(CamelModel):
    campaign_id: str | None = None
    title: str | None = Field(default=None, max_length=160)
    semester: str = Field(default="", max_length=48)
    cxg_account: str | None = Field(default=None, max_length=64)
    discount_note: str | None = Field(default=None, max_length=255)
    platform_deadline_at: datetime | None = None
    deadline_at: datetime | None = None
    cxg_roster_sids: list[str] | None = None
    books: list[CxgBookIn] = Field(min_length=1)


class TextbookBookOut(CamelModel):
    id: str
    sort_order: int
    cxg_col_key: str | None = None
    cxg_book_id: str | None = None
    cxg_course_id: str | None = None
    cxg_course_book_id: str | None = None
    course_name: str
    course_type: str
    teacher: str
    title: str
    isbn: str
    publisher: str
    author: str
    edition: str
    official_cover_url: str | None = None
    sample_pdf_url: str | None = None
    actual_cover_url: str | None = None
    estimated_price: float
    discount_rate: float
    estimated_discounted_price: float | None = None
    final_price: float | None = None
    mandatory: bool
    edition_change_note: str
    selected_count: int = 0
    picked_up_count: int = 0


class StudentOrderUpsertIn(CamelModel):
    mode: OrderMode
    book_ids: list[str] = Field(default_factory=list)
    student_note: str = Field(default="", max_length=255)


class PaymentVerifyIn(CamelModel):
    payment_status: PaymentStatus
    paid_amount: float | None = Field(default=None, ge=0.0)
    payment_note: str | None = Field(default=None, max_length=255)


class PickupUpdateIn(CamelModel):
    book_id: str | None = None
    picked_up: bool = True
    pickup_all: bool = False


class MemberOrderOut(CamelModel):
    sid: str
    name: str
    nickname: str
    responded: bool = False
    mode: OrderMode | None = None
    book_ids: list[str] = Field(default_factory=list)
    picked_up_book_ids: list[str] = Field(default_factory=list)
    student_note: str = ""
    submitted_at: UtcDateTime | None = None
    updated_by_sid: str | None = None
    estimated_total: float = 0.0
    estimated_has_unpriced: bool = False
    payable_amount: float | None = None
    payment_status: PaymentStatus = "unpaid"
    payment_proof_url: str | None = None
    payment_ref: str = ""
    paid_amount: float | None = None
    payment_submitted_at: UtcDateTime | None = None
    payment_verified_at: UtcDateTime | None = None
    payment_note: str = ""
    in_cxg_roster: bool | None = None


class SelectionStatsOut(CamelModel):
    total_members: int = 0
    responded_count: int = 0
    unresponded_count: int = 0
    all_count: int = 0
    partial_count: int = 0
    none_count: int = 0


class PaymentStatsOut(CamelModel):
    all_final_prices_set: bool = False
    estimated_class_total: float = 0.0
    total_receivable: float = 0.0
    total_received: float = 0.0
    total_pending_review: float = 0.0
    total_unpaid: float = 0.0
    payers_total: int = 0
    payers_verified: int = 0
    payers_submitted: int = 0
    payers_unpaid: int = 0
    payers_issue: int = 0


class PickupStatsOut(CamelModel):
    total_copies: int = 0
    picked_up_copies: int = 0
    students_with_books: int = 0
    students_fully_picked_up: int = 0


class TextbookCampaignDetailOut(CamelModel):
    id: str
    title: str
    semester: str
    stage: CampaignStage
    deadline_at: UtcDateTime | None = None
    platform_deadline_at: UtcDateTime | None = None
    discount_note: str
    notice: str
    wechat_qr_url: str | None = None
    alipay_qr_url: str | None = None
    payment_note: str
    cxg_account: str | None = None
    cxg_roster_count: int = 0
    can_manage: bool = False
    is_locked_for_student: bool = False
    created_at: UtcDateTime
    updated_at: UtcDateTime
    books: list[TextbookBookOut] = Field(default_factory=list)
    my_order: MemberOrderOut
    selection_stats: SelectionStatsOut
    payment_stats: PaymentStatsOut
    pickup_stats: PickupStatsOut
    members: list[MemberOrderOut] | None = None


class CxgSyncBookPayloadOut(CamelModel):
    id: str
    cxg_col_key: str | None = None
    cxg_book_id: str | None = None
    cxg_course_book_id: str | None = None
    isbn: str = ""
    course_name: str
    title: str
    mandatory: bool


class CxgSyncStudentPayloadOut(CamelModel):
    sid: str
    name: str
    responded: bool
    mode: OrderMode | None = None
    book_ids: list[str] = Field(default_factory=list)
    cxg_col_keys: list[str] = Field(default_factory=list)


class CxgSyncPayloadOut(CamelModel):
    campaign_id: str
    title: str
    stage: CampaignStage
    books: list[CxgSyncBookPayloadOut] = Field(default_factory=list)
    students: list[CxgSyncStudentPayloadOut] = Field(default_factory=list)
    unresponded_sids: list[str] = Field(default_factory=list)
