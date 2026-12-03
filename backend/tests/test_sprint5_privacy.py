"""Sprint 5 privacy and role regression matrix (S5-07).

Coverage is explicitly split into verifiable layers:
1. Confirmed integrated behaviour on ``origin/main``:
   - Core 9-role authorization across student, history, staff, admin and profile endpoints.
   - Reject transition (S5-03) authorization across all 9 roles.
   - Public feed and duplicate-suggestion non-leakage (even with seeded comments and feedback rows).
   - Legacy hostel text fail-closed guarantees, canonical HMC group feed isolation, HMC role/escalation boundaries, and signup-code admin privacy.
2. Feature-gated 9-role matrix tests for Sprint 5 endpoints currently pending merge on ``main``:
   - Comments GET/POST (PR #115, API contract 7.16)
   - Feedback GET/POST (PR #163, API contract 7.17)
   Each pending group runs automatically once the corresponding route exists on ``main``
   and skips with an explicit integration blocker reason otherwise.
"""

from datetime import datetime, timezone
from typing import Any, get_args

import pytest
from fastapi.openapi.utils import get_openapi
from sqlalchemy.orm import Session

from app.core.security import create_access_token, get_password_hash
from app.main import app
from app.models.complaint import Complaint
from app.models.complaint_comment import ComplaintComment
from app.models.complaint_feedback import ComplaintFeedback
from app.models.hmc_group import HMCGroup, HMCGroupFloor
from app.models.hmc_group_moderator import HMCGroupModerator
from app.models.hostel import Hostel
from app.models.hostel_floor import HostelFloor
from app.models.hostel_wing import HostelWing
from app.models.staff_hostel_assignment import StaffHostelAssignment
from app.models.student_residence import StudentResidence
from app.models.user import User
from app.schemas.staff import StaffUpdateStatus


LEAK_MARKER = "CONFIDENTIAL_PRIVACY_MARKER_9412"
COMMENT_SECRET = "INTERNAL_COMMENT_SECRET_7731"
FEEDBACK_SECRET = "PRIVATE_FEEDBACK_SECRET_8824"
_DUMMY_PASSWORD_HASH = get_password_hash("Password123!")

FORBIDDEN_FEED_KEYS = {
    "description",
    "created_by_id",
    "reporter_id",
    "reporter_name",
    "reporter_email",
    "student_id",
    "student_name",
    "student_email",
    "comments",
    "comment_count",
    "feedback",
    "rating",
    "feedback_comment",
}

FORBIDDEN_STAFF_IDENTITY_KEYS = {
    "created_by_id",
    "reporter_id",
    "reporter_name",
    "reporter_email",
    "student_id",
    "student_name",
    "student_email",
    "comments",
    "feedback",
    "rating",
}

ALL_ROLES = (
    "anonymous",
    "owner",
    "other_student",
    "same_dept_staff",
    "other_dept_staff",
    "hostel_staff_in",
    "hostel_staff_out",
    "hostel_staff_none",
    "admin",
)


_OPENAPI_PATHS = get_openapi(title=app.title, version=app.version, routes=app.routes).get("paths", {})


def _has_route(path: str, method: str) -> bool:
    operations = _OPENAPI_PATHS.get(path)
    if not isinstance(operations, dict):
        return False
    return method.lower() in operations


def _supports_staff_reject() -> bool:
    return "rejected" in get_args(StaffUpdateStatus)


COMMENTS_IMPLEMENTED = _has_route("/api/v1/complaints/{complaint_id}/comments", "GET") and _has_route(
    "/api/v1/staff/complaints/{complaint_id}/comments", "GET"
)
REJECT_IMPLEMENTED = _supports_staff_reject()
FEEDBACK_IMPLEMENTED = _has_route("/api/v1/complaints/{complaint_id}/feedback", "GET") and _has_route(
    "/api/v1/complaints/{complaint_id}/feedback", "POST"
)


def _auth_headers(user: User | None) -> dict[str, str]:
    if user is None:
        return {}
    token = create_access_token(
        subject=str(user.id),
        claims={"role": user.role, "email": user.email},
    )
    return {"Authorization": f"Bearer {token}"}


def _create_user(
    db: Session,
    *,
    name: str,
    email: str,
    role: str,
    department_id: int | None = None,
) -> User:
    user = User(
        name=name,
        email=email,
        password_hash=_DUMMY_PASSWORD_HASH,
        role=role,
        department_id=department_id,
        is_active=True,
        email_verified=True,
    )
    db.add(user)
    db.flush()
    return user


def _create_complaint(
    db: Session,
    *,
    owner: User,
    department_id: int,
    title: str,
    description: str,
    status: str = "submitted",
    is_public: bool = True,
    visibility_scope: str = "department_public",
    publication_status: str = "published",
    feed_review_status: str = "not_required",
    floor_id: int | None = None,
    hostel: str | None = None,
    wing: str | None = None,
    floor: str | None = None,
    handling_level: str = "staff",
    hmc_group_id: int | None = None,
) -> Complaint:
    complaint = Complaint(
        title=title,
        description=description,
        department_id=department_id,
        created_by_id=owner.id,
        status=status,
        is_public=is_public,
        visibility_scope=visibility_scope,
        publication_status=publication_status,
        feed_review_status=feed_review_status,
        floor_id=floor_id,
        hostel=hostel,
        wing=wing,
        floor=floor,
        handling_level=handling_level,
        hmc_group_id=hmc_group_id,
        resolved_at=datetime.now(timezone.utc) if status == "resolved" else None,
    )
    db.add(complaint)
    db.flush()
    return complaint


