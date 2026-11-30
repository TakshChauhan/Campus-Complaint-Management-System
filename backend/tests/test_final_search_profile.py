"""Final integration: staff/admin complaint search (with authorization) and PATCH /users/me.

Reuses the S4-04 hostel-scope world: Hostel A/B complaints, wardens scoped to one
hostel each, an unassigned warden, IT staff, a student and an admin.
"""
from datetime import date, datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.models.complaint import Complaint
from app.models.user import User
from app.services.complaint_search import parse_reference
from tests.test_hostel_scoped_staff_access import _auth_headers, scoped_world  # noqa: F401 (fixture)

STAFF = "/api/v1/staff/complaints"
ADMIN = "/api/v1/admin/complaints"


def _ids(resp) -> set[int]:
    assert resp.status_code == 200, resp.text
    return {row["id"] for row in resp.json()}


# --------------------------------------------------------------------------- staff search


def test_staff_search_matches_title_and_stays_in_department(client: TestClient, scoped_world: dict):
    it = _auth_headers(scoped_world["users"]["it_staff"])
    comp = scoped_world["complaints"]
    assert _ids(client.get(STAFF, params={"q": "router"}, headers=it)) == {comp["it"].id}
    # A Hostel complaint's words never reach IT staff through search.
    assert _ids(client.get(STAFF, params={"q": "tap"}, headers=it)) == set()


def test_staff_search_respects_hostel_scope(client: TestClient, scoped_world: dict):
    comp = scoped_world["complaints"]
    staff_a = _auth_headers(scoped_world["users"]["staff_a"])
    assert _ids(client.get(STAFF, params={"q": "broken"}, headers=staff_a)) == {comp["a"].id}
    assert _ids(client.get(STAFF, params={"q": "fan"}, headers=staff_a)) == set()  # Hostel B
    staff_none = _auth_headers(scoped_world["users"]["staff_none"])
    assert _ids(client.get(STAFF, params={"q": "broken"}, headers=staff_none)) == set()


def test_staff_search_by_reference_forms(client: TestClient, scoped_world: dict):
    it = _auth_headers(scoped_world["users"]["it_staff"])
    cid = scoped_world["complaints"]["it"].id
    for q in (str(cid), f"#{cid}", f"CCMS-{cid}"):
        assert cid in _ids(client.get(STAFF, params={"q": q}, headers=it)), q
    # The reference of an out-of-department complaint finds nothing.
    other = scoped_world["complaints"]["a"].id
    assert other not in _ids(client.get(STAFF, params={"q": str(other)}, headers=it))


def test_staff_search_cannot_match_student_identity(client: TestClient, scoped_world: dict):
    it = _auth_headers(scoped_world["users"]["it_staff"])
    student = scoped_world["users"]["student"]
    assert _ids(client.get(STAFF, params={"q": student.name}, headers=it)) == set()
    assert _ids(client.get(STAFF, params={"q": student.email}, headers=it)) == set()


def test_staff_search_location_and_department_text(client: TestClient, db: Session, scoped_world: dict):
    student = scoped_world["users"]["student"]
    it_dept_id = scoped_world["complaints"]["it"].department_id
    located = Complaint(title="Socket loose", description="Power socket near desk is loose.",
                        department_id=it_dept_id, created_by_id=student.id, status="submitted",
                        hostel="Narmada Block", wing="East Wing", floor="Floor 3")
    db.add(located)
    db.commit()
    it = _auth_headers(scoped_world["users"]["it_staff"])
    for q in ("narmada", "east wing", "floor 3"):
        assert located.id in _ids(client.get(STAFF, params={"q": q}, headers=it)), q
    assert len(_ids(client.get(STAFF, params={"q": "it serv"}, headers=it))) == 2  # department name


def test_staff_search_escapes_like_wildcards(client: TestClient, scoped_world: dict):
    it = _auth_headers(scoped_world["users"]["it_staff"])
    assert _ids(client.get(STAFF, params={"q": "%"}, headers=it)) == set()
    assert _ids(client.get(STAFF, params={"q": "_"}, headers=it)) == set()


