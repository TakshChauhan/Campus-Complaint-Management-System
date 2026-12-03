"""Tests for S5-03: Complaint Rejection backend (lifecycle, scope, atomicity, and metrics).

Handover implementation by Shrey on behalf of Dhaval.
"""

from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.core.security import create_access_token
from app.models.complaint import Complaint
from app.models.complaint_status_history import ComplaintStatusHistory
from app.models.hostel import Hostel
from app.models.hostel_floor import HostelFloor
from app.models.hostel_wing import HostelWing
from app.models.staff_hostel_assignment import StaffHostelAssignment
from app.models.user import User


def _auth_headers(user: User) -> dict:
    token = create_access_token(
        subject=str(user.id),
        claims={"role": user.role, "email": user.email},
    )
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture
def reject_world(db: Session, seeded_departments: dict):
    hostel_dept = seeded_departments["hostel"]
    it_dept = seeded_departments["it"]
    library_dept = seeded_departments["library"]

    hostel_a = Hostel(code="RHA", name="Reject Hostel A", is_active=True)
    hostel_b = Hostel(code="RHB", name="Reject Hostel B", is_active=True)
    db.add_all([hostel_a, hostel_b])
    db.flush()

    wing_a = HostelWing(hostel_id=hostel_a.id, code="RWA", name="Wing A", is_active=True)
    wing_b = HostelWing(hostel_id=hostel_b.id, code="RWB", name="Wing B", is_active=True)
    db.add_all([wing_a, wing_b])
    db.flush()

    floor_a = HostelFloor(wing_id=wing_a.id, code="RFA1", name="Floor 1", is_active=True)
    floor_b = HostelFloor(wing_id=wing_b.id, code="RFB1", name="Floor 1", is_active=True)
    db.add_all([floor_a, floor_b])
    db.flush()

    admin = User(name="Admin User", email="admin.reject@campus.edu", role="admin", is_active=True)
    student = User(name="Student Owner", email="owner.reject@student.campus.edu", role="student", is_active=True)
    other_student = User(name="Other Student", email="other.reject@student.campus.edu", role="student", is_active=True)

    it_staff = User(
        name="IT Staff",
        email="it.reject@campus.edu",
        role="staff",
        department_id=it_dept.id,
        is_active=True,
    )
    lib_staff = User(
        name="Library Staff",
        email="lib.reject@campus.edu",
        role="staff",
        department_id=library_dept.id,
        is_active=True,
    )
    no_dept_staff = User(
        name="Unassigned Dept Staff",
        email="nodept.reject@campus.edu",
        role="staff",
        department_id=None,
        is_active=True,
    )
    hostel_staff_a = User(
        name="Hostel Staff A",
        email="ha.reject@campus.edu",
        role="staff",
        department_id=hostel_dept.id,
        is_active=True,
    )
    hostel_staff_b = User(
        name="Hostel Staff B",
        email="hb.reject@campus.edu",
        role="staff",
        department_id=hostel_dept.id,
        is_active=True,
    )
    hostel_staff_none = User(
        name="Hostel Staff None",
        email="hnone.reject@campus.edu",
        role="staff",
        department_id=hostel_dept.id,
        is_active=True,
    )

    db.add_all(
        [
            admin,
            student,
            other_student,
            it_staff,
            lib_staff,
            no_dept_staff,
            hostel_staff_a,
            hostel_staff_b,
            hostel_staff_none,
        ]
    )
    db.flush()

    db.add_all(
        [
            StaffHostelAssignment(user_id=hostel_staff_a.id, hostel_id=hostel_a.id, assigned_by_id=admin.id),
            StaffHostelAssignment(user_id=hostel_staff_b.id, hostel_id=hostel_b.id, assigned_by_id=admin.id),
        ]
    )
    db.commit()

    return {
        "departments": {"hostel": hostel_dept, "it": it_dept, "library": library_dept},
        "hostels": {"a": hostel_a, "b": hostel_b},
        "floors": {"a": floor_a, "b": floor_b},
        "users": {
            "admin": admin,
            "student": student,
            "other_student": other_student,
            "it_staff": it_staff,
            "lib_staff": lib_staff,
            "no_dept_staff": no_dept_staff,
            "hostel_staff_a": hostel_staff_a,
            "hostel_staff_b": hostel_staff_b,
            "hostel_staff_none": hostel_staff_none,
        },
    }