def _assert_no_forbidden_keys(payload: Any, forbidden_keys: set[str], marker: str | None = None) -> None:
    if isinstance(payload, dict):
        overlap = forbidden_keys.intersection(payload.keys())
        assert not overlap, f"Unexpected sensitive keys leaked: {sorted(overlap)}"
        for val in payload.values():
            _assert_no_forbidden_keys(val, forbidden_keys, marker)
    elif isinstance(payload, list):
        for item in payload:
            _assert_no_forbidden_keys(item, forbidden_keys, marker)
    elif marker and isinstance(payload, str):
        assert marker not in payload, f"Sensitive marker {marker!r} leaked in payload string"


@pytest.fixture
def privacy_world(db: Session, seeded_departments: dict) -> dict[str, Any]:
    """Seed canonical hostels, 9 distinct role identities, and scoped complaints."""
    it_dept = seeded_departments["it"]
    hostel_dept = seeded_departments["hostel"]
    library_dept = seeded_departments["library"]

    hostel_alpha = Hostel(code="ALPHA", name="Hostel Alpha", is_active=True)
    hostel_beta = Hostel(code="BETA", name="Hostel Beta", is_active=True)
    db.add_all([hostel_alpha, hostel_beta])
    db.flush()

    wing_alpha = HostelWing(hostel_id=hostel_alpha.id, code="ALPHA_W1", name="Wing A1", is_active=True)
    wing_alpha_2 = HostelWing(hostel_id=hostel_alpha.id, code="ALPHA_W2", name="Wing A2", is_active=True)
    wing_beta = HostelWing(hostel_id=hostel_beta.id, code="BETA_W1", name="Wing B1", is_active=True)
    db.add_all([wing_alpha, wing_alpha_2, wing_beta])
    db.flush()

    floor_alpha = HostelFloor(wing_id=wing_alpha.id, code="F1", name="Floor 1", is_active=True)
    floor_alpha_2 = HostelFloor(wing_id=wing_alpha_2.id, code="F2", name="Floor 2", is_active=True)
    floor_beta = HostelFloor(wing_id=wing_beta.id, code="F1", name="Floor 1", is_active=True)
    db.add_all([floor_alpha, floor_alpha_2, floor_beta])
    db.flush()

    hmc_group_alpha = HMCGroup(
        name="Hostel Alpha Floor 1 Wings A1",
        hostel_id=hostel_alpha.id,
        floor_code="F1",
        is_active=True,
    )
    hmc_group_alpha_other = HMCGroup(
        name="Hostel Alpha Floor 2 Wings A2",
        hostel_id=hostel_alpha.id,
        floor_code="F2",
        is_active=True,
    )
    hmc_group_beta = HMCGroup(
        name="Hostel Beta Floor 1 Wings B1",
        hostel_id=hostel_beta.id,
        floor_code="F1",
        is_active=True,
    )
    db.add_all([hmc_group_alpha, hmc_group_alpha_other, hmc_group_beta])
    db.flush()

    db.add_all(
        [
            HMCGroupFloor(hmc_group_id=hmc_group_alpha.id, floor_id=floor_alpha.id),
            HMCGroupFloor(hmc_group_id=hmc_group_alpha_other.id, floor_id=floor_alpha_2.id),
            HMCGroupFloor(hmc_group_id=hmc_group_beta.id, floor_id=floor_beta.id),
        ]
    )

    admin = _create_user(db, name="Chief Admin", email="admin.privacy@campus.edu", role="admin")
    owner = _create_user(db, name="Owner Student PrivacyName", email="owner.privacy@student.campus.edu", role="student")
    other_student = _create_user(
        db, name="Other Student Beta", email="other.privacy@student.campus.edu", role="student"
    )
    unverified_student = _create_user(
        db, name="Unverified Student", email="unverified.privacy@student.campus.edu", role="student"
    )

    same_dept_staff = _create_user(
        db, name="IT Staff Member", email="it.staff@campus.edu", role="staff", department_id=it_dept.id
    )
    other_dept_staff = _create_user(
        db, name="Library Staff Member", email="lib.staff@campus.edu", role="staff", department_id=library_dept.id
    )
    hostel_staff_in = _create_user(
        db, name="Hostel Alpha Staff", email="alpha.staff@campus.edu", role="staff", department_id=hostel_dept.id
    )
    hostel_staff_out = _create_user(
        db, name="Hostel Beta Staff", email="beta.staff@campus.edu", role="staff", department_id=hostel_dept.id
    )
    hostel_staff_none = _create_user(
        db, name="Hostel Unassigned Staff", email="none.staff@campus.edu", role="staff", department_id=hostel_dept.id
    )
    hmc_member = _create_user(
        db, name="HMC Floor 2 Rep", email="hmc.alpha2@campus.edu", role="hmc"
    )

    now = datetime.now(timezone.utc)
    db.add_all(
        [
            StudentResidence(
                student_id=owner.id,
                floor_id=floor_alpha.id,
                status="verified",
                verified_by_id=admin.id,
                verified_at=now,
            ),
            StudentResidence(
                student_id=other_student.id,
                floor_id=floor_beta.id,
                status="verified",
                verified_by_id=admin.id,
                verified_at=now,
            ),
            StaffHostelAssignment(user_id=hostel_staff_in.id, hostel_id=hostel_alpha.id, assigned_by_id=admin.id),
            StaffHostelAssignment(user_id=hostel_staff_out.id, hostel_id=hostel_beta.id, assigned_by_id=admin.id),
            HMCGroupModerator(hmc_group_id=hmc_group_alpha_other.id, user_id=hmc_member.id, assigned_by_user_id=admin.id),
        ]
    )

    hostel_complaint = _create_complaint(
        db,
        owner=owner,
        department_id=hostel_dept.id,
        title="Hostel Alpha Water Leak",
        description=f"Pipe leaking near stairwell ({LEAK_MARKER})",
        status="submitted",
        is_public=True,
        visibility_scope="hmc_group_public",
        publication_status="published",
        feed_review_status="auto_approved",
        floor_id=floor_alpha.id,
        hostel="Hostel Alpha",
        wing="Wing A1",
        floor="Floor 1",
    )

    it_complaint = _create_complaint(
        db,
        owner=owner,
        department_id=it_dept.id,
        title="Campus WiFi Drop Issue",
        description=f"Router disconnecting hourly ({LEAK_MARKER})",
        status="submitted",
        is_public=True,
        visibility_scope="department_public",
        publication_status="published",
        feed_review_status="not_required",
    )

    resolved_hostel_complaint = _create_complaint(
        db,
        owner=owner,
        department_id=hostel_dept.id,
        title="Resolved Hostel Alpha Fan Noise",
        description=f"Ceiling fan repaired ({LEAK_MARKER})",
        status="resolved",
        is_public=True,
        visibility_scope="hmc_group_public",
        publication_status="published",
        feed_review_status="auto_approved",
        floor_id=floor_alpha.id,
        hostel="Hostel Alpha",
        wing="Wing A1",
        floor="Floor 1",
    )

    resolved_it_complaint = _create_complaint(
        db,
        owner=owner,
        department_id=it_dept.id,
        title="Resolved Campus DNS Issue",
        description=f"DNS fixed on portal ({LEAK_MARKER})",
        status="resolved",
        is_public=True,
        visibility_scope="department_public",
        publication_status="published",
        feed_review_status="not_required",
    )

    pending_hmc_complaint = _create_complaint(
        db,
        owner=other_student,
        department_id=hostel_dept.id,
        title="Pending HMC Publication Alpha",
        description=f"Student reporting outside hostel ({LEAK_MARKER})",
        status="submitted",
        is_public=True,
        visibility_scope="hmc_group_public",
        publication_status="pending_review",
        feed_review_status="pending",
        floor_id=floor_alpha.id,
        hostel="Hostel Alpha",
        wing="Wing A1",
        floor="Floor 1",
    )

    legacy_only_hostel_complaint = _create_complaint(
        db,
        owner=owner,
        department_id=hostel_dept.id,
        title="Legacy Hostel Beta Spoof Attempt",
        description=f"Legacy text only pointing to Hostel Beta ({LEAK_MARKER})",
        status="submitted",
        is_public=True,
        visibility_scope="hmc_group_public",
        publication_status="pending_mapping",
        feed_review_status="pending",
        floor_id=None,
        hostel="Hostel Beta",
        wing="Wing B1",
        floor="Floor 1",
    )

    conflicting_legacy_complaint = _create_complaint(
        db,
        owner=owner,
        department_id=hostel_dept.id,
        title="Conflicting Legacy Text vs Canonical Alpha",
        description=f"Canonical floor_id is Alpha, legacy text says Beta ({LEAK_MARKER})",
        status="submitted",
        is_public=False,
        visibility_scope="private",
        publication_status="private",
        feed_review_status="not_required",
        floor_id=floor_alpha.id,
        hostel="Hostel Beta",
        wing="Wing B1",
        floor="Floor 1",
    )

    published_other_group_alpha = _create_complaint(
        db,
        owner=owner,
        department_id=hostel_dept.id,
        title="Hostel Alpha Floor 2 HMC Complaint",
        description=f"Other wing/floor inside Hostel Alpha ({LEAK_MARKER})",
        status="submitted",
        is_public=True,
        visibility_scope="hmc_group_public",
        publication_status="published",
        feed_review_status="auto_approved",
        floor_id=floor_alpha_2.id,
        hostel="Hostel Alpha",
        wing="Wing A2",
        floor="Floor 2",
        handling_level="hmc",
        hmc_group_id=hmc_group_alpha_other.id,
    )

    # Seed ORM comment and feedback rows directly to verify feeds/details never leak them.
    db.add_all(
        [
            ComplaintComment(
                complaint_id=resolved_hostel_complaint.id,
                author_id=owner.id,
                body=f"Hostel comment {COMMENT_SECRET}",
            ),
            ComplaintComment(
                complaint_id=resolved_it_complaint.id,
                author_id=same_dept_staff.id,
                body=f"IT comment {COMMENT_SECRET}",
            ),
            ComplaintFeedback(
                complaint_id=resolved_hostel_complaint.id,
                student_id=owner.id,
                rating=5,
                comment=f"Hostel feedback {FEEDBACK_SECRET}",
            ),
            ComplaintFeedback(
                complaint_id=resolved_it_complaint.id,
                student_id=owner.id,
                rating=4,
                comment=f"IT feedback {FEEDBACK_SECRET}",
            ),
        ]
    )

    db.commit()

    users: dict[str, User | None] = {
        "anonymous": None,
        "owner": owner,
        "other_student": other_student,
        "same_dept_staff": same_dept_staff,
        "other_dept_staff": other_dept_staff,
        "hostel_staff_in": hostel_staff_in,
        "hostel_staff_out": hostel_staff_out,
        "hostel_staff_none": hostel_staff_none,
        "admin": admin,
    }
    headers = {role: _auth_headers(user) for role, user in users.items()}

    return {
        "departments": seeded_departments,
        "hostels": {"alpha": hostel_alpha, "beta": hostel_beta},
        "floors": {"alpha": floor_alpha, "alpha_2": floor_alpha_2, "beta": floor_beta},
        "hmc_groups": {
            "alpha": hmc_group_alpha,
            "alpha_other": hmc_group_alpha_other,
            "beta": hmc_group_beta,
        },
        "users": users,
        "hmc_member": hmc_member,
        "hmc_headers": _auth_headers(hmc_member),
        "unverified_student": unverified_student,
        "unverified_headers": _auth_headers(unverified_student),
        "headers": headers,
        "complaints": {
            "hostel": hostel_complaint,
            "it": it_complaint,
            "resolved_hostel": resolved_hostel_complaint,
            "resolved_it": resolved_it_complaint,
            "pending_hmc": pending_hmc_complaint,
            "legacy_only": legacy_only_hostel_complaint,
            "conflicting_legacy": conflicting_legacy_complaint,
            "hmc_other_group_alpha": published_other_group_alpha,
        },
    }


