"""Owner-only feedback for resolved complaints; contract: API_CONTRACT §7.17."""
from fastapi import APIRouter, Depends, HTTPException, Path, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.dependencies.auth import require_student
from app.models.complaint import Complaint
from app.models.complaint_feedback import ComplaintFeedback
from app.models.user import User
from app.schemas.feedback import FeedbackCreate, FeedbackResponse

router = APIRouter(prefix="/complaints", tags=["Complaint Feedback"])


def load_owned_complaint(db: Session, student_id: int, complaint_id: int) -> Complaint:
    """Return 404 for both missing complaints and complaints owned by someone else."""
    complaint = (
        db.query(Complaint)
        .filter(Complaint.id == complaint_id, Complaint.created_by_id == student_id)
        .first()
    )
    if complaint is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Complaint not found.")
    return complaint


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
    complaint = load_owned_complaint(db, student.id, complaint_id)
    row = db.query(ComplaintFeedback).filter(ComplaintFeedback.complaint_id == complaint.id).first()
    return FeedbackResponse.model_validate(row) if row else None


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
    complaint = load_owned_complaint(db, student.id, complaint_id)
    if db.query(ComplaintFeedback.id).filter(ComplaintFeedback.complaint_id == complaint.id).first():
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Feedback was already given for this complaint.")
    if complaint.status != "resolved":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail="Feedback can only be given once the complaint is resolved."
        )
    row = ComplaintFeedback(
        complaint_id=complaint.id, student_id=student.id, rating=payload.rating, comment=payload.comment
    )
    db.add(row)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Feedback was already given for this complaint.")
    db.refresh(row)
    return FeedbackResponse.model_validate(row)