def test_staff_date_range_sort_and_total(client: TestClient, db: Session, scoped_world: dict):
    student = scoped_world["users"]["student"]
    it_dept_id = scoped_world["complaints"]["it"].department_id
    old = Complaint(title="Old printer issue", description="Printer offline last month.", department_id=it_dept_id,
                    created_by_id=student.id, status="resolved",
                    created_at=datetime.now(timezone.utc) - timedelta(days=40))
    db.add(old)
    db.commit()
    it = _auth_headers(scoped_world["users"]["it_staff"])
    today = date.today()
    recent = client.get(STAFF, params={"date_from": (today - timedelta(days=7)).isoformat()}, headers=it)
    assert old.id not in _ids(recent)
    older = client.get(STAFF, params={"date_to": (today - timedelta(days=30)).isoformat()}, headers=it)
    assert _ids(older) == {old.id}
    assert client.get(STAFF, params={"date_from": today.isoformat(), "date_to": (today - timedelta(days=1)).isoformat()},
                      headers=it).status_code == 422
    newest = client.get(STAFF, params={"sort": "newest"}, headers=it).json()
    oldest = client.get(STAFF, params={"sort": "oldest"}, headers=it).json()
    assert newest[-1]["id"] == old.id and oldest[0]["id"] == old.id
    page = client.get(STAFF, params={"limit": 1}, headers=it)
    assert len(page.json()) == 1 and page.headers["X-Total-Count"] == "2"
    assert client.get(STAFF, params={"sort": "priority"}, headers=it).status_code == 422


def test_staff_search_is_staff_only(client: TestClient, scoped_world: dict):
    student = _auth_headers(scoped_world["users"]["student"])
    assert client.get(STAFF, params={"q": "router"}, headers=student).status_code == 403
    assert client.get(STAFF, params={"q": "router"}).status_code == 401


# --------------------------------------------------------------------------- admin search


def test_admin_search_spans_departments_and_matches_student(client: TestClient, scoped_world: dict):
    admin = _auth_headers(scoped_world["users"]["admin"])
    comp = scoped_world["complaints"]
    all_ids = {comp["a"].id, comp["b"].id, comp["it"].id}
    assert _ids(client.get(ADMIN, headers=admin)) == all_ids
    student = scoped_world["users"]["student"]
    assert _ids(client.get(ADMIN, params={"q": student.email}, headers=admin)) == all_ids
    rows = client.get(ADMIN, params={"q": "router"}, headers=admin).json()
    assert [r["id"] for r in rows] == [comp["it"].id]
    assert rows[0]["student_email"] == student.email and rows[0]["department_name"] == "IT Services"


def test_admin_filters_combine(client: TestClient, db: Session, scoped_world: dict):
    admin = _auth_headers(scoped_world["users"]["admin"])
    comp = scoped_world["complaints"]
    hostel_dept = comp["a"].department_id
    assert _ids(client.get(ADMIN, params={"department_id": hostel_dept}, headers=admin)) == {comp["a"].id, comp["b"].id}
    hostel_a = scoped_world["hostels"]["a"].id
    assert _ids(client.get(ADMIN, params={"hostel_id": hostel_a}, headers=admin)) == {comp["a"].id}
    comp["b"].status = "in_progress"
    db.commit()
    assert _ids(client.get(ADMIN, params={"status": "in_progress"}, headers=admin)) == {comp["b"].id}
    assert _ids(client.get(ADMIN, params={"visibility": "public"}, headers=admin)) == set()
    assert len(_ids(client.get(ADMIN, params={"visibility": "private"}, headers=admin))) == 3
    total = client.get(ADMIN, params={"limit": 2}, headers=admin)
    assert len(total.json()) == 2 and total.headers["X-Total-Count"] == "3"


def test_admin_complaints_are_admin_only(client: TestClient, scoped_world: dict):
    for who in ("student", "it_staff", "staff_a"):
        h = _auth_headers(scoped_world["users"][who])
        assert client.get(ADMIN, headers=h).status_code == 403, who
        assert client.get(f"{ADMIN}/{scoped_world['complaints']['it'].id}", headers=h).status_code == 403, who
    assert client.get(ADMIN).status_code == 401


def test_admin_detail(client: TestClient, scoped_world: dict):
    admin = _auth_headers(scoped_world["users"]["admin"])
    cid = scoped_world["complaints"]["a"].id
    body = client.get(f"{ADMIN}/{cid}", headers=admin).json()
    assert body["description"] == "Leaking pipe in bathroom" and body["visibility_scope"] == "private"
    assert client.get(f"{ADMIN}/999999", headers=admin).status_code == 404


# --------------------------------------------------------------------------- PATCH /users/me

ME = "/api/v1/users/me"


@pytest.mark.parametrize("who", ["student", "it_staff", "admin"])
def test_every_role_can_change_own_name_and_it_persists(client: TestClient, db: Session, scoped_world: dict, who):
    user = scoped_world["users"][who]
    h = _auth_headers(user)
    resp = client.patch(ME, json={"name": "  New   Display  Name "}, headers=h)
    assert resp.status_code == 200, resp.text
    assert resp.json()["name"] == "New Display Name"
    assert client.get(ME, headers=h).json()["name"] == "New Display Name"
    db.expire_all()
    assert db.get(User, user.id).name == "New Display Name"
    assert resp.json()["role"] == user.role and resp.json()["email"] == user.email