# ==============================================================================
# SECTION 1: Confirmed integrated 9-role privacy matrix on origin/main
# ==============================================================================


@pytest.mark.parametrize(
    ("role", "expected_status"),
    [
        ("anonymous", 401),
        ("owner", 200),
        ("other_student", 404),
        ("same_dept_staff", 403),
        ("other_dept_staff", 403),
        ("hostel_staff_in", 403),
        ("hostel_staff_out", 403),
        ("hostel_staff_none", 403),
        ("admin", 403),
    ],
)
def test_student_complaint_detail_9_role_matrix(client, privacy_world, role: str, expected_status: int) -> None:
    complaint = privacy_world["complaints"]["hostel"]
    resp = client.get(f"/api/v1/complaints/{complaint.id}", headers=privacy_world["headers"][role])
    assert resp.status_code == expected_status


@pytest.mark.parametrize(
    ("role", "expected_status"),
    [
        ("anonymous", 401),
        ("owner", 200),
        ("other_student", 404),
        ("same_dept_staff", 404),
        ("other_dept_staff", 404),
        ("hostel_staff_in", 200),
        ("hostel_staff_out", 404),
        ("hostel_staff_none", 404),
        ("admin", 200),
    ],
)
def test_complaint_history_hostel_9_role_matrix(client, privacy_world, role: str, expected_status: int) -> None:
    complaint = privacy_world["complaints"]["hostel"]
    resp = client.get(f"/api/v1/complaints/{complaint.id}/history", headers=privacy_world["headers"][role])
    assert resp.status_code == expected_status
    if expected_status == 200:
        _assert_no_forbidden_keys(
            resp.json(),
            {"actor_name", "actor_email", "student_name", "student_email", "comments", "feedback"},
        )


