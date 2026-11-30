"""Admin-only, read-only complaint search across all departments."""
from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Path, Query, Response
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.dependencies.auth import require_admin
from app.models.user import User
from app.schemas.admin_complaints import (
    AdminComplaintDetail,
    AdminComplaintListItem,
    AdminVisibilityFilter,
    ComplaintStatusFilter,
)
from app.services.admin_complaint_service import get_admin_complaint, list_admin_complaints
from app.services.complaint_search import ListSort

router = APIRouter(prefix="/admin/complaints", tags=["Admin Complaints"])


@router.get(
    "",
    response_model=list[AdminComplaintListItem],
    summary="Search all complaints (admin only)",
    description="Filters combine with AND. The total number of matches is returned in X-Total-Count.",
    responses={401: {"description": "Not signed in"}, 403: {"description": "Not an administrator"}},
)
def read_admin_complaints(
    response: Response,
    q: str | None = Query(
        None,
        max_length=100,
        description="Reference, title, description, department, hostel, wing, floor, student name or email",
    ),
    status_filter: ComplaintStatusFilter | None = Query(None, alias="status"),
    department_id: int | None = Query(None, gt=0, le=2_147_483_647),
    hostel_id: int | None = Query(None, gt=0, le=2_147_483_647),
    visibility: AdminVisibilityFilter | None = Query(None, description="private or public"),
    date_from: date | None = Query(None, description="Submitted on or after (YYYY-MM-DD)"),
    date_to: date | None = Query(None, description="Submitted on or before (YYYY-MM-DD)"),
    sort: ListSort = Query("newest"),
    limit: int = Query(20, ge=1, le=100),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    _admin: User = Depends(require_admin),
) -> list[AdminComplaintListItem]:
    if date_from and date_to and date_from > date_to:
        raise HTTPException(status_code=422, detail="date_from must be on or before date_to.")
    items, total = list_admin_complaints(
        db,
        q=q,
        status_filter=status_filter,
        department_id=department_id,
        hostel_id=hostel_id,
        visibility=visibility,
        date_from=date_from,
        date_to=date_to,
        sort=sort,
        limit=limit,
        offset=offset,
    )
    response.headers["X-Total-Count"] = str(total)
    return items


@router.get(
    "/{complaint_id}",
    response_model=AdminComplaintDetail,
    summary="View one complaint (admin only, read-only)",
    responses={404: {"description": "Complaint not found"}},
)
def read_admin_complaint(
    complaint_id: int = Path(..., gt=0, le=2_147_483_647),
    db: Session = Depends(get_db),
    _admin: User = Depends(require_admin),
) -> AdminComplaintDetail:
    return get_admin_complaint(db, complaint_id)
