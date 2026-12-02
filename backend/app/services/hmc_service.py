"""HMC complaint handling: routing, the HMC member queue, escalation and member links.

Real-life rule (agreed 30 Nov 2026, docs/HMC_GROUP_POLICY.md section 7):

* A Hostel-department complaint about a floor whose HMC group has at least one
  active HMC account goes to that group's HMC member(s) first
  (``handling_level = 'hmc'``). Private complaints are included.
* The HMC member updates the status or escalates, with a reason, to the Hostel
  staff of that hostel (``handling_level = 'staff'``). There is no automatic
  escalation.
* Hostel staff see a Hostel complaint only once it is at staff level, or while
  its group has no active HMC member (so nothing is ever stuck). Admins see
  everything.
* HMC accounts have role ``hmc``. They are linked to groups through
  ``hmc_group_moderators`` and see only complaints of their linked groups. Every
  other route refuses them, because they are neither ``student``, ``staff`` nor
  ``admin``.
"""
from __future__ import annotations

from datetime import date, datetime, timezone

from fastapi import HTTPException, status
from sqlalchemy import and_, exists, false, not_, or_, select, update
from sqlalchemy.orm import Session, joinedload

from app.models.complaint import Complaint
from app.models.complaint_status_history import ComplaintStatusHistory
from app.models.department import Department
from app.models.hmc_group import HMCGroup, HMCGroupFloor
from app.models.hmc_group_moderator import HMCGroupModerator
from app.models.hostel import Hostel
from app.models.hostel_floor import HostelFloor
from app.models.hostel_wing import HostelWing
from app.models.user import User
from app.schemas.hmc import (
    HmcAccount,
    HmcComplaintDetail,
    HmcComplaintItem,
    HmcGroupMembers,
    HmcGroupSummary,
    HmcMeResponse,
)
from app.schemas.staff import StaffComplaintStatusUpdate
from app.services.complaint_search import ListSort, apply_date_range, apply_sort, apply_text_search
from app.services.hmc_pairs import wing_letter
from app.services.hostel_scope_service import get_staff_scope
from app.services.location_service import is_hostel_department
from app.services.public_feed_service import hmc_group_for_floor, valid_hmc_group

HANDLING_HMC = "hmc"
HANDLING_STAFF = "staff"
HMC_ROLE = "hmc"

# Same lifecycle as staff (complaint_lifecycle_service.STAFF_ALLOWED_TRANSITIONS).
HMC_ALLOWED_TRANSITIONS = {
    "submitted": ["in_progress"],
    "in_progress": ["resolved"],
    "reopened": ["in_progress"],
}
ESCALATABLE_STATUSES = ("submitted", "in_progress", "reopened")


# --- Membership ---------------------------------------------------------------

def active_member_exists(group_id_column):
    """SQL EXISTS: the group has at least one active HMC account linked."""
    return exists(
        select(HMCGroupModerator.id)
        .join(User, User.id == HMCGroupModerator.user_id)
        .join(HMCGroup, HMCGroup.id == HMCGroupModerator.hmc_group_id)
        .where(
            HMCGroupModerator.hmc_group_id == group_id_column,
            User.role == HMC_ROLE,
            User.is_active.is_(True),
            HMCGroup.is_active.is_(True),
        )
    )


def group_has_active_member(db: Session, group_id: int | None) -> bool:
    if group_id is None:
        return False
    return bool(db.query(active_member_exists(group_id)).scalar())


def is_hmc_account(user: User | None) -> bool:
    return user is not None and user.role == HMC_ROLE and bool(user.is_active)


def member_group_ids(db: Session, user: User) -> list[int]:
    """Valid, active groups this active HMC account is linked to. Empty for anyone else."""
    if not is_hmc_account(user):
        return []
    groups = (
        db.query(HMCGroup)
        .join(HMCGroupModerator, HMCGroupModerator.hmc_group_id == HMCGroup.id)
        .filter(HMCGroupModerator.user_id == user.id)
        .all()
    )
    return sorted(g.id for g in groups if valid_hmc_group(db, g))


