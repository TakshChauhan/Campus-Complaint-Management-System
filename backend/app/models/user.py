from datetime import datetime
from typing import TYPE_CHECKING, List, Optional
from sqlalchemy import Boolean, CheckConstraint, Column, DateTime, ForeignKey, Integer, String, func
from sqlalchemy.orm import relationship

from app.db.base_class import Base

if TYPE_CHECKING:
    from app.models.department import Department
    from app.models.complaint import Complaint
    from app.models.oauth import UserExternalIdentity
    from app.models.verification_token import EmailVerificationToken


class User(Base):
    __tablename__ = "users"
    __table_args__ = (
        # 'hmc' = Hostel Management Committee account (migration 0018).
        CheckConstraint("role IN ('student', 'staff', 'admin', 'hmc')", name="ck_users_role"),
    )

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100), nullable=False)
    email = Column(String(255), unique=True, index=True, nullable=False)
    password_hash = Column(String(255), nullable=True)
    role = Column(String(20), nullable=False, default="student", index=True)
    is_active = Column(Boolean, default=True, nullable=False)
    email_verified = Column(Boolean, default=False, nullable=False)
    email_verified_at = Column(DateTime(timezone=True), nullable=True)
    email_verification_required = Column(Boolean, default=False, nullable=False)
    department_id = Column(Integer, ForeignKey("departments.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    # Relationships
    department = relationship("Department", back_populates="staff_members")
    # Complaint history is retained when a user record is removed: the database
    # foreign key is ON DELETE RESTRICT (migration 0004) and passive_deletes="all"
    # stops the ORM from cascading deletes or nulling created_by_id. Retire
    # accounts by setting is_active=False instead of deleting them.
    complaints = relationship(
        "Complaint", back_populates="creator", foreign_keys="Complaint.created_by_id", passive_deletes="all",
    )
    verification_tokens = relationship("EmailVerificationToken", back_populates="user", cascade="all, delete-orphan")
    password_reset_tokens = relationship("PasswordResetToken", back_populates="user", cascade="all, delete-orphan")
    complaint_comments = relationship("ComplaintComment", back_populates="author", passive_deletes="all")
    complaint_feedback = relationship("ComplaintFeedback", back_populates="student", passive_deletes="all")
    external_identities = relationship("UserExternalIdentity", back_populates="user", cascade="all, delete-orphan")
    residence = relationship(
        "StudentResidence", back_populates="student", uselist=False,
        foreign_keys="StudentResidence.student_id", passive_deletes="all",
    )
    reviewed_residences = relationship(
        "StudentResidence", back_populates="verified_by",
        foreign_keys="StudentResidence.verified_by_id", passive_deletes="all",
    )
    hostel_assignments = relationship("StaffHostelAssignment", back_populates="user", foreign_keys="StaffHostelAssignment.user_id", passive_deletes="all")
    created_hostel_assignments = relationship("StaffHostelAssignment", back_populates="assigned_by", foreign_keys="StaffHostelAssignment.assigned_by_id", passive_deletes="all")

    @property
    def has_password(self) -> bool:
        """Whether the account has a local password, without exposing its hash."""
        return self.password_hash is not None

    @property
    def google_linked(self) -> bool:
        """Returns True if user has an active Google external identity link."""
        if not self.external_identities:
            return False
        return any(identity.provider == "google" for identity in self.external_identities)