def _create_complaint(
    db: Session,
    *,
    department_id: int,
    created_by_id: int,
    status_value: str = "submitted",
    floor_id: int | None = None,
    hostel_text: str | None = None,
    is_public: bool = False,
    publication_status: str = "private",
    visibility_scope: str = "private",
    reopen_count: int = 0,
    hours_ago: int = 12,
    resolved_hours_ago: int | None = None,
) -> Complaint:
    now = datetime.now(timezone.utc)
    created_at = now - timedelta(hours=hours_ago)
    resolved_at = now - timedelta(hours=resolved_hours_ago) if resolved_hours_ago is not None else None
    complaint = Complaint(
        title="Sample reject complaint",
        description="Detailed description for rejection test case.",
        department_id=department_id,
        created_by_id=created_by_id,
        floor_id=floor_id,
        hostel=hostel_text,
        status=status_value,
        is_public=is_public,
        publication_status=publication_status,
        visibility_scope=visibility_scope,
        reopen_count=reopen_count,
        created_at=created_at,
        updated_at=created_at,
        resolved_at=resolved_at,
    )
    db.add(complaint)
    db.commit()
    db.refresh(complaint)
    return complaint


# ---------------------------------------------------------------------------
# 1. Valid Rejection Transitions & Atomic History
# ---------------------------------------------------------------------------


@pytest.mark.parametrize("initial_status", ["submitted", "in_progress", "reopened"])
def test_staff_can_reject_from_permitted_statuses_with_atomic_history(
    client: TestClient, db: Session, reject_world: dict, initial_status: str
):
    """Staff can reject submitted, in_progress, and reopened complaints; history and fields update atomically."""
    it_staff = reject_world["users"]["it_staff"]
    student = reject_world["users"]["student"]
    it_dept = reject_world["departments"]["it"]

    complaint = _create_complaint(
        db,
        department_id=it_dept.id,
        created_by_id=student.id,
        status_value=initial_status,
        reopen_count=1 if initial_status == "reopened" else 0,
    )

    reason = "  Duplicate report without actionable scope.  "
    resp = client.patch(
        f"/api/v1/staff/complaints/{complaint.id}/status",
        json={"status": "rejected", "remark": reason},
        headers=_auth_headers(it_staff),
    )

    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["status"] == "rejected"
    assert body["resolved_at"] is None
    assert body["reopen_count"] == (1 if initial_status == "reopened" else 0)

    db.refresh(complaint)
    assert complaint.status == "rejected"
    assert complaint.resolved_at is None

    history = (
        db.query(ComplaintStatusHistory)
        .filter(ComplaintStatusHistory.complaint_id == complaint.id)
        .all()
    )
    assert len(history) == 1
    assert history[0].from_status == initial_status
    assert history[0].to_status == "rejected"
    assert history[0].actor_id == it_staff.id
    assert history[0].remark == reason.strip()


# ---------------------------------------------------------------------------
# 2. Invalid Status Transitions & Terminal Rejection State
# ---------------------------------------------------------------------------


def test_cannot_reject_already_resolved_complaint(client: TestClient, db: Session, reject_world: dict):
    """resolved -> rejected is refused with 409 and leaves complaint resolved."""
    it_staff = reject_world["users"]["it_staff"]
    student = reject_world["users"]["student"]
    it_dept = reject_world["departments"]["it"]

    complaint = _create_complaint(
        db,
        department_id=it_dept.id,
        created_by_id=student.id,
        status_value="resolved",
        hours_ago=24,
        resolved_hours_ago=2,
    )

    resp = client.patch(
        f"/api/v1/staff/complaints/{complaint.id}/status",
        json={"status": "rejected", "remark": "Too late to reject."},
        headers=_auth_headers(it_staff),
    )

    assert resp.status_code == 409
    assert "invalid status transition" in resp.json()["detail"].lower()

    db.refresh(complaint)
    assert complaint.status == "resolved"
    assert complaint.resolved_at is not None
    assert db.query(ComplaintStatusHistory).filter_by(complaint_id=complaint.id).count() == 0