@pytest.mark.parametrize(
    ("role", "expected_status"),
    [
        ("anonymous", 401),
        ("owner", 403),
        ("other_student", 403),
        ("same_dept_staff", 404),
        ("other_dept_staff", 404),
        ("hostel_staff_in", 200),
        ("hostel_staff_out", 404),
        ("hostel_staff_none", 404),
        ("admin", 403),
    ],
)
def test_staff_complaint_detail_hostel_9_role_matrix(client, privacy_world, role: str, expected_status: int) -> None:
    complaint = privacy_world["complaints"]["hostel"]
    resp = client.get(f"/api/v1/staff/complaints/{complaint.id}", headers=privacy_world["headers"][role])
    assert resp.status_code == expected_status
    if expected_status == 200:
        body = resp.json()
        _assert_no_forbidden_keys(body, FORBIDDEN_STAFF_IDENTITY_KEYS, COMMENT_SECRET)
        _assert_no_forbidden_keys(body, FORBIDDEN_STAFF_IDENTITY_KEYS, FEEDBACK_SECRET)


@pytest.mark.parametrize(
    ("role", "expected_status"),
    [
        ("anonymous", 401),
        ("owner", 403),
        ("other_student", 403),
        ("same_dept_staff", 200),
        ("other_dept_staff", 404),
        ("hostel_staff_in", 404),
        ("hostel_staff_out", 404),
        ("hostel_staff_none", 404),
        ("admin", 403),
    ],
)
def test_staff_complaint_detail_department_9_role_matrix(client, privacy_world, role: str, expected_status: int) -> None:
    complaint = privacy_world["complaints"]["it"]
    resp = client.get(f"/api/v1/staff/complaints/{complaint.id}", headers=privacy_world["headers"][role])
    assert resp.status_code == expected_status


def test_staff_status_update_hostel_9_role_matrix(client, privacy_world) -> None:
    complaint = privacy_world["complaints"]["hostel"]
    expected = {
        "anonymous": 401,
        "owner": 403,
        "other_student": 403,
        "same_dept_staff": 404,
        "other_dept_staff": 404,
        "hostel_staff_out": 404,
        "hostel_staff_none": 404,
        "admin": 403,
    }
    for role, status_code in expected.items():
        resp = client.patch(
            f"/api/v1/staff/complaints/{complaint.id}/status",
            json={"status": "in_progress", "remark": f"Attempt by {role}"},
            headers=privacy_world["headers"][role],
        )
        assert resp.status_code == status_code, f"Unexpected status for {role}: {resp.status_code}"

    ok_resp = client.patch(
        f"/api/v1/staff/complaints/{complaint.id}/status",
        json={"status": "in_progress", "remark": "Assigned Hostel Alpha staff begins work"},
        headers=privacy_world["headers"]["hostel_staff_in"],
    )
    assert ok_resp.status_code == 200
    assert ok_resp.json()["status"] == "in_progress"


@pytest.mark.parametrize(
    ("role", "expected_status"),
    [
        ("anonymous", 401),
        ("owner", 403),
        ("other_student", 403),
        ("same_dept_staff", 403),
        ("other_dept_staff", 403),
        ("hostel_staff_in", 403),
        ("hostel_staff_out", 403),
        ("hostel_staff_none", 403),
        ("admin", 200),
    ],
)
def test_admin_complaint_routes_9_role_matrix(client, privacy_world, role: str, expected_status: int) -> None:
    complaint = privacy_world["complaints"]["hostel"]
    list_resp = client.get("/api/v1/admin/complaints", headers=privacy_world["headers"][role])
    assert list_resp.status_code == expected_status

    detail_resp = client.get(f"/api/v1/admin/complaints/{complaint.id}", headers=privacy_world["headers"][role])
    assert detail_resp.status_code == expected_status


