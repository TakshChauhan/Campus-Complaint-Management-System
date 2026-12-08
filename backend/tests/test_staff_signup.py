"""Staff / HMC self sign-up with a shared admin code (team decision, 2 December 2026).

* The sign-up page has a Student / Staff tab; login is unchanged.
* Department staff pick their department. Hostel staff get no hostel until the admin assigns one.
* HMC members pick hostel, wing pair and floor and are linked to that HMC group at once.
* One shared code per kind of account ('staff', 'hmc'); the code replaces email verification.

Run just this file:   pytest tests/test_staff_signup.py -v
"""
import pytest
from sqlalchemy import event

from app.core.rate_limit import auth_rate_limiter
from app.models.hmc_group import HMCGroup
from app.models.hmc_group_moderator import HMCGroupModerator
from app.models.staff_signup_code import StaffSignupCode
from app.models.user import User
from app.services.staff_signup_service import signup_options
from app.services.public_feed_service import valid_hmc_group
from sprint3_hmc_world import headers_for, make_user, submit
from test_hmc_escalation import group_of
from test_hmc_final_policy import floor, init_groups, load_structure

OPTIONS = "/api/v1/auth/staff-signup/options"
REGISTER = "/api/v1/auth/register/staff"
CODES = "/api/v1/admin/signup-codes"
PASSWORD = "Staff-Only-Passw0rd!"


@pytest.fixture
def s(client, db, seeded_departments, admin_user):
    load_structure(db)
    init_groups(db)
    admin = headers_for(admin_user)
    staff_code = client.post(f"{CODES}/staff/generate", headers=admin).json()["code"]
    hmc_code = client.post(f"{CODES}/hmc/generate", headers=admin).json()["code"]
    return {
        "admin": admin, "staff_code": staff_code, "hmc_code": hmc_code,
        "hostel": seeded_departments["hostel"].id, "it": seeded_departments["it"].id,
        "ab2": group_of(db, "OHM", "A", "2"),
    }


def staff_body(s, email="new.staff@dau.ac.in", **over):
    body = {"name": "New Staff", "email": email, "password": PASSWORD, "account_type": "staff",
            "signup_code": s["staff_code"], "department_id": s["it"]}
    body.update(over)
    return body


def hmc_body(s, email="new.hmc@dau.ac.in", **over):
    body = {"name": "New HMC", "email": email, "password": PASSWORD, "account_type": "hmc",
            "signup_code": s["hmc_code"], "hmc_group_id": s["ab2"].id}
    body.update(over)
    return body


def login(client, email):
    return client.post("/api/v1/auth/login", json={"email": email, "password": PASSWORD})


# --- Admin codes -------------------------------------------------------------------

def test_admin_generates_codes_and_only_the_hash_is_stored(client, db, s):
    rows = {r.account_type: r for r in db.query(StaffSignupCode).all()}
    assert set(rows) == {"staff", "hmc"}
    assert s["staff_code"] not in rows["staff"].code_hash and len(rows["staff"].code_hash) == 64
    assert len(s["staff_code"]) == 14 and s["staff_code"].count("-") == 2
    status = {c["account_type"]: c for c in client.get(CODES, headers=s["admin"]).json()}
    assert status["staff"]["active"] and status["hmc"]["active"] and "code" not in status["staff"]


def test_codes_are_admin_only(client, db, s):
    student = headers_for(make_user(db, "codes.student", "student"))
    staff = headers_for(make_user(db, "codes.staff", "staff", s["it"]))
    hmc = headers_for(make_user(db, "codes.hmc", "hmc"))
    for h in (student, staff, hmc):
        assert client.get(CODES, headers=h).status_code == 403
        assert client.post(f"{CODES}/staff/generate", headers=h).status_code == 403
        assert client.post(f"{CODES}/staff/disable", headers=h).status_code == 403
    assert client.get(CODES).status_code == 401
    assert client.post(f"{CODES}/admin/generate", headers=s["admin"]).status_code == 422


def test_new_code_replaces_the_old_one_and_disable_turns_sign_up_off(client, s):
    new = client.post(f"{CODES}/staff/generate", headers=s["admin"]).json()["code"]
    assert new != s["staff_code"]
    assert client.post(REGISTER, json=staff_body(s, "old.code@dau.ac.in")).status_code == 403
    assert client.post(REGISTER, json=staff_body(s, "new.code@dau.ac.in", signup_code=new)).status_code == 201
    assert client.post(f"{CODES}/staff/disable", headers=s["admin"]).status_code == 204
    r = client.post(REGISTER, json=staff_body(s, "after.off@dau.ac.in", signup_code=new))
    assert r.status_code == 403 and "not valid" in r.json()["detail"]
    opts = client.get(OPTIONS).json()
    assert opts["staff_signup_open"] is False and opts["departments"] == []
    assert opts["hmc_signup_open"] is True


