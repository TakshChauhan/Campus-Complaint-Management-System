"""Seed or reset the dedicated end-to-end test data (S5-35).

Run from ``backend/`` against a disposable SQLite file:

    DATABASE_URL=sqlite:///./e2e.db PYTHONPATH=. .venv/bin/python ../e2e/seed_e2e.py

Or pass ``--allow-shared`` to safely prepare/reset ONLY the dedicated E2E
accounts (``e2e.*@dau.ac.in``), ``E2E Hostel`` assignments, and E2E-owned
fixtures on a persistent/staging database without touching real users' data.
"""

import argparse
import os
import sys
from datetime import datetime, timezone

from sqlalchemy import inspect

from app.core.config import settings
from app.core.security import get_password_hash
from app.db.session import SessionLocal
from app.models.complaint import Complaint
from app.models.complaint_comment import ComplaintComment
from app.models.complaint_feedback import ComplaintFeedback
from app.models.complaint_hmc_audience import ComplaintHMCAudience
from app.models.complaint_publication_audit import ComplaintPublicationAudit
from app.models.complaint_status_history import ComplaintStatusHistory
from app.models.department import Department
from app.models.hostel import Hostel
from app.models.hostel_floor import HostelFloor
from app.models.hostel_wing import HostelWing
from app.models.staff_hostel_assignment import StaffHostelAssignment
from app.models.student_residence import StudentResidence
from app.models.user import User

TEST_PASSWORD = os.getenv("E2E_PASSWORD", "E2e-Only-Passw0rd!")

ACCOUNTS = {
    "student": ("E2E Student", "e2e.student@dau.ac.in", "student", None),
    "it_staff": ("E2E IT Staff", "e2e.it.staff@dau.ac.in", "staff", "IT Services"),
    "warden": ("E2E Warden", "e2e.warden@dau.ac.in", "staff", "Hostel"),
    "new_warden": ("E2E New Warden", "e2e.new.warden@dau.ac.in", "staff", "Hostel"),
    "admin": ("E2E Admin", "e2e.admin@dau.ac.in", "admin", None),
}

# Text the tests type to trigger the duplicate warning (see raise-complaint.spec.ts).
OPEN_TITLE = "Projector not working in lab 3"
OPEN_DESCRIPTION = "The projector in computer lab 3 shows no signal from any laptop since Monday."
RESOLVED_TITLE = "Wi-Fi drops in library reading room"
RESOLVED_DESCRIPTION = "The library reading room Wi-Fi disconnects every few minutes during the day."
HOSTEL_TITLE = "Corridor light flickering on floor 1"
HOSTEL_DESCRIPTION = "The main corridor light outside room 104 has been flickering since last night."


def _ensure_e2e_location(db) -> tuple[Hostel, HostelWing, HostelFloor]:
    hostel = db.query(Hostel).filter(Hostel.code == "E2E").first()
    if hostel is None:
        hostel = Hostel(code="E2E", name="E2E Hostel", is_active=True)
        db.add(hostel)
        db.flush()
    else:
        hostel.name = "E2E Hostel"
        hostel.is_active = True

    wing = (
        db.query(HostelWing)
        .filter(HostelWing.hostel_id == hostel.id, HostelWing.code == "A")
        .first()
    )
    if wing is None:
        wing = HostelWing(hostel_id=hostel.id, code="A", name="Wing A", is_active=True)
        db.add(wing)
        db.flush()
    else:
        wing.name = "Wing A"
        wing.is_active = True

    floor = (
        db.query(HostelFloor)
        .filter(HostelFloor.wing_id == wing.id, HostelFloor.code == "1")
        .first()
    )
    if floor is None:
        floor = HostelFloor(wing_id=wing.id, code="1", name="Floor 1", is_active=True)
        db.add(floor)
        db.flush()
    else:
        floor.name = "Floor 1"
        floor.is_active = True

    return hostel, wing, floor


def _upsert_complaint(
    db,
    *,
    title: str,
    description: str,
    department_id: int,
    created_by_id: int,
    status: str,
    resolved_at: datetime | None = None,
    floor_id: int | None = None,
) -> Complaint:
    complaint = (
        db.query(Complaint)
        .filter(Complaint.created_by_id == created_by_id, Complaint.title == title)
        .order_by(Complaint.id.asc())
        .first()
    )
    if complaint is None:
        complaint = Complaint(
            title=title,
            description=description,
            department_id=department_id,
            created_by_id=created_by_id,
            status=status,
            resolved_at=resolved_at,
            reopen_count=0,
            floor_id=floor_id,
        )
        db.add(complaint)
        db.flush()
    else:
        complaint.description = description
        complaint.department_id = department_id
        complaint.status = status
        complaint.resolved_at = resolved_at
        complaint.reopen_count = 0
        complaint.floor_id = floor_id
        db.query(ComplaintStatusHistory).filter(
            ComplaintStatusHistory.complaint_id == complaint.id
        ).delete(synchronize_session=False)
    return complaint


