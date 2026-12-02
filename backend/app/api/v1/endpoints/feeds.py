"""Privacy-safe public complaint feeds (API contract 7.7, 7.8 and 7.10)."""
from typing import Literal

from fastapi import APIRouter, Depends, Path, Query, Response
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.dependencies.auth import require_any_authenticated
from app.models.user import User
from app.schemas.public_feed import FeedItem, HostelFeedItem, MyHmcGroupResponse
from app.services.public_feed_service import (
    describe_student_group, get_feed_item, list_department_feed, list_hostel_feed,
)

router = APIRouter(prefix="/feeds", tags=["Public Complaint Feeds"])
StatusFilter = Literal["submitted", "in_progress", "resolved", "reopened", "rejected"]


@router.get(
    "/departments/{department_id}",
    response_model=list[FeedItem],
    summary="Browse published department-wide complaints of a non-Hostel department",
    description="Only published, non-location-specific complaints. No description, reporter identity or moderation details.",
    responses={
        400: {"description": "hostel_feed_required: use /feeds/hostel for the Hostel department"},
        404: {"description": "Department not found or inactive"},
    },
)
def read_department_feed(
    response: Response,
    department_id: int = Path(..., gt=0, le=2_147_483_647),
    status_filter: StatusFilter | None = Query(None, alias="status"),
    limit: int = Query(20, ge=1, le=100),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_any_authenticated),
) -> list[FeedItem]:
    items, total = list_department_feed(
        db, department_id=department_id, status_filter=status_filter, limit=limit, offset=offset,
    )
    response.headers["X-Total-Count"] = str(total)
    return items


@router.get(
    "/hostel",
    response_model=list[HostelFeedItem],
    summary="Browse published hostel complaints: the caller's HMC group (students) or any hostel (Hostel staff/admin)",
    description=(
        "Verified residents see published complaints on the floors of their own HMC group (their wing "
        "pair on their floor level), derived on the server from the verified residence; they cannot "
        "select a hostel or group. Hostel-department staff and admins see every hostel and may filter by "
        "hostel_id. The Sprint 4 scope=hostel|wing|floor parameter was removed (FINAL, Nov 2026)."
    ),
    responses={
        403: {"description": "residence_not_verified, hmc_group_unavailable, hostel_selection_forbidden, or unauthorized staff"},
        404: {"description": "Hostel department missing/inactive, or hostel_not_found"},
    },
)
def read_hostel_feed(
    response: Response,
    hostel_id: int | None = Query(None, gt=0, le=2_147_483_647),
    status_filter: StatusFilter | None = Query(None, alias="status"),
    limit: int = Query(20, ge=1, le=100),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_any_authenticated),
) -> list[HostelFeedItem]:
    items, total = list_hostel_feed(
        db, current_user, hostel_id=hostel_id, status_filter=status_filter,
        limit=limit, offset=offset,
    )
    response.headers["X-Total-Count"] = str(total)
    return items


@router.get(
    "/hostel/group",
    response_model=MyHmcGroupResponse,
    summary="The caller's own HMC group and hostel-feed access status",
    description="Derived from the verified residence on the server. Never lists or reveals other groups.",
)
def read_my_hmc_group(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_any_authenticated),
) -> MyHmcGroupResponse:
    return describe_student_group(db, current_user)


@router.get(
    "/items/{complaint_id}",
    response_model=HostelFeedItem,
    summary="View one feed item the caller is allowed to see",
    description="Repeats the feed access rules for a single complaint and never returns its description.",
    responses={404: {"description": "Not found or not visible to the caller"}},
)
def read_feed_item(
    complaint_id: int = Path(..., gt=0, le=2_147_483_647),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_any_authenticated),
) -> HostelFeedItem:
    return get_feed_item(db, current_user, complaint_id)
