"""Business rules for owner-only complaint feedback."""
from fastapi import HTTPException, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.complaint import Complaint
from app.models.complaint_feedback import ComplaintFeedback
from app.models.user import User
from app.schemas.feedback import FeedbackCreate, FeedbackResponse
from app.services.complaint_service import get_my_complaint


def get_complaint_feedback(db: Session, student_id: int, complaint_id: int) -> FeedbackResponse | None:
    """Return feedback for an owned complaint, or None when it has none."""
    get_my_complaint(db, student_id, complaint_id)
    row = db.query(ComplaintFeedback).filter(ComplaintFeedback.complaint_id == complaint_id).first()
    return FeedbackResponse.model_validate(row) if row else None


def submit_complaint_feedback(db: Session, student: User, complaint_id: int, payload: FeedbackCreate) -> FeedbackResponse:
    """Create one lifetime feedback record for an owned, resolved complaint."""
    get_my_complaint(db, student.id, complaint_id)
    complaint = db.query(Complaint).filter(Complaint.id == complaint_id).first()
    if complaint is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Complaint not found.")

    if db.query(ComplaintFeedback.id).filter(ComplaintFeedback.complaint_id == complaint_id).first():
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Feedback was already given for this complaint.")
    if complaint.status != "resolved":
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Feedback can only be given once the complaint is resolved.")

    row = ComplaintFeedback(complaint_id=complaint_id, student_id=student.id, rating=payload.rating, comment=payload.comment)
    db.add(row)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Feedback was already given for this complaint.")
    db.refresh(row)
    return FeedbackResponse.model_validate(row)