def test_staff_queue_search_excludes_out_of_scope_and_student_identity(client, privacy_world) -> None:
    # Assigned Hostel Alpha staff sees Alpha complaint, never IT complaint or student email/name hits.
    in_scope_resp = client.get("/api/v1/staff/complaints", headers=privacy_world["headers"]["hostel_staff_in"])
    assert in_scope_resp.status_code == 200
    in_ids = {item["id"] for item in in_scope_resp.json()}
    assert privacy_world["complaints"]["hostel"].id in in_ids
    assert privacy_world["complaints"]["it"].id not in in_ids
    _assert_no_forbidden_keys(in_scope_resp.json(), FORBIDDEN_STAFF_IDENTITY_KEYS, "owner.privacy@student.campus.edu")

    # Search query on student name/email must not match.
    for query_term in ("PrivacyName", "owner.privacy@student.campus.edu"):
        search_resp = client.get(
            "/api/v1/staff/complaints",
            params={"q": query_term},
            headers=privacy_world["headers"]["hostel_staff_in"],
        )
        assert search_resp.status_code == 200
        assert search_resp.json() == []

    # Out-of-scope and unassigned hostel staff see empty queues for Alpha complaints.
    for role in ("hostel_staff_out", "hostel_staff_none"):
        out_resp = client.get("/api/v1/staff/complaints", headers=privacy_world["headers"][role])
        assert out_resp.status_code == 200
        out_ids = {item["id"] for item in out_resp.json()}
        assert privacy_world["complaints"]["hostel"].id not in out_ids


def test_profile_patch_me_self_only_and_rejects_privilege_fields(client, privacy_world) -> None:
    anon_resp = client.patch("/api/v1/users/me", json={"name": "Anon Rename"})
    assert anon_resp.status_code == 401

    for forbidden_payload in (
        {"name": "Escalated", "role": "admin"},
        {"name": "Escalated", "department_id": 1},
        {"name": "Escalated", "user_id": privacy_world["users"]["admin"].id},
    ):
        resp = client.patch(
            "/api/v1/users/me",
            json=forbidden_payload,
            headers=privacy_world["headers"]["owner"],
        )
        assert resp.status_code == 422

    # Valid profile update modifies only caller's own account.
    before_other_name = privacy_world["users"]["other_student"].name
    ok_resp = client.patch(
        "/api/v1/users/me",
        json={"name": "Owner Updated Name"},
        headers=privacy_world["headers"]["owner"],
    )
    assert ok_resp.status_code == 200
    assert ok_resp.json()["email"] == privacy_world["users"]["owner"].email
    assert ok_resp.json()["name"] == "Owner Updated Name"

    other_me = client.get("/api/v1/users/me", headers=privacy_world["headers"]["other_student"])
    assert other_me.status_code == 200
    assert other_me.json()["name"] == before_other_name


# ==============================================================================
# SECTION 2: Public feeds & duplicate suggestions non-leakage (with DB comments/feedback)
# ==============================================================================


def test_public_feeds_and_duplicates_never_expose_comments_feedback_description_or_identity(
    client, privacy_world
) -> None:
    it_dept = privacy_world["departments"]["it"]
    resolved_it = privacy_world["complaints"]["resolved_it"]
    resolved_hostel = privacy_world["complaints"]["resolved_hostel"]

    # Department public feed (requires owner auth)
    dept_feed_resp = client.get(
        f"/api/v1/feeds/departments/{it_dept.id}",
        headers=privacy_world["headers"]["other_student"],
    )
    assert dept_feed_resp.status_code == 200
    dept_items = dept_feed_resp.json()
    assert any(item["id"] == resolved_it.id for item in dept_items)
    _assert_no_forbidden_keys(dept_items, FORBIDDEN_FEED_KEYS, LEAK_MARKER)
    _assert_no_forbidden_keys(dept_items, FORBIDDEN_FEED_KEYS, COMMENT_SECRET)
    _assert_no_forbidden_keys(dept_items, FORBIDDEN_FEED_KEYS, FEEDBACK_SECRET)

    # Hostel feed (visible to verified Alpha resident)
    hostel_feed_resp = client.get("/api/v1/feeds/hostel", headers=privacy_world["headers"]["owner"])
    assert hostel_feed_resp.status_code == 200
    hostel_items = hostel_feed_resp.json()
    assert any(item["id"] == resolved_hostel.id for item in hostel_items)
    _assert_no_forbidden_keys(hostel_items, FORBIDDEN_FEED_KEYS, LEAK_MARKER)
    _assert_no_forbidden_keys(hostel_items, FORBIDDEN_FEED_KEYS, COMMENT_SECRET)
    _assert_no_forbidden_keys(hostel_items, FORBIDDEN_FEED_KEYS, FEEDBACK_SECRET)

    # Single feed item endpoint for both IT and Hostel resolved complaints
    for comp in (resolved_it, resolved_hostel):
        item_resp = client.get(f"/api/v1/feeds/items/{comp.id}", headers=privacy_world["headers"]["owner"])
        assert item_resp.status_code == 200
        _assert_no_forbidden_keys(item_resp.json(), FORBIDDEN_FEED_KEYS, LEAK_MARKER)
        _assert_no_forbidden_keys(item_resp.json(), FORBIDDEN_FEED_KEYS, COMMENT_SECRET)
        _assert_no_forbidden_keys(item_resp.json(), FORBIDDEN_FEED_KEYS, FEEDBACK_SECRET)

    # Duplicate suggestions exclude sensitive fields & out-of-hostel items
    dup_resp = client.post(
        "/api/v1/complaints/duplicate-suggestions",
        json={"title": "Campus DNS issue", "description": "Portal DNS resolution fails repeatedly"},
        headers=privacy_world["headers"]["other_student"],
    )
    assert dup_resp.status_code == 200
    matches = dup_resp.json()["matches"]
    assert any(m["id"] == resolved_it.id for m in matches)
    assert all(m["id"] != resolved_hostel.id for m in matches)
    _assert_no_forbidden_keys(matches, FORBIDDEN_FEED_KEYS, LEAK_MARKER)
    _assert_no_forbidden_keys(matches, FORBIDDEN_FEED_KEYS, COMMENT_SECRET)
    _assert_no_forbidden_keys(matches, FORBIDDEN_FEED_KEYS, FEEDBACK_SECRET)


