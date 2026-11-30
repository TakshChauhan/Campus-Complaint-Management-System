"""Staff-only endpoints for department complaint handling."""

from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Path, Query, Response, status
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.dependencies.auth import require_staff
from app.models.user import User
from app.schemas.staff import (
    ComplaintStatusFilter,
    StaffComplaintDetail,
    StaffComplaintQueueItem,
    StaffComplaintStatusUpdate,
)
from app.services.complaint_search import ListSort
from app.services.complaint_lifecycle_service import update_department_complaint_status
from app.services.staff_service import get_department_complaint, list_department_complaints

router = APIRouter(prefix="/staff/complaints", tags=["Staff Complaints"])


@router.get(
    "",
    response_model=list[StaffComplaintQueueItem],
    summary="List complaints assigned to the authenticated staff member's department",
    responses={403: {"description": "Staff account has no assigned department"}},
)
def read_department_complaints(
    response: Response,
    status_filter: Annotated[
        ComplaintStatusFilter | None,
        Query(alias="status", description="Optionally filter by complaint status"),
    ] = None,
    hostel_id: int | None = Query(
        None,
        gt=0,
        le=2_147_483_647,
        description="Only complaints on a floor of this hostel",
    ),
    q: str | None = Query(
        None,
        max_length=100,
        description="Search by reference (42, #42, CCMS-42), title, description, department, hostel, wing or floor",
    ),
    date_from: date | None = Query(None, description="Submitted on or after this date (YYYY-MM-DD)"),
    date_to: date | None = Query(None, description="Submitted on or before this date (YYYY-MM-DD)"),
    sort: ListSort = Query("newest", description="newest, oldest or updated (recently updated first)"),
    limit: int = Query(50, ge=1, le=100, description="Maximum number of complaints to return"),
    offset: int = Query(0, ge=0, description="Number of matching complaints to skip"),
    db: Session = Depends(get_db),
    current_staff: User = Depends(require_staff),
) -> list[StaffComplaintQueueItem]:
    if date_from and date_to and date_from > date_to:
        raise HTTPException(status_code=422, detail="date_from must be on or before date_to.")
    items, total = list_department_complaints(
        db,
        current_staff,
        status_filter=status_filter,
        hostel_id=hostel_id,
        limit=limit,
        offset=offset,
        q=q,
        date_from=date_from,
        date_to=date_to,
        sort=sort,
    )
    response.headers["X-Total-Count"] = str(total)
    return items


@router.get(
    "/{complaint_id}",
    response_model=StaffComplaintDetail,
    summary="View a complaint assigned to the authenticated staff member's department",
    responses={404: {"description": "Complaint not found in the staff member's department"}},
)
def read_department_complaint(
    complaint_id: int = Path(..., gt=0, le=2_147_483_647),
    db: Session = Depends(get_db),
    current_staff: User = Depends(require_staff),
) -> StaffComplaintDetail:
    return get_department_complaint(db, current_staff, complaint_id)


@router.patch(
    "/{complaint_id}/status",
    response_model=StaffComplaintDetail,
    status_code=status.HTTP_200_OK,
    summary="Update a complaint's status with a required staff remark",
    responses={
        404: {"description": "Complaint not found in the staff member's department"},
        409: {"description": "The requested status transition is not allowed"},
    },
)
def patch_department_complaint_status(
    payload: StaffComplaintStatusUpdate,
    complaint_id: int = Path(..., gt=0, le=2_147_483_647),
    db: Session = Depends(get_db),
    current_staff: User = Depends(require_staff),
) -> StaffComplaintDetail:
    # Keep out-of-department complaint IDs hidden before invoking the lifecycle service.

    get_department_complaint(db, current_staff, complaint_id)
    return update_department_complaint_status(db, current_staff, complaint_id, payload)