@pytest.mark.parametrize(
    "body",
    [
        {"name": "Ok Name", "role": "admin"},
        {"name": "Ok Name", "email": "other@campus.edu"},
        {"name": "Ok Name", "department_id": 1},
        {"name": "Ok Name", "id": 1},
        {"name": "Ok Name", "is_active": False},
        {"name": "Ok Name", "email_verified": True},
        {"role": "admin"},
    ],
)
def test_profile_update_rejects_protected_fields(client: TestClient, db: Session, scoped_world: dict, body):
    student = scoped_world["users"]["student"]
    resp = client.patch(ME, json=body, headers=_auth_headers(student))
    assert resp.status_code == 422
    db.expire_all()
    fresh = db.get(User, student.id)
    assert fresh.role == "student" and fresh.name == "Student S4" and fresh.email == "student.s4@student.campus.edu"


@pytest.mark.parametrize("name", ["", "   ", "A", "x" * 101, "Bad\x00Name"])
def test_profile_update_validates_name(client: TestClient, scoped_world: dict, name):
    resp = client.patch(ME, json={"name": name}, headers=_auth_headers(scoped_world["users"]["student"]))
    assert resp.status_code == 422


def test_profile_update_only_touches_the_token_owner(client: TestClient, db: Session, scoped_world: dict):
    student, admin = scoped_world["users"]["student"], scoped_world["users"]["admin"]
    assert client.patch(ME, json={"name": "Changed By Student"}, headers=_auth_headers(student)).status_code == 200
    db.expire_all()
    assert db.get(User, admin.id).name == "Admin Super"
    assert client.patch(ME, json={"name": "Nobody"}).status_code == 401
    assert client.patch(f"/api/v1/users/{admin.id}", json={"name": "X"}, headers=_auth_headers(student)).status_code in (404, 405)


def test_profile_update_inactive_account_is_refused(client: TestClient, db: Session, scoped_world: dict):
    student = scoped_world["users"]["student"]
    student.is_active = False
    db.commit()
    assert client.patch(ME, json={"name": "Still Here"}, headers=_auth_headers(student)).status_code == 403


# --------------------------------------------------------------------------- review regressions


def test_parse_reference_rejects_non_decimal_unicode_digits(client: TestClient, scoped_world: dict):
    assert parse_reference("42") == 42
    assert parse_reference("#42") == 42
    assert parse_reference("CCMS-42") == 42
    assert parse_reference("ccms-42") == 42
    assert parse_reference("0") == 0
    assert parse_reference("") is None
    assert parse_reference("1234567890") is None
    assert parse_reference("²") is None
    assert parse_reference("#²") is None
    assert parse_reference("CCMS-²") is None

    it = _auth_headers(scoped_world["users"]["it_staff"])
    admin = _auth_headers(scoped_world["users"]["admin"])
    for q in ("²", "CCMS-²"):
        assert _ids(client.get(STAFF, params={"q": q}, headers=it)) == set()
        assert _ids(client.get(ADMIN, params={"q": q}, headers=admin)) == set()


def test_date_to_max_date_does_not_overflow_and_includes_end_of_max_day(
    client: TestClient, db: Session, scoped_world: dict
):
    student = scoped_world["users"]["student"]
    it_dept_id = scoped_world["complaints"]["it"].department_id
    at_max = Complaint(
        title="Max date boundary complaint",
        description="Created at the end of 9999-12-31 UTC.",
        department_id=it_dept_id,
        created_by_id=student.id,
        status="submitted",
        created_at=datetime.max.replace(tzinfo=timezone.utc),
    )
    db.add(at_max)
    db.commit()

    it = _auth_headers(scoped_world["users"]["it_staff"])
    admin = _auth_headers(scoped_world["users"]["admin"])

    staff_max = client.get(STAFF, params={"date_to": "9999-12-31"}, headers=it)
    assert at_max.id in _ids(staff_max)
    staff_before = client.get(STAFF, params={"date_to": "9999-12-30"}, headers=it)
    assert at_max.id not in _ids(staff_before)

    admin_max = client.get(ADMIN, params={"date_to": "9999-12-31"}, headers=admin)
    assert at_max.id in _ids(admin_max)
    admin_before = client.get(ADMIN, params={"date_to": "9999-12-30"}, headers=admin)
    assert at_max.id not in _ids(admin_before)
