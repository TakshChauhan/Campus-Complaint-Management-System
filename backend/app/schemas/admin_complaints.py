"""Admin complaint list and detail (read-only)."""
from datetime import datetime
from typing import Literal

from pydantic import BaseModel

from app.schemas.staff import ComplaintStatusFilter

AdminVisibilityFilter = Literal["private", "public"]

__all__ = ["AdminComplaintListItem", "AdminComplaintDetail", "AdminVisibilityFilter", "ComplaintStatusFilter"]


class AdminComplaintListItem(BaseModel):
    """One row of the admin complaint table. Admins may see who filed a complaint."""

    id: int
    title: str
    description_preview: str
    department_id: int
    department_name: str
    status: str
    is_public: bool
    student_name: str
    student_email: str
    hostel: str | None
    wing: str | None
    floor: str | None
    reopen_count: int
    created_at: datetime
    updated_at: datetime
    resolved_at: datetime | None
    handling_level: str = "staff"
    escalated_at: datetime | None = None


class AdminComplaintDetail(AdminComplaintListItem):
    description: str
    visibility_scope: str
    publication_status: str
    hmc_group_label: str | None = None
    escalation_reason: str | None = None
