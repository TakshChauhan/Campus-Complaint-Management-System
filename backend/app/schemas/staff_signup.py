"""Schemas for staff / HMC self sign-up with an admin-issued code."""
from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.schemas.auth import RegisterRequest

SignupAccountType = Literal["staff", "hmc"]


class StaffRegisterRequest(RegisterRequest):
    """Name, email (campus domains only) and password are validated exactly as for students."""

    account_type: SignupAccountType = Field(..., description="'staff' (a department) or 'hmc' (an HMC member)")
    signup_code: str = Field(..., min_length=4, max_length=40, description="Sign-up code given by the admin")
    department_id: Optional[int] = Field(None, gt=0, description="Required when account_type is 'staff'")
    hmc_group_id: Optional[int] = Field(None, gt=0, description="Required when account_type is 'hmc' (hostel + wing pair + floor)")

    model_config = ConfigDict(extra="forbid")

    @model_validator(mode="after")
    def _target_matches_type(self):
        if self.account_type == "staff":
            if self.department_id is None:
                raise ValueError("Choose your department.")
            if self.hmc_group_id is not None:
                raise ValueError("A department staff account has no HMC wing pair.")
        else:
            if self.hmc_group_id is None:
                raise ValueError("Choose your hostel, wing pair and floor.")
            if self.department_id is not None:
                raise ValueError("An HMC member account has no department.")
        return self


class SignupDepartmentOption(BaseModel):
    id: int
    name: str


class SignupFloorOption(BaseModel):
    hmc_group_id: int
    floor_name: str


class SignupWingPairOption(BaseModel):
    label: str = Field(..., examples=["A-B"])
    floors: list[SignupFloorOption]


class SignupHostelOption(BaseModel):
    hostel_id: int
    hostel_name: str
    wing_pairs: list[SignupWingPairOption]


class StaffSignupOptions(BaseModel):
    staff_signup_open: bool
    hmc_signup_open: bool
    departments: list[SignupDepartmentOption]
    hostels: list[SignupHostelOption]


class SignupCodeStatus(BaseModel):
    account_type: SignupAccountType
    active: bool
    created_at: Optional[datetime] = None
    created_by_name: Optional[str] = None


class SignupCodeIssued(BaseModel):
    account_type: SignupAccountType
    code: str = Field(..., description="Shown only once. Give it to the people who should sign up.")
    created_at: datetime
