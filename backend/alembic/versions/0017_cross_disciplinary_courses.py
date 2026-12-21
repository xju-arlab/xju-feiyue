"""Add cross_disciplinary_courses table for semester cross-major course catalogs."""

import sqlalchemy as sa

from alembic import op

revision = "0017_cross_disciplinary_courses"
down_revision = "0016_homework_batches"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "cross_disciplinary_courses",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("semester", sa.String(length=32), nullable=False),
        sa.Column("source", sa.String(length=48), nullable=False),
        sa.Column("seq", sa.Integer(), nullable=True),
        sa.Column("dept", sa.String(length=128), nullable=False, server_default=""),
        sa.Column("code", sa.String(length=32), nullable=False),
        sa.Column("name", sa.String(length=256), nullable=False),
        sa.Column("credit", sa.Float(), nullable=True),
        sa.Column("category", sa.String(length=128), nullable=False, server_default=""),
        sa.Column("class_no", sa.String(length=32), nullable=False, server_default=""),
        sa.Column("class_name", sa.String(length=128), nullable=False, server_default=""),
        sa.Column("capacity", sa.Integer(), nullable=True),
        sa.Column("enrolled", sa.String(length=32), nullable=False, server_default=""),
        sa.Column("available", sa.Integer(), nullable=True),
        sa.Column("weeks", sa.String(length=64), nullable=False, server_default=""),
        sa.Column("teachers", sa.String(length=256), nullable=False, server_default=""),
        sa.Column("schedule", sa.String(length=256), nullable=False, server_default=""),
        sa.Column("location", sa.String(length=256), nullable=False, server_default=""),
        sa.Column("campus", sa.String(length=64), nullable=False, server_default=""),
        sa.Column(
            "is_cs_college",
            sa.Boolean(),
            nullable=False,
            server_default=sa.text("0"),
        ),
        sa.Column("note", sa.String(length=512), nullable=False, server_default=""),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_cross_disciplinary_courses_semester"),
        "cross_disciplinary_courses",
        ["semester"],
        unique=False,
    )
    op.create_index(
        op.f("ix_cross_disciplinary_courses_code"),
        "cross_disciplinary_courses",
        ["code"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index(
        op.f("ix_cross_disciplinary_courses_code"),
        table_name="cross_disciplinary_courses",
    )
    op.drop_index(
        op.f("ix_cross_disciplinary_courses_semester"),
        table_name="cross_disciplinary_courses",
    )
    op.drop_table("cross_disciplinary_courses")
