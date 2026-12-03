from sqlalchemy import CheckConstraint, Column, DateTime, ForeignKey, Integer, String, func

from app.db.base_class import Base


class StaffSignupCode(Base):
    """The current sign-up code for one kind of account ('staff' or 'hmc').

    One row per kind. Only a SHA-256 hash of the code is stored; the admin sees
    the code once, when it is generated. Deleting the row turns that sign-up off.
    """

    __tablename__ = "staff_signup_codes"
    __table_args__ = (
        CheckConstraint("account_type IN ('staff', 'hmc')", name="ck_staff_signup_codes_account_type"),
    )

    account_type = Column(String(8), primary_key=True)
    code_hash = Column(String(64), nullable=False)
    created_by_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="SET NULL", name="fk_staff_signup_codes_created_by_id_users"),
        nullable=True,
    )
    created_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now())