def staff_visibility_condition():
    """Hostel staff see staff-level complaints, and HMC-level ones only while nobody at HMC can act."""
    return or_(
        Complaint.handling_level != HANDLING_HMC,
        Complaint.hmc_group_id.is_(None),
        not_(active_member_exists(Complaint.hmc_group_id)),
    )


# --- Routing at submission ----------------------------------------------------

def route_new_complaint(db: Session, department: Department, floor: HostelFloor | None) -> tuple[str, int | None]:
    """Return (handling_level, hmc_group_id) for a new complaint.

    Only Hostel-department complaints with a canonical floor are linked to a
    group. They go to HMC only while that group has an active HMC member.
    """
    if not is_hostel_department(department) or floor is None:
        return HANDLING_STAFF, None
    group = hmc_group_for_floor(db, floor.id)
    if group is None:
        return HANDLING_STAFF, None
    if group_has_active_member(db, group.id):
        return HANDLING_HMC, group.id
    return HANDLING_STAFF, group.id


# --- Labels -----------------------------------------------------------------------

def group_summary(db: Session, group: HMCGroup) -> HmcGroupSummary:
    rows = (
        db.query(HostelFloor, HostelWing)
        .join(HMCGroupFloor, HMCGroupFloor.floor_id == HostelFloor.id)
        .join(HostelWing, HostelWing.id == HostelFloor.wing_id)
        .filter(HMCGroupFloor.hmc_group_id == group.id)
        .all()
    )
    wings = sorted(wing_letter(w.name, w.code) for _, w in rows)
    floor_name = rows[0][0].name if rows else group.floor_code
    hostel = db.get(Hostel, group.hostel_id)
    return HmcGroupSummary(
        id=group.id,
        name=group.name,
        hostel_id=group.hostel_id,
        hostel_name=hostel.name if hostel else "",
        wings=wings,
        floor_name=floor_name,
        is_active=bool(group.is_active),
    )


def group_label(db: Session, group_id: int | None) -> str | None:
    """'Wings A–B · Floor 2' for a complaint's group, or None."""
    if group_id is None:
        return None
    group = db.get(HMCGroup, group_id)
    if group is None:
        return None
    info = group_summary(db, group)
    wings = f"Wings {'–'.join(info.wings)}" if len(info.wings) > 1 else f"Wing {''.join(info.wings)}"
    return f"{wings} · {info.floor_name}"


# --- HMC member queue -------------------------------------------------------------

def _require_hmc(user: User) -> None:
    if not is_hmc_account(user):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only HMC accounts can use this route.")


def _member_query(db: Session, user: User):
    group_ids = member_group_ids(db, user)
    query = db.query(Complaint).options(joinedload(Complaint.department))
    if not group_ids:
        return query.filter(false())
    # Hostel-department complaints of the member's groups, whatever their level
    # (escalated ones stay visible read-only).
    return query.filter(Complaint.hmc_group_id.in_(group_ids))


def _item(db: Session, complaint: Complaint, labels: dict[int, str | None]) -> HmcComplaintItem:
    return HmcComplaintItem(
        id=complaint.id,
        title=complaint.title,
        description_preview=" ".join((complaint.description or "").split())[:160],
        status=complaint.status,
        is_public=complaint.is_public,
        handling_level=complaint.handling_level,
        hmc_group_id=complaint.hmc_group_id,
        hmc_group_label=labels.get(complaint.hmc_group_id) if complaint.hmc_group_id else None,
        hostel=complaint.hostel,
        wing=complaint.wing,
        floor=complaint.floor,
        created_at=complaint.created_at,
        updated_at=complaint.updated_at,
        resolved_at=complaint.resolved_at,
        escalated_at=complaint.escalated_at,
    )


def _detail(db: Session, complaint: Complaint) -> HmcComplaintDetail:
    item = _item(db, complaint, {complaint.hmc_group_id: group_label(db, complaint.hmc_group_id)})
    return HmcComplaintDetail(
        **item.model_dump(),
        description=complaint.description,
        department_name=complaint.department.name if complaint.department else "Unknown",
        reopen_count=complaint.reopen_count,
        escalation_reason=complaint.escalation_reason,
        can_act=complaint.handling_level == HANDLING_HMC,
    )