def main() -> None:
    parser = argparse.ArgumentParser(description="Seed/reset E2E test fixtures safely.")
    parser.add_argument(
        "--allow-shared",
        action="store_true",
        help="Allow running against a non-disposable DB (touches only E2E-scoped records).",
    )
    args = parser.parse_args()

    is_disposable_sqlite = settings.DATABASE_URL.startswith("sqlite") and "e2e" in settings.DATABASE_URL
    if not is_disposable_sqlite and not args.allow_shared:
        sys.exit(
            "Refusing to seed: DATABASE_URL must be the disposable e2e SQLite file "
            "(pass --allow-shared to reset only E2E-scoped records on a persistent/staging DB)."
        )

    db = SessionLocal()
    try:
        departments = {d.name: d for d in db.query(Department).all()}
        missing = {"IT Services", "Hostel"} - departments.keys()
        if missing:
            sys.exit(f"Run app.scripts.seed_departments first; missing: {sorted(missing)}")

        hostel, _wing, floor = _ensure_e2e_location(db)

        now = datetime.now(timezone.utc)
        users: dict[str, User] = {}
        for key, (name, email, role, department) in ACCOUNTS.items():
            dept_id = departments[department].id if department else None
            user = db.query(User).filter(User.email == email).first()
            if user is None:
                user = User(
                    name=name,
                    email=email,
                    role=role,
                    password_hash=get_password_hash(TEST_PASSWORD),
                    is_active=True,
                    email_verified=True,
                    email_verified_at=now,
                    department_id=dept_id,
                )
                db.add(user)
            else:
                user.name = name
                user.role = role
                user.password_hash = get_password_hash(TEST_PASSWORD)
                user.is_active = True
                user.email_verified = True
                user.email_verified_at = user.email_verified_at or now
                user.department_id = dept_id
            users[key] = user
        db.flush()

        # Reset hostel assignments only for the two E2E Hostel wardens.
        db.query(StaffHostelAssignment).filter(
            StaffHostelAssignment.user_id.in_([users["warden"].id, users["new_warden"].id])
        ).delete(synchronize_session=False)
        db.add(
            StaffHostelAssignment(
                user_id=users["warden"].id, hostel_id=hostel.id, assigned_by_id=users["admin"].id
            )
        )

        # Reset residence declaration only for the E2E test student.
        db.query(StudentResidence).filter(
            StudentResidence.student_id == users["student"].id
        ).delete(synchronize_session=False)

        it = departments["IT Services"]
        hostel_dept = departments["Hostel"]
        canonical_titles = {OPEN_TITLE, RESOLVED_TITLE, HOSTEL_TITLE}
        extra_ids = [
            row[0]
            for row in db.query(Complaint.id)
            .filter(
                Complaint.created_by_id == users["student"].id,
                Complaint.title.notin_(canonical_titles),
            )
            .all()
        ]
        if extra_ids:
            inspector = inspect(db.get_bind())
            for model in (
                ComplaintComment,
                ComplaintFeedback,
                ComplaintStatusHistory,
                ComplaintPublicationAudit,
                ComplaintHMCAudience,
            ):
                if inspector.has_table(model.__tablename__):
                    db.query(model).filter(model.complaint_id.in_(extra_ids)).delete(
                        synchronize_session=False
                    )
            db.query(Complaint).filter(Complaint.id.in_(extra_ids)).delete(
                synchronize_session=False
            )

        _upsert_complaint(
            db,
            title=OPEN_TITLE,
            description=OPEN_DESCRIPTION,
            department_id=it.id,
            created_by_id=users["student"].id,
            status="submitted",
        )
        _upsert_complaint(
            db,
            title=RESOLVED_TITLE,
            description=RESOLVED_DESCRIPTION,
            department_id=it.id,
            created_by_id=users["student"].id,
            status="resolved",
            resolved_at=now,
        )
        _upsert_complaint(
            db,
            title=HOSTEL_TITLE,
            description=HOSTEL_DESCRIPTION,
            department_id=hostel_dept.id,
            created_by_id=users["student"].id,
            status="submitted",
            floor_id=floor.id,
        )

        db.commit()
        print(f"Seeded e2e data: {len(users)} accounts, 1 hostel, 3 complaints.")
    finally:
        db.close()


if __name__ == "__main__":
    main()
