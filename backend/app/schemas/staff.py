"""Request and response schemas for staff complaint handling."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


ComplaintStatusFilter = Literal["submitted", "in_progress", "resolved", "reopened", "rejected"]
StaffUpdateStatus = Literal["in_progress", "resolved", "rejected"]


class StaffComplaintQueueItem(BaseModel):
    """Privacy-conscious summary of a complaint in a staff member's queue."""

    id: int
    title: str
    description_preview: str
    department_id: int
    department_name: str
    status: str
    created_at: datetime
    updated_at: datetime
    resolved_at: datetime | None
    floor_id: int | None
    hostel: str | None
    wing: str | None
    floor: str | None
    escalated_at: datetime | None = None


class StaffComplaintDetail(BaseModel):
    """Department-scoped details needed to process a complaint."""

    id: int
    title: str
    description: str
    department_id: int
    department_name: str
    status: str
    is_public: bool
    hostel: str | None
    wing: str | None
    floor: str | None
    reopen_count: int
    created_at: datetime
    updated_at: datetime
    resolved_at: datetime | None
    # HMC escalation flow: set when an HMC member escalated it to Hostel staff.
    handling_level: str = "staff"
    hmc_group_label: str | None = None
    escalated_at: datetime | None = None
    escalation_reason: str | None = None


class StaffComplaintStatusUpdate(BaseModel):
    """A staff-authored status change; reopening is intentionally excluded."""

    status: StaffUpdateStatus = Field(
        ...,
        description="Staff may move a complaint to in_progress, resolved, or rejected; reopening is not allowed here.",
    )
    remark: str = Field(..., max_length=2000, description="Required explanation for the status change")

    model_config = ConfigDict(extra="forbid")

    @field_validator("remark")
    @classmethod
    def validate_remark(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) > 2000:
            raise ValueError("Remark cannot exceed 2000 characters")
        return cleaned

    @model_validator(mode="after")
    def require_non_blank_remark(self) -> "StaffComplaintStatusUpdate":
        if not self.remark:
            if self.status == "rejected":
                raise ValueError("A reason is required to reject a complaint.")
            raise ValueError("Remark must contain at least one non-whitespace character")
        return self