# ==============================================================================
# SECTION 3: Legacy hostel text fail-closed & HMC publication access policy
# ==============================================================================


def test_legacy_hostel_text_never_grants_feed_or_staff_scope(client, privacy_world, db: Session) -> None:
    legacy_only = privacy_world["complaints"]["legacy_only"]
    conflicting = privacy_world["complaints"]["conflicting_legacy"]

    # Verified Beta student cannot see owner's legacy-only Beta text complaint on Hostel Beta feed or feed item.
    beta_feed = client.get("/api/v1/feeds/hostel", headers=privacy_world["headers"]["other_student"])
    assert beta_feed.status_code == 200
    assert all(item["id"] != legacy_only.id for item in beta_feed.json())

    legacy_item_resp = client.get(
        f"/api/v1/feeds/items/{legacy_only.id}",
        headers=privacy_world["headers"]["other_student"],
    )
    assert legacy_item_resp.status_code == 404

    # Beta staff cannot access conflicting complaint whose canonical floor_id is Alpha despite Beta legacy text.
    assert (
        client.get(
            f"/api/v1/staff/complaints/{conflicting.id}",
            headers=privacy_world["headers"]["hostel_staff_out"],
        ).status_code
        == 404
    )
    # Alpha staff CAN access conflicting complaint via canonical floor_id (Alpha), not legacy text.
    assert (
        client.get(
            f"/api/v1/staff/complaints/{conflicting.id}",
            headers=privacy_world["headers"]["hostel_staff_in"],
        ).status_code
        == 200
    )

    # Alpha-only and unassigned staff are blocked from legacy-only Hostel Beta text complaints.
    assert (
        client.get(
            f"/api/v1/staff/complaints/{legacy_only.id}",
            headers=privacy_world["headers"]["hostel_staff_in"],
        ).status_code
        == 404
    )
    assert (
        client.get(
            f"/api/v1/staff/complaints/{legacy_only.id}",
            headers=privacy_world["headers"]["hostel_staff_none"],
        ).status_code
        == 404
    )

    # Unverified/unknown legacy hostel text with floor_id=None fails closed for all hostel staff.
    unverified_legacy = _create_complaint(
        db,
        owner=privacy_world["users"]["owner"],
        department_id=privacy_world["departments"]["hostel"].id,
        title="Unknown Legacy Hostel Complaint",
        description="Unmapped complaint with spoofed hostel string",
        floor_id=None,
        hostel="Nonexistent Spoofed Hostel",
        is_public=False,
        visibility_scope="private",
        publication_status="private",
    )
    # Ambiguous legacy hostel name shared by two active hostels also fails closed.
    dup_h1 = Hostel(code="DUP1", name="Shared Ambiguous Hostel", is_active=True)
    dup_h2 = Hostel(code="DUP2", name="Shared Ambiguous Hostel", is_active=True)
    db.add_all([dup_h1, dup_h2])
    db.flush()
    db.add(
        StaffHostelAssignment(
            user_id=privacy_world["users"]["hostel_staff_in"].id,
            hostel_id=dup_h1.id,
            assigned_by_id=privacy_world["users"]["admin"].id,
        )
    )
    ambiguous_legacy = _create_complaint(
        db,
        owner=privacy_world["users"]["owner"],
        department_id=privacy_world["departments"]["hostel"].id,
        title="Ambiguous Legacy Hostel Name",
        description="Matches two active hostels by name so must fail closed",
        floor_id=None,
        hostel="Shared Ambiguous Hostel",
        is_public=False,
        visibility_scope="private",
        publication_status="private",
    )
    db.commit()

    for role in ("hostel_staff_in", "hostel_staff_out", "hostel_staff_none"):
        assert (
            client.get(
                f"/api/v1/staff/complaints/{unverified_legacy.id}",
                headers=privacy_world["headers"][role],
            ).status_code
            == 404
        )
        assert (
            client.get(
                f"/api/v1/staff/complaints/{ambiguous_legacy.id}",
                headers=privacy_world["headers"][role],
            ).status_code
            == 404
        )


def test_student_cross_hostel_feed_and_unverified_residence_blocked(client, privacy_world) -> None:
    hostel_alpha = privacy_world["hostels"]["alpha"]
    hostel_beta = privacy_world["hostels"]["beta"]

    # Student cannot choose a hostel query parameter.
    assert (
        client.get(
            f"/api/v1/feeds/hostel?hostel_id={hostel_beta.id}",
            headers=privacy_world["headers"]["owner"],
        ).status_code
        == 403
    )
    # Verified Beta student cannot fetch Alpha's published complaint item.
    assert (
        client.get(
            f"/api/v1/feeds/items/{privacy_world['complaints']['hostel'].id}",
            headers=privacy_world["headers"]["other_student"],
        ).status_code
        == 404
    )
    # Unverified student is denied hostel feed access cleanly with 403.
    assert client.get("/api/v1/feeds/hostel", headers=privacy_world["unverified_headers"]).status_code == 403
    # Sanity check positive control: Alpha Group 1 student can fetch Alpha Group 1 item,
    # cannot fetch Alpha Group 2 (intra-hostel HMC group isolation), and cannot query Beta.
    assert (
        client.get(
            f"/api/v1/feeds/items/{privacy_world['complaints']['hostel'].id}",
            headers=privacy_world["headers"]["owner"],
        ).status_code
        == 200
    )
    assert (
        client.get(
            f"/api/v1/feeds/items/{privacy_world['complaints']['hmc_other_group_alpha'].id}",
            headers=privacy_world["headers"]["owner"],
        ).status_code
        == 404
    )
    alpha_feed = client.get("/api/v1/feeds/hostel", headers=privacy_world["headers"]["owner"])
    assert alpha_feed.status_code == 200
    alpha_ids = {item["id"] for item in alpha_feed.json()}
    assert privacy_world["complaints"]["hostel"].id in alpha_ids
    assert privacy_world["complaints"]["hmc_other_group_alpha"].id not in alpha_ids
    assert (
        client.get(
            f"/api/v1/feeds/hostel?hostel_id={hostel_alpha.id}",
            headers=privacy_world["headers"]["admin"],
        ).status_code
        == 200
    )