@pytest.mark.parametrize("target_status", ["in_progress", "resolved", "rejected"])
def test_rejected_complaint_is_terminal_for_staff_transitions(
    client: TestClient, db: Session, reject_world: dict, target_status: str
):
    """Once rejected, staff cannot move the complaint to any status."""
    it_staff = reject_world["users"]["it_staff"]
    student = reject_world["users"]["student"]
    it_dept = reject_world["departments"]["it"]

    complaint = _create_complaint(
        db,
        department_id=it_dept.id,
        created_by_id=student.id,
        status_value="rejected",
    )

    resp = client.patch(
        f"/api/v1/staff/complaints/{complaint.id}/status",
        json={"status": target_status, "remark": "Trying to resume rejected complaint."},
        headers=_auth_headers(it_staff),
    )

    assert resp.status_code == 409
    assert "invalid status transition" in resp.json()["detail"].lower()
    db.refresh(complaint)
    assert complaint.status == "rejected"


def test_student_cannot_reopen_rejected_complaint(client: TestClient, db: Session, reject_world: dict):
    """Rejected complaints cannot be reopened by students; preserves 'only resolved' 409 error."""
    it_staff = reject_world["users"]["it_staff"]
    student = reject_world["users"]["student"]
    it_dept = reject_world["departments"]["it"]

    complaint = _create_complaint(
        db,
        department_id=it_dept.id,
        created_by_id=student.id,
        status_value="submitted",
    )

    rej = client.patch(
        f"/api/v1/staff/complaints/{complaint.id}/status",
        json={"status": "rejected", "remark": "Not a campus IT issue."},
        headers=_auth_headers(it_staff),
    )
    assert rej.status_code == 200

    reopen_resp = client.post(
        f"/api/v1/complaints/{complaint.id}/reopen",
        json={"remark": "Please reconsider."},
        headers=_auth_headers(student),
    )

    assert reopen_resp.status_code == 409
    assert "only resolved complaints can be reopened" in reopen_resp.json()["detail"].lower()
    assert "rejected" in reopen_resp.json()["detail"].lower()

    db.refresh(complaint)
    assert complaint.status == "rejected"
    assert complaint.reopen_count == 0


# ---------------------------------------------------------------------------
# 3. Missing / Invalid Rejection Reasons
# ---------------------------------------------------------------------------


@pytest.mark.parametrize(
    "payload",
    [
        {"status": "rejected"},
        {"status": "rejected", "remark": None},
        {"status": "rejected", "remark": ""},
        {"status": "rejected", "remark": "   "},
        {"status": "rejected", "remark": "\n\t  "},
        {"status": "rejected", "remark": "x" * 2001},
        {"status": "rejected", "remark": "Valid reason", "extra_field": "nope"},
    ],
)
def test_missing_blank_or_invalid_rejection_reason_returns_422(
    client: TestClient, db: Session, reject_world: dict, payload: dict
):
    """Missing, blank, whitespace-only, over-length, or extra-key rejection payloads return 422."""
    it_staff = reject_world["users"]["it_staff"]
    student = reject_world["users"]["student"]
    it_dept = reject_world["departments"]["it"]

    complaint = _create_complaint(
        db,
        department_id=it_dept.id,
        created_by_id=student.id,
        status_value="submitted",
    )

    resp = client.patch(
        f"/api/v1/staff/complaints/{complaint.id}/status",
        json=payload,
        headers=_auth_headers(it_staff),
    )

    assert resp.status_code == 422
    if isinstance(payload.get("remark"), str) and not payload["remark"].strip():
        assert "reason is required to reject" in str(resp.json()["detail"]).lower()

    db.refresh(complaint)
    assert complaint.status == "submitted"
    assert db.query(ComplaintStatusHistory).filter_by(complaint_id=complaint.id).count() == 0


# ---------------------------------------------------------------------------
# 4. Authorization & Hostel Scope Enforcement
# ---------------------------------------------------------------------------


