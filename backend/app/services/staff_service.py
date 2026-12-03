"""Department-scoped staff complaint query operations.

Status-transition and status-history writes belong in the shared lifecycle
service. This module intentionally contains only read/query behavior for the
staff queue and complaint detail endpoints.
"""

from datetime import date

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.models.complaint import Complaint
from app.models.hostel_floor import HostelFloor
from app.models.hostel_wing import HostelWing
from app.models.user import User
from app.schemas.staff import StaffComplaintDetail, StaffComplaintQueueItem
from app.services.complaint_search import ListSort, apply_date_range, apply_sort, apply_text_search
from app.services.hmc_service import group_label
from app.services.hostel_scope_service import apply_scope, get_staff_scope


def require_assigned_department(staff: User) -> int:
    """Return the authenticated staff member's assigned department or deny access."""
    if staff.department_id is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Staff account is not assigned to a department.",
        )
    return staff.department_id


def _queue_item(complaint: Complaint) -> StaffComplaintQueueItem:
    return StaffComplaintQueueItem(
        id=complaint.id,
        title=complaint.title,
        description_preview=(complaint.description or "")[:160],
        department_id=complaint.department_id,
        department_name=complaint.department.name if complaint.department else "Unknown",
        status=complaint.status,
        created_at=complaint.created_at,
        updated_at=complaint.updated_at,
        resolved_at=complaint.resolved_at,
        floor_id=complaint.floor_id,
        hostel=complaint.hostel,
        wing=complaint.wing,
        floor=complaint.floor,
        escalated_at=complaint.escalated_at,
    )


def _detail(complaint: Complaint, db: Session | None = None) -> StaffComplaintDetail:
    return StaffComplaintDetail(
        id=complaint.id,
        title=complaint.title,
        description=complaint.description,
        department_id=complaint.department_id,
        department_name=complaint.department.name if complaint.department else "Unknown",
        status=complaint.status,
        is_public=complaint.is_public,
        hostel=complaint.hostel,
        wing=complaint.wing,
        floor=complaint.floor,
        reopen_count=complaint.reopen_count,
        created_at=complaint.created_at,
        updated_at=complaint.updated_at,
        resolved_at=complaint.resolved_at,
        handling_level=complaint.handling_level,
        hmc_group_label=group_label(db, complaint.hmc_group_id) if db is not None else None,
        escalated_at=complaint.escalated_at,
        escalation_reason=complaint.escalation_reason,
    )


def list_department_complaints(
    db: Session,
    staff: User,
    *,
    status_filter: str | None,
    hostel_id: int | None = None,
    limit: int,
    offset: int,
    q: str | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    sort: ListSort = "newest",
) -> tuple[list[StaffComplaintQueueItem], int]:
    """List only complaints assigned to the staff member's own department,
    scoped to assigned hostels for Hostel department staff.
    """
    department_id = require_assigned_department(staff)
    query = db.query(Complaint).filter(Complaint.department_id == department_id)
    if status_filter is not None:
        query = query.filter(Complaint.status == status_filter)

    # S4-04: Apply hostel scoping
    scope = get_staff_scope(db, staff)
    query = apply_scope(query, scope)

    if hostel_id is not None:
        # If staff is hostel staff and requested hostel_id is not in their scope, fail closed
        if scope.is_hostel_staff and hostel_id not in scope.hostel_ids:
            return [], 0
        floor_subquery = (
            select(HostelFloor.id)
            .join(HostelWing, HostelFloor.wing_id == HostelWing.id)
            .filter(HostelWing.hostel_id == hostel_id)
        )
        query = query.filter(Complaint.floor_id.in_(floor_subquery))

    # Search and date filters only narrow the already scoped query.
    query = apply_text_search(query, q)
    query = apply_date_range(query, date_from, date_to)

    total = query.order_by(None).count()
    complaints = (
        apply_sort(query.options(joinedload(Complaint.department)), sort)
        .offset(offset)
        .limit(limit)
        .all()
    )
    return [_queue_item(complaint) for complaint in complaints], total


def load_department_complaint(db: Session, staff: User, complaint_id: int) -> Complaint:
    """Apply complaint ID, department restriction, and hostel scope together in SQL.

    Shared by every staff complaint route (detail, status update, comments) so
    the department and S4-04 hostel-scope rules live in one place.
    """
    department_id = require_assigned_department(staff)
    query = (
        db.query(Complaint)
        .options(joinedload(Complaint.department))
        .filter(
            Complaint.id == complaint_id,
            Complaint.department_id == department_id,
        )
    )
    # S4-04: Apply hostel scoping (returns 404 if out of scope)
    scope = get_staff_scope(db, staff)
    query = apply_scope(query, scope)
    complaint = query.first()
    if complaint is None:
        # Do not disclose whether an out-of-department or out-of-scope complaint exists.
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Complaint not found.")
    return complaint


def get_department_complaint(
    db: Session,
    staff: User,
    complaint_id: int,
) -> StaffComplaintDetail:
    """Return a complaint only if it belongs to the staff member's department and hostel scope."""
    complaint = load_department_complaint(db, staff, complaint_id)
    return _detail(complaint, db)


# Backwards-compatible private name.
_get_department_complaint = load_department_complaint
