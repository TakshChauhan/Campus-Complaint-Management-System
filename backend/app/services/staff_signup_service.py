"""Staff and HMC self sign-up with a shared, admin-issued code per kind of account.

Agreed with the team lead on 2 December 2026:
- the sign-up page has a Student / Staff tab; login is unchanged;
- department staff choose their department; Hostel staff get their hostels from the admin later;
- HMC members choose hostel, wing pair and floor (one HMC group) and are linked to it at once;
- one shared code per kind of account; the code replaces email verification.
The admin can generate a new code at any time (the old one stops working) or turn a sign-up off.
"""
from __future__ import annotations

import hashlib
import hmac
import secrets
from datetime import datetime, timezone

import sqlalchemy.exc
from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.core.security import get_password_hash
from app.models.department import Department
from app.models.hmc_group import HMCGroup, HMCGroupFloor
from app.models.hmc_group_moderator import HMCGroupModerator
from app.models.hostel import Hostel
from app.models.hostel_floor import HostelFloor
from app.models.hostel_wing import HostelWing
from app.models.staff_signup_code import StaffSignupCode
from app.models.user import User
from app.schemas.staff_signup import (
    SignupCodeIssued,
    SignupCodeStatus,
    SignupDepartmentOption,
    SignupFloorOption,
    SignupHostelOption,
    SignupWingPairOption,
    StaffRegisterRequest,
    StaffSignupOptions,
)
from app.services.hmc_pairs import wing_letter
from app.services.hmc_service import HMC_ROLE, valid_hmc_group
from app.services.public_feed_service import valid_hmc_group_from_rows

ACCOUNT_TYPES = ("staff", "hmc")
# No 0/O, 1/I/L: easy to read out loud. 12 characters ~ 59 bits.
_CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"
INVALID_CODE = "This sign-up code is not valid. Ask the admin for the current code."


def _normalise(code: str) -> str:
    return "".join(ch for ch in code.upper() if ch.isalnum())


def _hash(code: str) -> str:
    return hashlib.sha256(_normalise(code).encode("utf-8")).hexdigest()


def _new_code() -> str:
    raw = "".join(secrets.choice(_CODE_ALPHABET) for _ in range(12))
    return f"{raw[:4]}-{raw[4:8]}-{raw[8:]}"


# --- Admin ---------------------------------------------------------------------

def list_codes(db: Session) -> list[SignupCodeStatus]:
    rows = {r.account_type: r for r in db.query(StaffSignupCode).all()}
    out = []
    for kind in ACCOUNT_TYPES:
        row = rows.get(kind)
        creator = db.get(User, row.created_by_id) if row and row.created_by_id else None
        out.append(SignupCodeStatus(
            account_type=kind,
            active=row is not None,
            created_at=row.created_at if row else None,
            created_by_name=creator.name if creator else None,
        ))
    return out


def issue_code(db: Session, admin: User, account_type: str) -> SignupCodeIssued:
    code = _new_code()
    now = datetime.now(timezone.utc)
    row = db.get(StaffSignupCode, account_type)
    if row is None:
        row = StaffSignupCode(account_type=account_type)
        db.add(row)
    row.code_hash = _hash(code)
    row.created_by_id = admin.id
    row.created_at = now
    db.commit()
    return SignupCodeIssued(account_type=account_type, code=code, created_at=now)


def disable_code(db: Session, account_type: str) -> None:
    db.query(StaffSignupCode).filter(StaffSignupCode.account_type == account_type).delete()
    db.commit()


# --- Public sign-up --------------------------------------------------------------

def _floor_key(code: str) -> tuple[int, int, str]:
    """Ground floor first, then floors by number ('OHM-A-2' -> 2)."""
    last = (code or "").split("-")[-1]
    return (1, int(last), "") if last.isdigit() else (0, 0, last)


