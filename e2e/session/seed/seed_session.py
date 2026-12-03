"""Session-suite seed for the DISPOSABLE e2e SQLite database only.

Runs PR #121's seed (seed_base.py: refuses any DATABASE_URL that is not an e2e
SQLite file), then adds a second student, an inactive Hostel staff account and a
located Hostel complaint. All accounts use E2E_PASSWORD (default
'E2e-Only-Passw0rd!'), the same variable the TypeScript tests read.
"""
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from datetime import datetime, timezone
import seed_base
from app.core.config import settings
from app.core.security import get_password_hash
from app.db.session import SessionLocal
from app.models.complaint import Complaint
from app.models.department import Department
from app.models.hostel_floor import HostelFloor
from app.models.user import User

seed_base.main()
db = SessionLocal()
now = datetime.now(timezone.utc)
pw = get_password_hash(seed_base.TEST_PASSWORD)
deps = {d.name: d for d in db.query(Department).all()}
s2 = User(name="E2E Student Two", email="e2e.student2@dau.ac.in", role="student", password_hash=pw,
          is_active=True, email_verified=True, email_verified_at=now)
inactive = User(name="E2E Inactive Warden", email="e2e.inactive.warden@dau.ac.in", role="staff", password_hash=pw,
                is_active=False, email_verified=True, email_verified_at=now, department_id=deps["Hostel"].id)
db.add_all([s2, inactive]); db.flush()
floor = db.query(HostelFloor).first()
student = db.query(User).filter(User.email == "e2e.student@dau.ac.in").one()
db.add(Complaint(title="Geyser broken on E2E floor", description="The geyser on E2E Hostel floor 1 gives no hot water.",
                 department_id=deps["Hostel"].id, created_by_id=student.id, status="submitted",
                 floor_id=floor.id, hostel="E2E Hostel", wing="Wing A", floor="Floor 1"))
db.commit(); print("audit extras seeded"); db.close()
