"""Staff and HMC self sign-up codes.

One row per kind of account ('staff', 'hmc') holding a SHA-256 hash of the
current sign-up code that the admin hands out. No existing table changes.

Revision ID: 0019_staff_signup_codes
Revises: 0018_hmc_complaint_handling
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "0019_staff_signup_codes"
down_revision: Union[str, None] = "0018_hmc_complaint_handling"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "staff_signup_codes",
        sa.Column("account_type", sa.String(length=8), primary_key=True),
        sa.Column("code_hash", sa.String(length=64), nullable=False),
        sa.Column("created_by_id", sa.Integer(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.CheckConstraint("account_type IN ('staff', 'hmc')", name="ck_staff_signup_codes_account_type"),
        sa.ForeignKeyConstraint(
            ["created_by_id"], ["users.id"], ondelete="SET NULL", name="fk_staff_signup_codes_created_by_id_users"
        ),
    )


def downgrade() -> None:
    op.drop_table("staff_signup_codes")