def signup_options(db: Session) -> StaffSignupOptions:
    open_kinds = {r.account_type for r in db.query(StaffSignupCode.account_type).all()}
    departments = (
        db.query(Department).filter(Department.is_active.is_(True)).order_by(Department.name).all()
        if "staff" in open_kinds else []
    )
    hostels: list[SignupHostelOption] = []
    if "hmc" in open_kinds:
        rows = (
            db.query(HMCGroup, HostelWing, HostelFloor, Hostel)
            .join(HMCGroupFloor, HMCGroupFloor.hmc_group_id == HMCGroup.id)
            .join(HostelFloor, HostelFloor.id == HMCGroupFloor.floor_id)
            .join(HostelWing, HostelWing.id == HostelFloor.wing_id)
            .join(Hostel, Hostel.id == HMCGroup.hostel_id)
            .filter(HMCGroup.is_active.is_(True), Hostel.is_active.is_(True))
            .all()
        )
        groups: dict[int, dict] = {}
        for group, wing, floor, hostel in rows:
            g = groups.setdefault(group.id, {"group": group, "hostel": hostel, "wings": set(), "floor": floor, "rows": []})
            g["wings"].add(wing_letter(wing.name, wing.code))
            g["rows"].append((floor, wing))
        by_hostel: dict[int, dict] = {}
        for g in groups.values():
            if not valid_hmc_group_from_rows(g["group"], g["hostel"], g["rows"]):
                continue
            hostel = g["hostel"]
            h = by_hostel.setdefault(hostel.id, {"hostel": hostel, "pairs": {}})
            label = "-".join(sorted(g["wings"]))
            h["pairs"].setdefault(label, []).append(
                (_floor_key(g["floor"].code), g["floor"].name, g["group"].id)
            )
        for h in sorted(by_hostel.values(), key=lambda x: x["hostel"].name):
            pairs = []
            for label in sorted(h["pairs"]):
                floors = sorted(h["pairs"][label], key=lambda f: (f[0], f[1]))
                pairs.append(SignupWingPairOption(
                    label=label,
                    floors=[SignupFloorOption(hmc_group_id=gid, floor_name=name) for _, name, gid in floors],
                ))
            hostels.append(SignupHostelOption(hostel_id=h["hostel"].id, hostel_name=h["hostel"].name, wing_pairs=pairs))
    return StaffSignupOptions(
        staff_signup_open="staff" in open_kinds,
        hmc_signup_open="hmc" in open_kinds,
        departments=[SignupDepartmentOption(id=d.id, name=d.name) for d in departments],
        hostels=hostels,
    )


def _check_code(db: Session, account_type: str, code: str) -> None:
    row = db.get(StaffSignupCode, account_type)
    # Compare against a dummy hash when sign-up is off, so timing does not reveal it.
    expected = row.code_hash if row is not None else "0" * 64
    if not hmac.compare_digest(expected, _hash(code)) or row is None:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=INVALID_CODE)


def register_staff_account(db: Session, payload: StaffRegisterRequest) -> User:
    _check_code(db, payload.account_type, payload.signup_code)
    email = payload.email.strip().lower()
    if db.query(User.id).filter(User.email == email).first() is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="An account with this email address already exists.")

    group = None
    department_id = None
    if payload.account_type == "staff":
        department = db.get(Department, payload.department_id)
        if department is None or not department.is_active:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail="Choose an active department.")
        department_id = department.id
        role = "staff"
    else:
        group = db.get(HMCGroup, payload.hmc_group_id)
        if group is None or not valid_hmc_group(db, group):
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail="Choose a valid hostel, wing pair and floor.")
        role = HMC_ROLE

    now = datetime.now(timezone.utc)
    user = User(
        name=payload.name.strip(),
        email=email,
        password_hash=get_password_hash(payload.password),
        role=role,
        department_id=department_id,
        is_active=True,
        # The admin's code stands in for email verification (team decision, 2 Dec 2026).
        email_verified=True,
        email_verified_at=now,
        email_verification_required=False,
    )
    db.add(user)
    try:
        db.flush()
        if group is not None:
            db.add(HMCGroupModerator(hmc_group_id=group.id, user_id=user.id, assigned_by_user_id=user.id))
        db.commit()
    except sqlalchemy.exc.IntegrityError:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="An account with this email address already exists.")
    db.refresh(user)
    return user
