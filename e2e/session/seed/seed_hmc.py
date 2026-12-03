"""HMC group data for the browser tests (hmc-sidebar.spec.ts). DISPOSABLE e2e SQLite only.

Adds part of the real OHM structure (wings A-D, Floor 2) next to the existing
E2E Hostel, two canonical HMC groups (Wings A-B and C-D on Floor 2) and four
students. Residences are set here directly because the test is about what a
verified (or pending) resident sees; production residences are only ever
verified by Hostel staff, and scripts/init_hmc_groups.py never touches them.
Runs after seed_session.py; it does not change any earlier seeded row.
"""
import os
import sys
from datetime import datetime, timezone

sys.path.insert(0, os.path.dirname(__file__))
import seed_base  # noqa: E402  (same password variable)

from app.core.config import settings  # noqa: E402
from app.core.security import get_password_hash  # noqa: E402
from app.db.session import SessionLocal  # noqa: E402
from app.models.hmc_group import HMCGroup, HMCGroupFloor  # noqa: E402
from app.models.hmc_group_moderator import HMCGroupModerator  # noqa: E402
from app.models.staff_hostel_assignment import StaffHostelAssignment  # noqa: E402
from app.models.hostel import Hostel  # noqa: E402
from app.models.hostel_floor import HostelFloor  # noqa: E402
from app.models.hostel_wing import HostelWing  # noqa: E402
from app.models.student_residence import StudentResidence  # noqa: E402
from app.models.user import User  # noqa: E402

assert settings.DATABASE_URL.startswith("sqlite:///") and "/.e2e-data/e2e" in settings.DATABASE_URL, "disposable DB only"

db = SessionLocal()
now = datetime.now(timezone.utc)
pw = get_password_hash(seed_base.TEST_PASSWORD)
warden = db.query(User).filter(User.email == "e2e.warden@dau.ac.in").one()

ohm = Hostel(code="OHM", name="Old Hostel for Men", is_active=True)
db.add(ohm); db.flush()
floors = {}
for letter in "ABCD":
    wing = HostelWing(hostel_id=ohm.id, code=f"OHM-{letter}", name=f"Wing {letter}", is_active=True)
    db.add(wing); db.flush()
    floor = HostelFloor(wing_id=wing.id, code="2", name="Floor 2", is_active=True)
    db.add(floor); db.flush()
    floors[letter] = floor
groups = {}
for pair in ("AB", "CD"):
    group = HMCGroup(name=f"Old Hostel for Men Floor 2 HMC Wings {pair[0]}-{pair[1]}", hostel_id=ohm.id,
                     floor_code="2", is_active=True)
    db.add(group); db.flush()
    db.add_all([HMCGroupFloor(hmc_group_id=group.id, floor_id=floors[w].id) for w in pair])
    groups[pair] = group

# HMC escalation flow: the warden also supervises OHM; one HMC committee account
# handles Wings A-B Floor 2 (C-D has none, so its complaints go straight to staff).
admin = db.query(User).filter(User.email == "e2e.admin@dau.ac.in").one()
db.add(StaffHostelAssignment(user_id=warden.id, hostel_id=ohm.id, assigned_by_id=admin.id))
hmc_account = User(name="HMC OHM A-B Floor 2", email="e2e.hmc.committee.ab2@dau.ac.in", role="hmc",
                   password_hash=pw, is_active=True, email_verified=True, email_verified_at=now)
db.add(hmc_account); db.flush()
db.add(HMCGroupModerator(hmc_group_id=groups["AB"].id, user_id=hmc_account.id, assigned_by_user_id=warden.id))

students = {
    "e2e.hmc.a2@dau.ac.in": ("HMC Resident A2", "A", "verified"),
    "e2e.hmc.b2@dau.ac.in": ("HMC Resident B2", "B", "verified"),
    "e2e.hmc.c2@dau.ac.in": ("HMC Resident C2", "C", "verified"),
    "e2e.hmc.pending@dau.ac.in": ("HMC Pending Resident", "A", "pending"),
}
for email, (name, letter, status) in students.items():
    user = User(name=name, email=email, role="student", password_hash=pw, is_active=True,
                email_verified=True, email_verified_at=now)
    db.add(user); db.flush()
    verified = status == "verified"
    db.add(StudentResidence(student_id=user.id, floor_id=floors[letter].id, status=status,
                            verified_by_id=warden.id if verified else None, verified_at=now if verified else None))
db.commit()
print("hmc seed: OHM wings A-D floor 2, 2 groups, 4 students, 1 HMC committee account (A-B)")
db.close()