# --- Options ---------------------------------------------------------------------

def test_options_list_departments_and_wing_pairs_by_floor(client, s):
    opts = client.get(OPTIONS).json()
    assert "Hostel" in {d["name"] for d in opts["departments"]}
    ohm = next(h for h in opts["hostels"] if h["hostel_name"] == "Old Hostel for Men")
    pairs = {p["label"]: p["floors"] for p in ohm["wing_pairs"]}
    assert {"A-B", "C-D"} <= set(pairs)
    ab = pairs["A-B"]
    assert [f["floor_name"] for f in ab][0] == "Ground"
    assert next(f for f in ab if f["floor_name"] == "Floor 2")["hmc_group_id"] == s["ab2"].id
    total = sum(len(p["floors"]) for h in opts["hostels"] for p in h["wing_pairs"])
    assert total == 23


def test_options_are_empty_when_nothing_is_open(client, db, s):
    db.query(StaffSignupCode).delete()
    db.commit()
    assert client.get(OPTIONS).json() == {"staff_signup_open": False, "hmc_signup_open": False, "departments": [], "hostels": []}


@pytest.mark.parametrize("enabled, expected_queries", [
    (("staff", "hmc"), 3),
    (("hmc",), 2),
    (("staff",), 2),
    ((), 1),
])
def test_signup_options_query_budget(client, db, s, enabled, expected_queries):
    for code in db.query(StaffSignupCode).all():
        if code.account_type not in enabled:
            db.delete(code)
    db.commit()
    statements = []

    def count_selects(conn, cursor, statement, parameters, context, executemany):
        if statement.lstrip().upper().startswith("SELECT"):
            statements.append(statement)

    connection = db.connection()
    event.listen(connection, "before_cursor_execute", count_selects)
    try:
        options = signup_options(db)
    finally:
        event.remove(connection, "before_cursor_execute", count_selects)

    assert len(statements) == expected_queries, statements
    assert options.staff_signup_open == ("staff" in enabled)
    assert options.hmc_signup_open == ("hmc" in enabled)
    assert len(options.departments) == (3 if "staff" in enabled else 0)
    total = sum(len(pair.floors) for hostel in options.hostels for pair in hostel.wing_pairs)
    assert total == (23 if "hmc" in enabled else 0)


@pytest.mark.parametrize("invalid_part", ["group", "hostel", "wing", "floor", "mapping"])
def test_signup_options_exclude_invalid_group(client, db, s, invalid_part):
    group = s["ab2"]
    group_id = group.id
    assignment = group.floor_assignments[0]
    if invalid_part == "mapping":
        # A single remaining wing is not a canonical pair at this hostel.
        db.delete(assignment)
    else:
        target = {
            "group": group,
            "hostel": group.hostel,
            "wing": assignment.floor.wing,
            "floor": assignment.floor,
        }[invalid_part]
        target.is_active = False
    db.commit()
    assert not valid_hmc_group(db, group)
    options = client.get(OPTIONS)
    assert options.status_code == 200, options.text
    ids = {
        f["hmc_group_id"]
        for h in options.json()["hostels"]
        for p in h["wing_pairs"]
        for f in p["floors"]
    }
    assert group_id not in ids
    assert ids  # Other active, valid groups remain selectable.


# --- Staff sign-up -----------------------------------------------------------------

def test_department_staff_sign_up_and_sign_in_without_email_verification(client, db, s):
    r = client.post(REGISTER, json=staff_body(s, signup_code=s["staff_code"].lower().replace("-", " ")))
    assert r.status_code == 201, r.text
    body = r.json()
    assert (body["role"], body["department_id"], body["email_verified"]) == ("staff", s["it"], True)
    token = login(client, "new.staff@dau.ac.in")
    assert token.status_code == 200, token.text
    me = {"Authorization": f"Bearer {token.json()['access_token']}"}
    assert client.get("/api/v1/staff/complaints", headers=me).status_code == 200


