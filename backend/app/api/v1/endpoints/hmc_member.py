"""HMC member routes (role ``hmc``) and HMC member management (Hostel staff, admins).

See app/services/hmc_service.py and docs/HMC_GROUP_POLICY.md section 7.
"""
from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Path, Query, Response, status
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.dependencies.auth import RoleChecker, require_staff_or_admin
from app.models.user import User
from app.schemas.hmc import (
    HandlingLevel,
    HmcAccount,
    HmcComplaintDetail,
    HmcComplaintItem,
    HmcEscalateRequest,
    HmcGroupMembers,
    HmcMeResponse,
    HmcMemberLinkRequest,
)
from app.schemas.staff import ComplaintStatusFilter, StaffComplaintStatusUpdate
from app.services import hmc_service
from app.services.complaint_search import ListSort

require_hmc = RoleChecker(["hmc"])

member_router = APIRouter(prefix="/hmc-member", tags=["HMC Member"])
groups_router = APIRouter(prefix="/hmc-groups", tags=["HMC Member Management"])

ComplaintId = Annotated[int, Path(gt=0, le=2_147_483_647)]


@member_router.get("/me", response_model=HmcMeResponse, summary="The HMC groups this account handles")
def read_my_groups(db: Session = Depends(get_db), user: User = Depends(require_hmc)) -> HmcMeResponse:
    return hmc_service.describe_member(db, user)


@member_router.get(
    "/complaints",
    response_model=list[HmcComplaintItem],
    summary="Hostel complaints of the caller's HMC groups (escalated ones are read-only)",
)
def read_member_complaints(
    response: Response,
    status_filter: Annotated[ComplaintStatusFilter | None, Query(alias="status")] = None,
    level: HandlingLevel | None = Query(None, description="hmc = still with HMC; staff = escalated"),
    q: str | None = Query(None, max_length=100),
    date_from: date | None = Query(None),
    date_to: date | None = Query(None),
    sort: ListSort = Query("newest"),
    limit: int = Query(50, ge=1, le=100),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    user: User = Depends(require_hmc),
) -> list[HmcComplaintItem]:
    if date_from and date_to and date_from > date_to:
        raise HTTPException(status_code=422, detail="date_from must be on or before date_to.")
    items, total = hmc_service.list_member_complaints(
        db, user, status_filter=status_filter, level=level, q=q, date_from=date_from,
        date_to=date_to, sort=sort, limit=limit, offset=offset,
    )
    response.headers["X-Total-Count"] = str(total)
    return items


@member_router.get("/complaints/{complaint_id}", response_model=HmcComplaintDetail)
def read_member_complaint(
    complaint_id: ComplaintId, db: Session = Depends(get_db), user: User = Depends(require_hmc)
) -> HmcComplaintDetail:
    return hmc_service.get_member_complaint(db, user, complaint_id)


@member_router.patch("/complaints/{complaint_id}/status", response_model=HmcComplaintDetail)
def patch_member_complaint_status(
    payload: StaffComplaintStatusUpdate,
    complaint_id: ComplaintId,
    db: Session = Depends(get_db),
    user: User = Depends(require_hmc),
) -> HmcComplaintDetail:
    return hmc_service.update_member_complaint_status(db, user, complaint_id, payload)


@member_router.post("/complaints/{complaint_id}/escalate", response_model=HmcComplaintDetail)
def escalate_member_complaint(
    payload: HmcEscalateRequest,
    complaint_id: ComplaintId,
    db: Session = Depends(get_db),
    user: User = Depends(require_hmc),
) -> HmcComplaintDetail:
    return hmc_service.escalate_member_complaint(db, user, complaint_id, payload.reason)


@groups_router.get("", response_model=list[HmcGroupMembers], summary="HMC groups in the caller's hostels, with linked HMC accounts")
def read_managed_groups(
    hostel_id: int | None = Query(None, gt=0, le=2_147_483_647),
    db: Session = Depends(get_db),
    actor: User = Depends(require_staff_or_admin),
) -> list[HmcGroupMembers]:
    return hmc_service.list_managed_groups(db, actor, hostel_id)


@groups_router.get("/accounts", response_model=list[HmcAccount], summary="All HMC accounts that can be linked")
def read_hmc_accounts(db: Session = Depends(get_db), actor: User = Depends(require_staff_or_admin)) -> list[HmcAccount]:
    return hmc_service.list_hmc_accounts(db, actor)


@groups_router.post("/{group_id}/members", response_model=HmcGroupMembers, status_code=status.HTTP_201_CREATED)
def link_hmc_member(
    payload: HmcMemberLinkRequest,
    group_id: ComplaintId,
    db: Session = Depends(get_db),
    actor: User = Depends(require_staff_or_admin),
) -> HmcGroupMembers:
    return hmc_service.link_member(db, actor, group_id, payload.user_id)


# POST (not DELETE) so the CORS method list in app/main.py stays unchanged.
@groups_router.post("/{group_id}/members/{user_id}/remove", status_code=status.HTTP_204_NO_CONTENT)
def unlink_hmc_member(
    group_id: ComplaintId,
    user_id: ComplaintId,
    db: Session = Depends(get_db),
    actor: User = Depends(require_staff_or_admin),
) -> Response:
    hmc_service.unlink_member(db, actor, group_id, user_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
