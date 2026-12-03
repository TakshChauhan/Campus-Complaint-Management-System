"""Schemas for HMC complaint handling and HMC member management."""
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

HandlingLevel = Literal["hmc", "staff"]


class HmcGroupSummary(BaseModel):
    id: int
    name: str
    hostel_id: int
    hostel_name: str
    wings: list[str]  # wing letters of the pair, e.g. ["A", "B"]
    floor_name: str
    is_active: bool


class HmcMeResponse(BaseModel):
    """The HMC groups the caller handles (empty if none are linked yet)."""
    groups: list[HmcGroupSummary]


class HmcComplaintItem(BaseModel):
    id: int
    title: str
    description_preview: str
    status: str
    is_public: bool
    handling_level: HandlingLevel
    hmc_group_id: int | None
    hmc_group_label: str | None
    hostel: str | None
    wing: str | None
    floor: str | None
    created_at: datetime
    updated_at: datetime
    resolved_at: datetime | None
    escalated_at: datetime | None


class HmcComplaintDetail(HmcComplaintItem):
    description: str
    department_name: str
    reopen_count: int
    escalation_reason: str | None
    can_act: bool = Field(description="False once escalated: HMC sees it read-only.")


class HmcEscalateRequest(BaseModel):
    reason: str = Field(..., min_length=5, max_length=500)
    model_config = ConfigDict(extra="forbid")

    @field_validator("reason")
    @classmethod
    def _clean(cls, value: str) -> str:
        cleaned = " ".join(value.split())
        if len(cleaned) < 5:
            raise ValueError("Give a reason of at least 5 characters.")
        return cleaned


class HmcAccount(BaseModel):
    id: int
    name: str
    email: str
    is_active: bool


class HmcGroupMembers(BaseModel):
    group: HmcGroupSummary
    members: list[HmcAccount]


class HmcMemberLinkRequest(BaseModel):
    user_id: int = Field(..., gt=0)
    model_config = ConfigDict(extra="forbid")