def test_reject_authorization_anonymous_student_admin_and_unassigned_staff(
    client: TestClient, db: Session, reject_world: dict
):
    """Anonymous gets 401; student, admin, and staff without department get 403."""
    student = reject_world["users"]["student"]
    other_student = reject_world["users"]["other_student"]
    admin = reject_world["users"]["admin"]
    no_dept_staff = reject_world["users"]["no_dept_staff"]
    it_dept = reject_world["departments"]["it"]

    complaint = _create_complaint(
        db,
        department_id=it_dept.id,
        created_by_id=student.id,
        status_value="submitted",
    )

    url = f"/api/v1/staff/complaints/{complaint.id}/status"
    body = {"status": "rejected", "remark": "Attempting unauthorized reject."}

    assert client.patch(url, json=body).status_code == 401
    assert client.patch(url, json=body, headers=_auth_headers(student)).status_code == 403
    assert client.patch(url, json=body, headers=_auth_headers(other_student)).status_code == 403
    # Admin access follows existing §6.9 policy: admin is read-only on complaint status updates
    assert client.patch(url, json=body, headers=_auth_headers(admin)).status_code == 403
    assert client.patch(url, json=body, headers=_auth_headers(no_dept_staff)).status_code == 403

    db.refresh(complaint)
    assert complaint.status == "submitted"
    assert db.query(ComplaintStatusHistory).filter_by(complaint_id=complaint.id).count() == 0


def test_reject_out_of_department_and_out_of_hostel_scope_return_404(
    client: TestClient, db: Session, reject_world: dict
):
    """Other-department staff, other-hostel staff, unassigned hostel staff, and legacy text fail closed with 404."""
    student = reject_world["users"]["student"]
    it_staff = reject_world["users"]["it_staff"]
    lib_staff = reject_world["users"]["lib_staff"]
    hostel_staff_a = reject_world["users"]["hostel_staff_a"]
    hostel_staff_b = reject_world["users"]["hostel_staff_b"]
    hostel_staff_none = reject_world["users"]["hostel_staff_none"]

    hostel_dept = reject_world["departments"]["hostel"]
    it_dept = reject_world["departments"]["it"]
    floor_a = reject_world["floors"]["a"]

    comp_hostel_a = _create_complaint(
        db,
        department_id=hostel_dept.id,
        created_by_id=student.id,
        floor_id=floor_a.id,
        status_value="submitted",
    )
    comp_legacy_unknown = _create_complaint(
        db,
        department_id=hostel_dept.id,
        created_by_id=student.id,
        floor_id=None,
        hostel_text="Nonexistent Legacy Hostel",
        status_value="submitted",
    )
    comp_it_hostel_loc = _create_complaint(
        db,
        department_id=it_dept.id,
        created_by_id=student.id,
        floor_id=floor_a.id,
        status_value="submitted",
    )

    body = {"status": "rejected", "remark": "Out-of-scope check."}

    # Other department staff cannot reject hostel complaint
    assert client.patch(f"/api/v1/staff/complaints/{comp_hostel_a.id}/status", json=body, headers=_auth_headers(lib_staff)).status_code == 404
    # Out-of-hostel staff gets 404
    assert client.patch(f"/api/v1/staff/complaints/{comp_hostel_a.id}/status", json=body, headers=_auth_headers(hostel_staff_b)).status_code == 404
    # Hostel staff with no assigned hostels gets 404
    assert client.patch(f"/api/v1/staff/complaints/{comp_hostel_a.id}/status", json=body, headers=_auth_headers(hostel_staff_none)).status_code == 404
    # Unverified legacy text fails closed with 404
    assert client.patch(f"/api/v1/staff/complaints/{comp_legacy_unknown.id}/status", json=body, headers=_auth_headers(hostel_staff_a)).status_code == 404
    # Hostel staff cannot reject IT complaint even if located in Hostel A
    assert client.patch(f"/api/v1/staff/complaints/{comp_it_hostel_loc.id}/status", json=body, headers=_auth_headers(hostel_staff_a)).status_code == 404

    # In-scope Hostel staff A succeeds on comp_hostel_a
    ok_hostel = client.patch(
        f"/api/v1/staff/complaints/{comp_hostel_a.id}/status",
        json={"status": "rejected", "remark": "Duplicate hostel ticket."},
        headers=_auth_headers(hostel_staff_a),
    )
    assert ok_hostel.status_code == 200
    assert ok_hostel.json()["status"] == "rejected"

    # IT staff succeeds on IT complaint located in Hostel A
    ok_it = client.patch(
        f"/api/v1/staff/complaints/{comp_it_hostel_loc.id}/status",
        json={"status": "rejected", "remark": "Handled externally."},
        headers=_auth_headers(it_staff),
    )
    assert ok_it.status_code == 200
    assert ok_it.json()["status"] == "rejected"


# ---------------------------------------------------------------------------
# 5. Atomic Rollback Safety
# ---------------------------------------------------------------------------


