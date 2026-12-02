"""HMC complaint handling and escalation.

Adds the ``hmc`` role (Hostel Management Committee accounts) and, on
complaints, who handles the complaint (``handling_level``), the HMC group it
belongs to and the escalation details. HMC accounts are linked to groups with
the existing ``hmc_group_moderators`` table (migration 0011).

Existing complaints keep being handled by staff: the server default backfills
``handling_level = 'staff'``, so nothing disappears from a staff queue.

Revision ID: 0018_hmc_complaint_handling
Revises: 0017_password_reset_tokens
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "0018_hmc_complaint_handling"
down_revision: Union[str, None] = "0017_password_reset_tokens"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("users") as batch_op:
        batch_op.drop_constraint("ck_users_role", type_="check")
        batch_op.create_check_constraint("ck_users_role", "role IN ('student', 'staff', 'admin', 'hmc')")

    with op.batch_alter_table("complaints") as batch_op:
        batch_op.add_column(
            sa.Column("handling_level", sa.String(length=8), server_default=sa.text("'staff'"), nullable=False)
        )
        batch_op.add_column(sa.Column("hmc_group_id", sa.Integer(), nullable=True))
        batch_op.add_column(sa.Column("escalated_at", sa.DateTime(timezone=True), nullable=True))
        batch_op.add_column(sa.Column("escalated_by_id", sa.Integer(), nullable=True))
        batch_op.add_column(sa.Column("escalation_reason", sa.Text(), nullable=True))
        batch_op.create_check_constraint("ck_complaints_handling_level", "handling_level IN ('hmc', 'staff')")
        batch_op.create_foreign_key(
            "fk_complaints_hmc_group_id_hmc_groups", "hmc_groups", ["hmc_group_id"], ["id"], ondelete="SET NULL"
        )
        batch_op.create_foreign_key(
            "fk_complaints_escalated_by_id_users", "users", ["escalated_by_id"], ["id"], ondelete="RESTRICT"
        )
        batch_op.create_index("ix_complaints_hmc_group_level", ["hmc_group_id", "handling_level"], unique=False)


def downgrade() -> None:
    bind = op.get_bind()
    remaining = bind.execute(sa.text("SELECT count(*) FROM users WHERE role = 'hmc'")).scalar()
    if remaining:
        raise RuntimeError(
            f"Refusing to downgrade: {remaining} user(s) still have role 'hmc'. "
            "Deactivate or change those accounts first."
        )
    with op.batch_alter_table("complaints") as batch_op:
        batch_op.drop_index("ix_complaints_hmc_group_level")
        batch_op.drop_constraint("fk_complaints_escalated_by_id_users", type_="foreignkey")
        batch_op.drop_constraint("fk_complaints_hmc_group_id_hmc_groups", type_="foreignkey")
        batch_op.drop_constraint("ck_complaints_handling_level", type_="check")
        batch_op.drop_column("escalation_reason")
        batch_op.drop_column("escalated_by_id")
        batch_op.drop_column("escalated_at")
        batch_op.drop_column("hmc_group_id")
        batch_op.drop_column("handling_level")

    with op.batch_alter_table("users") as batch_op:
        batch_op.drop_constraint("ck_users_role", type_="check")
        batch_op.create_check_constraint("ck_users_role", "role IN ('student', 'staff', 'admin')")
