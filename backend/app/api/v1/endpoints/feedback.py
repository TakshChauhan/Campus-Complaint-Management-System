"""Owner-only feedback endpoints for resolved complaints (API contract §7.17)."""
from fastapi import APIRouter, Depends, Path, status
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.dependencies.auth import require_student
from app.models.user import User
from app.schemas.feedback import FeedbackCreate, FeedbackResponse
from app.services.feedback_service import get_complaint_feedback, submit_complaint_feedback

router = APIRouter(prefix="/complaints", tags=["Complaint Feedback"])


@router.get(
    "/{complaint_id}/feedback",
    response_model=FeedbackResponse | None,
    summary="Read the owner's feedback (null if none yet)",
    responses={404: {"description": "Complaint not found (or not yours)"}},
)
def read_feedback(
    complaint_id: int = Path(..., gt=0, le=2_147_483_647),
    db: Session = Depends(get_db),
    student: User = Depends(require_student),
) -> FeedbackResponse | None:
    return get_complaint_feedback(db, student.id, complaint_id)


@router.post(
    "/{complaint_id}/feedback",
    response_model=FeedbackResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Rate a resolved complaint once for its lifetime",
    responses={
        404: {"description": "Complaint not found (or not yours)"},
        409: {"description": "Complaint is not resolved, or feedback already exists"},
        422: {"description": "Invalid rating or comment"},
    },
)
def create_feedback(
    payload: FeedbackCreate,
    complaint_id: int = Path(..., gt=0, le=2_147_483_647),
    db: Session = Depends(get_db),
    student: User = Depends(require_student),
) -> FeedbackResponse:
    return submit_complaint_feedback(db, student, complaint_id, payload)