def test_reject_rolls_back_status_and_history_on_commit_failure(
    db: Session, reject_world: dict, monkeypatch
):
    """If persistence fails during commit, neither complaint status nor history is committed."""
    from app.schemas.staff import StaffComplaintStatusUpdate
    from app.services.complaint_lifecycle_service import update_department_complaint_status

    it_staff = reject_world["users"]["it_staff"]
    student = reject_world["users"]["student"]
    it_dept = reject_world["departments"]["it"]

    complaint = _create_complaint(
        db,
        department_id=it_dept.id,
        created_by_id=student.id,
        status_value="submitted",
    )

    tx_db = Session(bind=db.connection(), join_transaction_mode="create_savepoint")
    monkeypatch.setattr(tx_db, "commit", lambda: (_ for _ in ()).throw(RuntimeError("simulated db commit failure")))

    payload = StaffComplaintStatusUpdate(status="rejected", remark="Atomic failure test.")
    with pytest.raises(RuntimeError, match="simulated db commit failure"):
        update_department_complaint_status(tx_db, it_staff, complaint.id, payload)

    tx_db.close()
    db.expire_all()
    refreshed = db.query(Complaint).filter(Complaint.id == complaint.id).first()
    assert refreshed is not None
    assert refreshed.status == "submitted"
    assert db.query(ComplaintStatusHistory).filter_by(complaint_id=complaint.id).count() == 0


def test_reject_aborts_atomically_on_concurrent_status_change(
    db: Session, reject_world: dict, monkeypatch
):
    """A concurrent transition to resolved causes rejection to fail with 409 and write no history."""
    from fastapi import HTTPException
    from sqlalchemy import update
    from app.schemas.staff import StaffComplaintStatusUpdate
    from app.services.complaint_lifecycle_service import update_department_complaint_status

    it_staff = reject_world["users"]["it_staff"]
    student = reject_world["users"]["student"]
    it_dept = reject_world["departments"]["it"]

    complaint = _create_complaint(
        db,
        department_id=it_dept.id,
        created_by_id=student.id,
        status_value="in_progress",
    )

    race_db = Session(bind=db.connection(), join_transaction_mode="create_savepoint")
    original_execute = race_db.execute
    injected = False

    def simulate_competing_write(statement, *args, **kwargs):
        nonlocal injected
        if getattr(statement, "is_update", False) and not injected:
            injected = True
            db.execute(
                update(Complaint)
                .where(Complaint.id == complaint.id)
                .values(status="resolved", resolved_at=datetime.now(timezone.utc))
                .execution_options(synchronize_session=False)
            )
        return original_execute(statement, *args, **kwargs)

    monkeypatch.setattr(race_db, "execute", simulate_competing_write)

    payload = StaffComplaintStatusUpdate(status="rejected", remark="Concurrent race test.")
    with pytest.raises(HTTPException) as exc_info:
        update_department_complaint_status(race_db, it_staff, complaint.id, payload)

    assert injected
    assert exc_info.value.status_code == 409
    race_db.close()

    db.expire_all()
    refreshed = db.query(Complaint).filter(Complaint.id == complaint.id).first()
    assert refreshed is not None
    assert refreshed.status == "in_progress"
    assert db.query(ComplaintStatusHistory).filter_by(complaint_id=complaint.id).count() == 0


# ---------------------------------------------------------------------------
# 6. Admin Metrics Exclusion, Summary Counts, Coverage Gaps & Status Filters
# ---------------------------------------------------------------------------


