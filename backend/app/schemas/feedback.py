"""Student feedback on a resolved complaint (User Story 16, migration 0016)."""
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, StrictInt, field_validator


class FeedbackCreate(BaseModel):
    # StrictInt rejects strings, floats and booleans instead of coercing them.
    rating: StrictInt = Field(..., ge=1, le=5, description="1 (poor) to 5 (excellent)")
    # Normalize before max_length validation, so the saved text is what is measured.
    comment: str | None = Field(None, max_length=500)

    model_config = ConfigDict(extra="forbid")

    @field_validator("comment", mode="before")
    @classmethod
    def normalize_comment(cls, value: str | None) -> str | None:
        if value is None:
            return None
        if isinstance(value, str):
            cleaned = value.strip()
            return cleaned or None
        return value


class FeedbackResponse(BaseModel):
    id: int
    complaint_id: int
    student_id: int
    rating: int
    comment: str | None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)