def test_hmc_role_escalation_and_signup_codes_privacy(client, privacy_world) -> None:
    hmc_headers = privacy_world["hmc_headers"]
    hmc_complaint = privacy_world["complaints"]["hmc_other_group_alpha"]
    hostel_complaint = privacy_world["complaints"]["hostel"]

    # HMC member cannot access student, staff, admin, HMC group management, or signup-code endpoints.
    for path in (
        "/api/v1/complaints/mine",
        "/api/v1/staff/complaints",
        "/api/v1/admin/metrics/resolution",
        "/api/v1/hmc-groups",
        "/api/v1/admin/signup-codes",
    ):
        assert client.get(path, headers=hmc_headers).status_code == 403

    # HMC member only sees complaints assigned to their own HMC group.
    hmc_list = client.get("/api/v1/hmc-member/complaints", headers=hmc_headers)
    assert hmc_list.status_code == 200
    assert {item["id"] for item in hmc_list.json()} == {hmc_complaint.id}
    assert client.get(f"/api/v1/hmc-member/complaints/{hmc_complaint.id}", headers=hmc_headers).status_code == 200
    assert client.get(f"/api/v1/hmc-member/complaints/{hostel_complaint.id}", headers=hmc_headers).status_code == 404

    # While handling_level == "hmc", hostel staff cannot view or update the complaint.
    assert (
        client.get(
            f"/api/v1/staff/complaints/{hmc_complaint.id}",
            headers=privacy_world["headers"]["hostel_staff_in"],
        ).status_code
        == 404
    )

    # Escalating transfers handling_level to "staff"; HMC member retains read-only GET (PATCH returns 409).
    escalate_resp = client.post(
        f"/api/v1/hmc-member/complaints/{hmc_complaint.id}/escalate",
        json={"reason": "Requires hostel maintenance team"},
        headers=hmc_headers,
    )
    assert escalate_resp.status_code == 200
    assert escalate_resp.json()["handling_level"] == "staff"
    assert escalate_resp.json()["can_act"] is False
    assert client.get(f"/api/v1/hmc-member/complaints/{hmc_complaint.id}", headers=hmc_headers).status_code == 200
    assert (
        client.patch(
            f"/api/v1/hmc-member/complaints/{hmc_complaint.id}/status",
            json={"status": "in_progress", "remark": "Attempt after escalation"},
            headers=hmc_headers,
        ).status_code
        == 409
    )
    assert (
        client.get(
            f"/api/v1/staff/complaints/{hmc_complaint.id}",
            headers=privacy_world["headers"]["hostel_staff_in"],
        ).status_code
        == 200
    )
    assert (
        client.get(
            f"/api/v1/staff/complaints/{hmc_complaint.id}",
            headers=privacy_world["headers"]["hostel_staff_out"],
        ).status_code
        == 404
    )

    # Staff/HMC signup code management is admin-only.
    for role in ("anonymous", "owner", "hostel_staff_in"):
        expected = 401 if role == "anonymous" else 403
        assert (
            client.get("/api/v1/admin/signup-codes", headers=privacy_world["headers"][role]).status_code == expected
        )
        assert (
            client.post(
                "/api/v1/admin/signup-codes/staff/generate",
                headers=privacy_world["headers"][role],
            ).status_code
            == expected
        )
    assert client.get("/api/v1/admin/signup-codes", headers=privacy_world["headers"]["admin"]).status_code == 200


def test_hmc_publication_access_follows_actual_moderation_policy(client, privacy_world) -> None:
    pending = privacy_world["complaints"]["pending_hmc"]
    legacy_only = privacy_world["complaints"]["legacy_only"]

    # Non-Hostel staff and students cannot access HMC publication queue or decisions.
    for role in ("anonymous", "owner", "other_student", "same_dept_staff", "other_dept_staff"):
        expected = 401 if role == "anonymous" else 403
        assert (
            client.get("/api/v1/hmc/publication-requests", headers=privacy_world["headers"][role]).status_code
            == expected
        )
        assert (
            client.post(
                f"/api/v1/hmc/publication-requests/{pending.id}/decision",
                json={"decision": "approved", "note": "Check"},
                headers=privacy_world["headers"][role],
            ).status_code
            == expected
        )

    # Hostel-department staff can read located requests (never unmapped) and cannot moderate floor_id=None.
    staff_queue = client.get("/api/v1/hmc/publication-requests", headers=privacy_world["headers"]["hostel_staff_in"])
    assert staff_queue.status_code == 200
    staff_ids = {item["id"] for item in staff_queue.json()}
    assert pending.id in staff_ids
    assert legacy_only.id not in staff_ids
    assert (
        client.post(
            f"/api/v1/hmc/publication-requests/{legacy_only.id}/decision",
            json={"decision": "rejected", "note": "Unmapped check"},
            headers=privacy_world["headers"]["hostel_staff_in"],
        ).status_code
        == 403
    )

    # Admin can see both located and unmapped HMC review requests.
    admin_queue = client.get("/api/v1/hmc/publication-requests", headers=privacy_world["headers"]["admin"])
    assert admin_queue.status_code == 200
    admin_ids = {item["id"] for item in admin_queue.json()}
    assert {pending.id, legacy_only.id}.issubset(admin_ids)


# ==============================================================================
# SECTION 4: Pending Sprint 5 endpoint role matrices (feature-gated on main)
# ==============================================================================


