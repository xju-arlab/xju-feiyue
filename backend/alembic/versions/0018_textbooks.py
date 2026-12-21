"""Add textbook ordering, payment reconciliation, and pickup verification tables."""

import sqlalchemy as sa
from alembic import op

revision = "0018_textbooks"
down_revision = "0017_cross_disciplinary_courses"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "textbook_campaigns",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("class_id", sa.Integer(), nullable=False),
        sa.Column("title", sa.String(length=160), nullable=False),
        sa.Column("semester", sa.String(length=48), nullable=False, server_default=""),
        sa.Column("stage", sa.String(length=24), nullable=False, server_default="collecting"),
        sa.Column("deadline_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("platform_deadline_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "discount_note",
            sa.String(length=255),
            nullable=False,
            server_default="除思政类及个别教材无折扣外，其余约 78 折；估定价仅供参考，最终以发书结算价为准。",
        ),
        sa.Column("notice", sa.Text(), nullable=False, server_default=""),
        sa.Column("wechat_qr_url", sa.String(length=255), nullable=True),
        sa.Column("alipay_qr_url", sa.String(length=255), nullable=True),
        sa.Column("payment_note", sa.String(length=255), nullable=False, server_default=""),
        sa.Column("cxg_account", sa.String(length=64), nullable=True),
        sa.Column("cxg_roster_sids", sa.JSON(), nullable=True),
        sa.Column("created_by_sid", sa.String(length=32), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["class_id"], ["classes.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["created_by_sid"], ["users.sid"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_textbook_campaigns_class_id"),
        "textbook_campaigns",
        ["class_id"],
        unique=False,
    )

    op.create_table(
        "textbook_books",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("campaign_id", sa.String(length=64), nullable=False),
        sa.Column("sort_order", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("cxg_col_key", sa.String(length=128), nullable=True),
        sa.Column("cxg_book_id", sa.String(length=32), nullable=True),
        sa.Column("cxg_course_id", sa.String(length=32), nullable=True),
        sa.Column("cxg_course_book_id", sa.String(length=32), nullable=True),
        sa.Column("course_name", sa.String(length=160), nullable=False),
        sa.Column("course_type", sa.String(length=32), nullable=False, server_default="必修"),
        sa.Column("teacher", sa.String(length=80), nullable=False, server_default=""),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("isbn", sa.String(length=40), nullable=False, server_default=""),
        sa.Column("publisher", sa.String(length=120), nullable=False, server_default=""),
        sa.Column("author", sa.String(length=120), nullable=False, server_default=""),
        sa.Column("edition", sa.String(length=64), nullable=False, server_default=""),
        sa.Column("official_cover_url", sa.String(length=512), nullable=True),
        sa.Column("sample_pdf_url", sa.String(length=512), nullable=True),
        sa.Column("actual_cover_url", sa.String(length=255), nullable=True),
        sa.Column("estimated_price", sa.Float(), nullable=False, server_default="0"),
        sa.Column("discount_rate", sa.Float(), nullable=False, server_default="0.78"),
        sa.Column("final_price", sa.Float(), nullable=True),
        sa.Column("mandatory", sa.Boolean(), nullable=False, server_default=sa.text("0")),
        sa.Column("edition_change_note", sa.String(length=255), nullable=False, server_default=""),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["campaign_id"], ["textbook_campaigns.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_textbook_books_campaign_id"),
        "textbook_books",
        ["campaign_id"],
        unique=False,
    )

    op.create_table(
        "textbook_orders",
        sa.Column("campaign_id", sa.String(length=64), nullable=False),
        sa.Column("sid", sa.String(length=32), nullable=False),
        sa.Column("mode", sa.String(length=24), nullable=False, server_default="none"),
        sa.Column("student_note", sa.String(length=255), nullable=False, server_default=""),
        sa.Column("submitted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("updated_by_sid", sa.String(length=32), nullable=True),
        sa.Column("payment_status", sa.String(length=24), nullable=False, server_default="unpaid"),
        sa.Column("payment_proof_url", sa.String(length=255), nullable=True),
        sa.Column("payment_ref", sa.String(length=120), nullable=False, server_default=""),
        sa.Column("paid_amount", sa.Float(), nullable=True),
        sa.Column("payment_submitted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("payment_verified_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("payment_verified_by_sid", sa.String(length=32), nullable=True),
        sa.Column("payment_note", sa.String(length=255), nullable=False, server_default=""),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["campaign_id"], ["textbook_campaigns.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["sid"], ["users.sid"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("campaign_id", "sid"),
    )

    op.create_table(
        "textbook_order_items",
        sa.Column("campaign_id", sa.String(length=64), nullable=False),
        sa.Column("sid", sa.String(length=32), nullable=False),
        sa.Column("book_id", sa.String(length=64), nullable=False),
        sa.Column("picked_up", sa.Boolean(), nullable=False, server_default=sa.text("0")),
        sa.Column("picked_up_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("picked_up_by_sid", sa.String(length=32), nullable=True),
        sa.ForeignKeyConstraint(["campaign_id"], ["textbook_campaigns.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["sid"], ["users.sid"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["book_id"], ["textbook_books.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("campaign_id", "sid", "book_id"),
    )


def downgrade() -> None:
    op.drop_table("textbook_order_items")
    op.drop_table("textbook_orders")
    op.drop_index(op.f("ix_textbook_books_campaign_id"), table_name="textbook_books")
    op.drop_table("textbook_books")
    op.drop_index(op.f("ix_textbook_campaigns_class_id"), table_name="textbook_campaigns")
    op.drop_table("textbook_campaigns")