def test_hostel_staff_sign_up_sees_nothing_until_admin_assigns_a_hostel(client, db, s):
    assert client.post(REGISTER, json=staff_body(s, "warden.new@dau.ac.in", department_id=s["hostel"])).status_code == 201
    student = headers_for(make_user(db, "signup.resident", "student"))
    no_hmc = submit(client, student, s["hostel"], "Fan not working in room", floor_id=floor(db, "OHM", "C", "1").id)
    assert no_hmc.status_code == 201, no_hmc.text
    token = login(client, "warden.new@dau.ac.in").json()["access_token"]
    me = {"Authorization": f"Bearer {token}"}
    assert client.get("/api/v1/staff/complaints", headers=me).json() == []
    user = db.query(User).filter_by(email="warden.new@dau.ac.in").one()
    ohm_id = s["ab2"].hostel_id
    r = client.put(f"/api/v1/admin/staff/{user.id}/hostels", headers=s["admin"], json={"hostel_ids": [ohm_id]})
    assert r.status_code == 200, r.text
    assert no_hmc.json()["id"] in {c["id"] for c in client.get("/api/v1/staff/complaints", headers=me).json()}


def test_hmc_member_sign_up_links_the_chosen_wing_pair_and_routes_complaints(client, db, s):
    r = client.post(REGISTER, json=hmc_body(s))
    assert r.status_code == 201, r.text
    assert (r.json()["role"], r.json()["department_id"]) == ("hmc", None)
    user = db.query(User).filter_by(email="new.hmc@dau.ac.in").one()
    link = db.query(HMCGroupModerator).filter_by(user_id=user.id).one()
    assert (link.hmc_group_id, link.assigned_by_user_id) == (s["ab2"].id, user.id)
    token = login(client, "new.hmc@dau.ac.in").json()["access_token"]
    me = {"Authorization": f"Bearer {token}"}
    groups = client.get("/api/v1/hmc-member/me", headers=me).json()["groups"]
    assert [(g["wings"], g["floor_name"]) for g in groups] == [(["A", "B"], "Floor 2")]
    student = headers_for(make_user(db, "signup.resident2", "student"))
    c = submit(client, student, s["hostel"], "Tap leaking in washroom", floor_id=floor(db, "OHM", "B", "2").id).json()
    assert c["handling_level"] == "hmc"
    assert c["id"] in {x["id"] for x in client.get("/api/v1/hmc-member/complaints", headers=me).json()}


# --- Refusals ------------------------------------------------------------------------

@pytest.mark.parametrize("change, code", [
    ({"signup_code": "WRONG-CODE-1234"}, 403),
    ({"account_type": "hmc"}, 422),                    # hmc without a group
    ({"department_id": 999999}, 422),
    ({"account_type": "admin"}, 422),
    ({"role": "admin"}, 422),                          # extra fields are refused
    ({"email": "someone@gmail.com"}, 422),             # campus domains only, as for students
    ({"password": "short"}, 422),
])
def test_staff_sign_up_refusals(client, db, s, change, code):
    r = client.post(REGISTER, json=staff_body(s, **change))
    assert r.status_code == code, r.text
    assert db.query(User).filter(User.email == "new.staff@dau.ac.in").count() == 0


def test_codes_are_per_kind_of_account(client, db, s):
    assert client.post(REGISTER, json=staff_body(s, signup_code=s["hmc_code"])).status_code == 403
    assert client.post(REGISTER, json=hmc_body(s, signup_code=s["staff_code"])).status_code == 403


def test_hmc_sign_up_refuses_an_invalid_or_inactive_group(client, db, s):
    assert client.post(REGISTER, json=hmc_body(s, hmc_group_id=999999)).status_code == 422
    s["ab2"].is_active = False
    db.commit()
    assert client.post(REGISTER, json=hmc_body(s)).status_code == 422
    assert db.query(User).filter_by(email="new.hmc@dau.ac.in").count() == 0


def test_existing_email_is_refused_and_nothing_changes(client, db, s):
    existing = make_user(db, "already.here", "student")
    r = client.post(REGISTER, json=staff_body(s, existing.email))
    assert r.status_code == 409
    db.refresh(existing)
    assert existing.role == "student"


def test_staff_sign_up_is_rate_limited(client, s):
    auth_rate_limiter.reset()
    codes = [client.post(REGISTER, json=staff_body(s, f"guess{i}@dau.ac.in", signup_code=f"GUESS-{i:04d}-XXXX")).status_code
             for i in range(16)]
    assert codes[:15] == [403] * 15 and codes[15] == 429


def test_student_registration_is_unchanged(client, db, s):
    r = client.post("/api/v1/auth/register", json={"name": "Plain Student", "email": "plain.student@dau.ac.in", "password": PASSWORD})
    assert r.status_code in (201, 502), r.text
    user = db.query(User).filter_by(email="plain.student@dau.ac.in").one()
    assert (user.role, user.email_verification_required, user.email_verified) == ("student", True, False)