def test_metrics_exclude_rejected_complaints_from_resolution_time_and_count_status(
    client: TestClient, db: Session, reject_world: dict
):
    """Rejected complaints appear in summary status_counts['rejected'] and are excluded from resolution metrics."""
    admin = reject_world["users"]["admin"]
    student = reject_world["users"]["student"]
    it_staff = reject_world["users"]["it_staff"]
    it_dept = reject_world["departments"]["it"]
    hostel_dept = reject_world["departments"]["hostel"]
    floor_a = reject_world["floors"]["a"]

    # 1. One resolved complaint taking 24 hours
    _create_complaint(
        db,
        department_id=it_dept.id,
        created_by_id=student.id,
        status_value="resolved",
        hours_ago=30,
        resolved_hours_ago=6,
    )

    # 2. One complaint rejected via API (must have resolved_at=None)
    comp_to_reject = _create_complaint(
        db,
        department_id=it_dept.id,
        created_by_id=student.id,
        status_value="in_progress",
        hours_ago=10,
    )
    rej_resp = client.patch(
        f"/api/v1/staff/complaints/{comp_to_reject.id}/status",
        json={"status": "rejected", "remark": "Invalid duplicate complaint."},
        headers=_auth_headers(it_staff),
    )
    assert rej_resp.status_code == 200

    # 3. Defense-in-depth: a legacy/anomalous DB row marked rejected that still had resolved_at set
    _create_complaint(
        db,
        department_id=hostel_dept.id,
        created_by_id=student.id,
        floor_id=floor_a.id,
        status_value="rejected",
        hours_ago=200,
        resolved_hours_ago=1,
    )

    admin_hdr = _auth_headers(admin)

    # Summary includes rejected in total and status_counts, but resolution_metrics excludes both rejected rows
    summary_resp = client.get("/api/v1/admin/metrics/summary", headers=admin_hdr)
    assert summary_resp.status_code == 200
    summary = summary_resp.json()
    assert summary["total_complaints"] == 3
    status_map = {item["status"]: item["count"] for item in summary["status_counts"]}
    assert status_map == {
        "submitted": 0,
        "in_progress": 0,
        "resolved": 1,
        "reopened": 0,
        "rejected": 2,
    }
    assert summary["resolution_metrics"]["resolved_count"] == 1
    assert summary["resolution_metrics"]["average_resolution_hours"] == 24.0

    # Rolling resolution metrics endpoint excludes rejected complaints
    res_resp = client.get("/api/v1/admin/metrics/resolution", headers=admin_hdr)
    assert res_resp.status_code == 200
    assert res_resp.json()["resolved_count"] == 1
    assert res_resp.json()["average_resolution_hours"] == 24.0

    # Hostel resolution metrics endpoint also excludes rejected complaint with resolved_at set
    hostel_res_resp = client.get("/api/v1/admin/metrics/resolution/by-hostel", headers=admin_hdr)
    assert hostel_res_resp.status_code == 200
    hostel_a_metrics = next(
        h for h in hostel_res_resp.json()["hostels"] if h["hostel_id"] == reject_world["hostels"]["a"].id
    )
    assert hostel_a_metrics["resolved_count"] == 0
    assert hostel_a_metrics["average_resolution_hours"] is None


def test_coverage_gaps_exclude_rejected_and_status_filters_accept_rejected(
    client: TestClient, db: Session, reject_world: dict
):
    """Rejected complaints do not count as open coverage gaps, and queue/admin/feed status filters accept 'rejected'."""
    admin = reject_world["users"]["admin"]
    student = reject_world["users"]["student"]
    it_staff = reject_world["users"]["it_staff"]
    it_dept = reject_world["departments"]["it"]
    hostel_dept = reject_world["departments"]["hostel"]

    # Unstaffed Hostel B has one rejected complaint -> must NOT appear in coverage gaps
    _create_complaint(
        db,
        department_id=hostel_dept.id,
        created_by_id=student.id,
        floor_id=reject_world["floors"]["b"].id,
        status_value="rejected",
    )
    gaps_resp = client.get("/api/v1/admin/coverage-gaps", headers=_auth_headers(admin))
    assert gaps_resp.status_code == 200
    assert gaps_resp.json() == []

    # Public published rejected complaint in IT dept + private rejected complaint in IT dept
    pub_rej = _create_complaint(
        db,
        department_id=it_dept.id,
        created_by_id=student.id,
        status_value="rejected",
        is_public=True,
        publication_status="published",
        visibility_scope="department_public",
    )

    staff_queue = client.get("/api/v1/staff/complaints?status=rejected", headers=_auth_headers(it_staff))
    assert staff_queue.status_code == 200
    assert [item["id"] for item in staff_queue.json()] == [pub_rej.id]

    admin_list = client.get("/api/v1/admin/complaints?status=rejected", headers=_auth_headers(admin))
    assert admin_list.status_code == 200
    assert len(admin_list.json()) == 2

    dept_feed = client.get(f"/api/v1/feeds/departments/{it_dept.id}?status=rejected", headers=_auth_headers(student))
    assert dept_feed.status_code == 200
    assert [item["id"] for item in dept_feed.json()] == [pub_rej.id]
