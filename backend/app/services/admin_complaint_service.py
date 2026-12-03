"""Read-only complaint search for administrators (all departments)."""
from datetime import date

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.models.complaint import Complaint
from app.models.hostel_floor import HostelFloor
from app.models.hostel_wing import HostelWing
from app.schemas.admin_complaints import AdminComplaintDetail, AdminComplaintListItem
from app.services.hmc_service import group_label
from app.services.complaint_search import ListSort, apply_date_range, apply_sort, apply_text_search


def _row(c: Complaint) -> dict:
    return dict(
        id=c.id,
        title=c.title,
        description_preview=(c.description or "")[:160],
        department_id=c.department_id,
        department_name=c.department.name if c.department else "Unknown",
        status=c.status,
        is_public=bool(c.is_public),
        student_name=c.creator.name if c.creator else "Unknown",
        student_email=c.creator.email if c.creator else "",
        hostel=c.hostel,
        wing=c.wing,
        floor=c.floor,
        reopen_count=c.reopen_count or 0,
        created_at=c.created_at,
        updated_at=c.updated_at,
        resolved_at=c.resolved_at,
        handling_level=c.handling_level,
        escalated_at=c.escalated_at,
    )


def list_admin_complaints(
    db: Session,
    *,
    q: str | None,
    status_filter: str | None,
    department_id: int | None,
    hostel_id: int | None,
    visibility: str | None,
    date_from: date | None,
    date_to: date | None,
    sort: ListSort,
    limit: int,
    offset: int,
) -> tuple[list[AdminComplaintListItem], int]:
    query = db.query(Complaint)
    if status_filter is not None:
        query = query.filter(Complaint.status == status_filter)
    if department_id is not None:
        query = query.filter(Complaint.department_id == department_id)
    if hostel_id is not None:
        floors = (
            select(HostelFloor.id)
            .join(HostelWing, HostelFloor.wing_id == HostelWing.id)
            .where(HostelWing.hostel_id == hostel_id)
        )
        query = query.filter(Complaint.floor_id.in_(floors))
    if visibility == "public":
        query = query.filter(Complaint.is_public.is_(True))
    elif visibility == "private":
        query = query.filter(Complaint.is_public.is_(False))
    query = apply_text_search(query, q, include_student=True)
    query = apply_date_range(query, date_from, date_to)

    total = query.order_by(None).count()
    rows = (
        apply_sort(query.options(joinedload(Complaint.department), joinedload(Complaint.creator)), sort)
        .offset(offset)
        .limit(limit)
        .all()
    )
    return [AdminComplaintListItem(**_row(c)) for c in rows], total


def get_admin_complaint(db: Session, complaint_id: int) -> AdminComplaintDetail:
    c = (
        db.query(Complaint)
        .options(joinedload(Complaint.department), joinedload(Complaint.creator))
        .filter(Complaint.id == complaint_id)
        .first()
    )
    if c is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Complaint not found.")
    return AdminComplaintDetail(
        **_row(c),
        description=c.description,
        visibility_scope=c.visibility_scope,
        publication_status=c.publication_status,
        hmc_group_label=group_label(db, c.hmc_group_id),
        escalation_reason=c.escalation_reason,
    )