def describe_member(db: Session, user: User) -> HmcMeResponse:
    _require_hmc(user)
    groups = [group_summary(db, db.get(HMCGroup, gid)) for gid in member_group_ids(db, user)]
    return HmcMeResponse(groups=groups)


def list_member_complaints(
    db: Session,
    user: User,
    *,
    status_filter: str | None,
    level: str | None,
    q: str | None,
    date_from: date | None,
    date_to: date | None,
    sort: ListSort,
    limit: int,
    offset: int,
) -> tuple[list[HmcComplaintItem], int]:
    _require_hmc(user)
    query = _member_query(db, user)
    if status_filter:
        query = query.filter(Complaint.status == status_filter)
    if level:
        query = query.filter(Complaint.handling_level == level)
    query = apply_text_search(query, q)
    query = apply_date_range(query, date_from, date_to)
    total = query.order_by(None).count()
    complaints = apply_sort(query, sort).offset(offset).limit(limit).all()
    labels = {gid: group_label(db, gid) for gid in {c.hmc_group_id for c in complaints if c.hmc_group_id}}
    return [_item(db, c, labels) for c in complaints], total


def _get_member_complaint(db: Session, user: User, complaint_id: int) -> Complaint:
    _require_hmc(user)
    complaint = _member_query(db, user).filter(Complaint.id == complaint_id).first()
    if complaint is None:
        # Same answer for "does not exist" and "not in your groups".
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Complaint not found.")
    return complaint


def get_member_complaint(db: Session, user: User, complaint_id: int) -> HmcComplaintDetail:
    return _detail(db, _get_member_complaint(db, user, complaint_id))


def member_can_view(db: Session, user: User, complaint: Complaint) -> bool:
    return complaint.hmc_group_id is not None and complaint.hmc_group_id in member_group_ids(db, user)


def _require_hmc_level(complaint: Complaint) -> None:
    if complaint.handling_level != HANDLING_HMC:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This complaint has been escalated to hostel staff; HMC can no longer change it.",
        )


def update_member_complaint_status(
    db: Session, user: User, complaint_id: int, payload: StaffComplaintStatusUpdate
) -> HmcComplaintDetail:
    complaint = _get_member_complaint(db, user, complaint_id)
    _require_hmc_level(complaint)
    current, target = complaint.status, payload.status
    allowed = HMC_ALLOWED_TRANSITIONS.get(current, [])
    if target not in allowed:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Invalid status transition from '{current}' to '{target}'. Permitted: {allowed or 'None'}.",
        )
    now = datetime.now(timezone.utc)
    try:
        result = db.execute(
            update(Complaint)
            .where(
                Complaint.id == complaint.id,
                Complaint.status == current,
                Complaint.handling_level == HANDLING_HMC,
            )
            .values(status=target, updated_at=now, resolved_at=now if target == "resolved" else None)
            .execution_options(synchronize_session=False)
        )
        if result.rowcount != 1:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Complaint changed. Refresh and try again.")
        db.add(ComplaintStatusHistory(
            complaint_id=complaint.id, from_status=current, to_status=target,
            actor_id=user.id, remark=payload.remark, created_at=now,
        ))
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(complaint)
    return _detail(db, complaint)


def escalate_member_complaint(db: Session, user: User, complaint_id: int, reason: str) -> HmcComplaintDetail:
    """Hand the complaint to the Hostel staff of its hostel. Manual only, with a reason."""
    complaint = _get_member_complaint(db, user, complaint_id)
    _require_hmc_level(complaint)
    if complaint.status not in ESCALATABLE_STATUSES:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"A '{complaint.status}' complaint cannot be escalated.",
        )
    now = datetime.now(timezone.utc)
    current = complaint.status
    try:
        result = db.execute(
            update(Complaint)
            .where(
                Complaint.id == complaint.id,
                Complaint.status == current,
                Complaint.handling_level == HANDLING_HMC,
            )
            .values(
                handling_level=HANDLING_STAFF,
                escalated_at=now,
                escalated_by_id=user.id,
                escalation_reason=reason,
                updated_at=now,
            )
            .execution_options(synchronize_session=False)
        )
        if result.rowcount != 1:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Complaint changed. Refresh and try again.")
        # The lifecycle status does not change; the history keeps a visible record.
        db.add(ComplaintStatusHistory(
            complaint_id=complaint.id, from_status=current, to_status=current,
            actor_id=user.id, remark=f"Escalated to hostel staff by HMC: {reason}", created_at=now,
        ))
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(complaint)
    return _detail(db, complaint)