@pytest.mark.skipif(
    not COMMENTS_IMPLEMENTED,
    reason="S5-05 Comments endpoints (PR #115) not yet merged into main",
)
def test_comments_student_and_staff_9_role_matrix(client, privacy_world) -> None:
    complaint = privacy_world["complaints"]["hostel"]

    # Student comments endpoint: owner=200/201, anonymous=401, all others (including admin)=404
    student_expected = {
        "anonymous": (401, 401),
        "owner": (200, 201),
        "other_student": (404, 404),
        "same_dept_staff": (404, 404),
        "other_dept_staff": (404, 404),
        "hostel_staff_in": (404, 404),
        "hostel_staff_out": (404, 404),
        "hostel_staff_none": (404, 404),
        "admin": (404, 404),
    }
    for role, (get_status, post_status) in student_expected.items():
        hdrs = privacy_world["headers"][role]
        assert client.get(f"/api/v1/complaints/{complaint.id}/comments", headers=hdrs).status_code == get_status
        assert (
            client.post(
                f"/api/v1/complaints/{complaint.id}/comments",
                json={"body": f"Student comment attempt by {role}"},
                headers=hdrs,
            ).status_code
            == post_status
        )

    # Staff comments endpoint: in-scope staff=200/201, anonymous=401, all others (owner/out-of-scope/admin)=404
    staff_expected = {
        "anonymous": (401, 401),
        "owner": (404, 404),
        "other_student": (404, 404),
        "same_dept_staff": (404, 404),
        "other_dept_staff": (404, 404),
        "hostel_staff_in": (200, 201),
        "hostel_staff_out": (404, 404),
        "hostel_staff_none": (404, 404),
        "admin": (404, 404),
    }
    for role, (get_status, post_status) in staff_expected.items():
        hdrs = privacy_world["headers"][role]
        assert client.get(f"/api/v1/staff/complaints/{complaint.id}/comments", headers=hdrs).status_code == get_status
        assert (
            client.post(
                f"/api/v1/staff/complaints/{complaint.id}/comments",
                json={"body": f"Staff comment attempt by {role}"},
                headers=hdrs,
            ).status_code
            == post_status
        )


@pytest.mark.skipif(
    not REJECT_IMPLEMENTED,
    reason="S5-03 Reject status (PR #144) not yet merged into main",
)
def test_reject_action_hostel_9_role_matrix(client, privacy_world) -> None:
    complaint = privacy_world["complaints"]["hostel"]
    expected = {
        "anonymous": 401,
        "owner": 403,
        "other_student": 403,
        "same_dept_staff": 404,
        "other_dept_staff": 404,
        "hostel_staff_out": 404,
        "hostel_staff_none": 404,
        "admin": 403,
    }
    for role, status_code in expected.items():
        resp = client.patch(
            f"/api/v1/staff/complaints/{complaint.id}/status",
            json={"status": "rejected", "remark": f"Unauthorized reject attempt by {role}"},
            headers=privacy_world["headers"][role],
        )
        assert resp.status_code == status_code, f"Unexpected reject status for {role}: {resp.status_code}"

    ok_resp = client.patch(
        f"/api/v1/staff/complaints/{complaint.id}/status",
        json={"status": "rejected", "remark": "Invalid request outside maintenance scope"},
        headers=privacy_world["headers"]["hostel_staff_in"],
    )
    assert ok_resp.status_code == 200
    assert ok_resp.json()["status"] == "rejected"


@pytest.mark.skipif(
    not FEEDBACK_IMPLEMENTED,
    reason="S5-08 Feedback endpoints (PR #163) not yet merged into main",
)
def test_feedback_get_and_post_9_role_matrix(client, privacy_world, db: Session) -> None:
    # Seed a clean resolved complaint without pre-existing feedback for POST authorization testing.
    fresh_resolved = _create_complaint(
        db,
        owner=privacy_world["users"]["owner"],
        department_id=privacy_world["departments"]["hostel"].id,
        title="Fresh Resolved For Feedback Matrix",
        description="Resolved complaint ready for feedback role matrix",
        status="resolved",
        is_public=False,
        visibility_scope="private",
        publication_status="private",
        feed_review_status="not_required",
        floor_id=privacy_world["floors"]["alpha"].id,
    )
    db.commit()

    # Negative controls BEFORE owner submits feedback so owner's POST succeeds cleanly on resolved complaint.
    non_owner_expected = {
        "anonymous": 401,
        "other_student": 404,
        "same_dept_staff": 403,
        "other_dept_staff": 403,
        "hostel_staff_in": 403,
        "hostel_staff_out": 403,
        "hostel_staff_none": 403,
        "admin": 403,
    }
    for role, expected_status in non_owner_expected.items():
        hdrs = privacy_world["headers"][role]
        assert client.get(f"/api/v1/complaints/{fresh_resolved.id}/feedback", headers=hdrs).status_code == expected_status
        assert (
            client.post(
                f"/api/v1/complaints/{fresh_resolved.id}/feedback",
                json={"rating": 4, "comment": f"Unauthorized feedback by {role}"},
                headers=hdrs,
            ).status_code
            == expected_status
        )

    owner_hdrs = privacy_world["headers"]["owner"]
    pre_get = client.get(f"/api/v1/complaints/{fresh_resolved.id}/feedback", headers=owner_hdrs)
    assert pre_get.status_code == 200
    assert pre_get.json() is None
    post_ok = client.post(
        f"/api/v1/complaints/{fresh_resolved.id}/feedback",
        json={"rating": 5, "comment": "Quick resolution by Hostel Alpha team"},
        headers=owner_hdrs,
    )
    assert post_ok.status_code == 201
    get_ok = client.get(f"/api/v1/complaints/{fresh_resolved.id}/feedback", headers=owner_hdrs)
    assert get_ok.status_code == 200
    assert get_ok.json()["rating"] == 5