# --- Member management (Hostel staff for their hostels, admins for all) --------

def _manager_hostel_ids(db: Session, actor: User) -> set[int]:
    scope = get_staff_scope(db, actor)
    if not scope.is_authorized or not (scope.is_admin or scope.is_hostel_staff):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only Hostel staff or an administrator can manage HMC members.",
        )
    return set(scope.hostel_ids)


def _managed_group(db: Session, actor: User, group_id: int) -> HMCGroup:
    hostel_ids = _manager_hostel_ids(db, actor)
    group = db.get(HMCGroup, group_id)
    if group is None or group.hostel_id not in hostel_ids:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="HMC group not found.")
    return group


def list_managed_groups(db: Session, actor: User, hostel_id: int | None = None) -> list[HmcGroupMembers]:
    hostel_ids = _manager_hostel_ids(db, actor)
    if hostel_id is not None:
        hostel_ids = hostel_ids & {hostel_id}
    if not hostel_ids:
        return []
    groups = (
        db.query(HMCGroup)
        .filter(HMCGroup.hostel_id.in_(hostel_ids), HMCGroup.is_active.is_(True))
        .order_by(HMCGroup.hostel_id, HMCGroup.floor_code, HMCGroup.name)
        .all()
    )
    out = []
    for group in groups:
        members = (
            db.query(User)
            .join(HMCGroupModerator, HMCGroupModerator.user_id == User.id)
            .filter(HMCGroupModerator.hmc_group_id == group.id, User.role == HMC_ROLE)
            .order_by(User.name)
            .all()
        )
        out.append(HmcGroupMembers(
            group=group_summary(db, group),
            members=[HmcAccount(id=m.id, name=m.name, email=m.email, is_active=bool(m.is_active)) for m in members],
        ))
    return out


def list_hmc_accounts(db: Session, actor: User) -> list[HmcAccount]:
    _manager_hostel_ids(db, actor)
    users = db.query(User).filter(User.role == HMC_ROLE).order_by(User.name).all()
    return [HmcAccount(id=u.id, name=u.name, email=u.email, is_active=bool(u.is_active)) for u in users]


def link_member(db: Session, actor: User, group_id: int, user_id: int) -> HmcGroupMembers:
    group = _managed_group(db, actor, group_id)
    if not valid_hmc_group(db, group):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This HMC group is not valid or not active.")
    account = db.get(User, user_id)
    if account is None or account.role != HMC_ROLE or not account.is_active:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail="Choose an active HMC account.")
    existing = db.query(HMCGroupModerator).filter_by(hmc_group_id=group.id, user_id=account.id).first()
    if existing is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This HMC account is already linked to the group.")
    db.add(HMCGroupModerator(hmc_group_id=group.id, user_id=account.id, assigned_by_user_id=actor.id))
    db.commit()
    return next(g for g in list_managed_groups(db, actor, group.hostel_id) if g.group.id == group.id)


def unlink_member(db: Session, actor: User, group_id: int, user_id: int) -> None:
    """Remove the link. If no active member is left, HMC-level complaints show up for Hostel staff at once."""
    group = _managed_group(db, actor, group_id)
    deleted = (
        db.query(HMCGroupModerator)
        .filter(
            HMCGroupModerator.hmc_group_id == group.id,
            HMCGroupModerator.user_id == user_id,
            HMCGroupModerator.user_id.in_(select(User.id).where(User.role == HMC_ROLE)),
        )
        .delete(synchronize_session=False)
    )
    if not deleted:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="This HMC account is not linked to the group.")
    db.commit()


# --- Shared label for other roles ---------------------------------------------

def handling_summary(db: Session, complaint: Complaint) -> dict:
    """Fields every complaint view can show: who handles it and whether it was escalated."""
    return {
        "handling_level": complaint.handling_level,
        "hmc_group_label": group_label(db, complaint.hmc_group_id),
        "escalated_at": complaint.escalated_at,
    }
