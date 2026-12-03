"""HMC complaint handling and escalation (agreed 30 Nov 2026) on the real DAU hostel structure.

* A Hostel complaint on a floor whose HMC group has an active HMC account goes to
  HMC first (private complaints too); HMC sees only its own wing pair and floor.
* HMC updates the status or escalates, with a reason, to Hostel staff; manual only.
* Hostel staff see it only once escalated, or while nobody at HMC can act.
* Admins see everything. HMC accounts are refused on every other staff route.

Run just this file:   pytest tests/test_hmc_escalation.py -v
"""
import pytest

from app.models.complaint import Complaint
from app.models.complaint_status_history import ComplaintStatusHistory
from app.models.hmc_group import HMCGroup, HMCGroupFloor
from app.models.hmc_group_moderator import HMCGroupModerator
from app.models.hostel import Hostel
from app.models.staff_hostel_assignment import StaffHostelAssignment
from sprint3_hmc_world import headers_for, make_user, submit
from test_hmc_final_policy import floor, init_groups, load_structure

STAFF_Q = "/api/v1/staff/complaints"
HMC_Q = "/api/v1/hmc-member/complaints"
GROUPS = "/api/v1/hmc-groups"


def group_of(db, hostel, wing, code) -> HMCGroup:
    return db.query(HMCGroupFloor).filter_by(floor_id=floor(db, hostel, wing, code).id).one().group


def ids(response):
    assert response.status_code == 200, response.text
    return {item["id"] for item in response.json()}


@pytest.fixture
def w(db, seeded_departments, admin_user):
    """DAU structure + groups, OHM and NHM Hostel staff, two HMC accounts linked to OHM A-B/2 and C-D/2."""
    load_structure(db)
    init_groups(db)
    hostel_dep, it_dep = seeded_departments["hostel"], seeded_departments["it"]
    ohm = db.query(Hostel).filter_by(code="OHM").one()
    nhm = db.query(Hostel).filter_by(code="NHM").one()
    ohm_staff = make_user(db, "ohm.supervisor", "staff", hostel_dep.id)
    nhm_staff = make_user(db, "nhm.supervisor", "staff", hostel_dep.id)
    db.add_all([
        StaffHostelAssignment(user_id=ohm_staff.id, hostel_id=ohm.id, assigned_by_id=admin_user.id),
        StaffHostelAssignment(user_id=nhm_staff.id, hostel_id=nhm.id, assigned_by_id=admin_user.id),
    ])
    hmc_ab2 = make_user(db, "hmc.ohm.ab2", "hmc")
    hmc_cd2 = make_user(db, "hmc.ohm.cd2", "hmc")
    hmc_spare = make_user(db, "hmc.spare", "hmc")
    ab2, cd2 = group_of(db, "OHM", "A", "2"), group_of(db, "OHM", "C", "2")
    db.add_all([
        HMCGroupModerator(hmc_group_id=ab2.id, user_id=hmc_ab2.id, assigned_by_user_id=ohm_staff.id),
        HMCGroupModerator(hmc_group_id=cd2.id, user_id=hmc_cd2.id, assigned_by_user_id=ohm_staff.id),
    ])
    db.commit()
    student = make_user(db, "resident", "student")
    it_staff = make_user(db, "it.person", "staff", it_dep.id)
    return {
        "hostel": hostel_dep.id, "it": it_dep.id, "admin": headers_for(admin_user),
        "ohm_staff": headers_for(ohm_staff), "nhm_staff": headers_for(nhm_staff), "it_staff": headers_for(it_staff),
        "hmc_ab2": headers_for(hmc_ab2), "hmc_cd2": headers_for(hmc_cd2), "hmc_spare": headers_for(hmc_spare),
        "hmc_ab2_user": hmc_ab2, "hmc_spare_user": hmc_spare, "student": headers_for(student),
        "ab2": ab2, "cd2": cd2, "ohm": ohm,
    }


def raise_at(client, db, w, hostel, wing, code, *, dep="hostel", public=True, title="Corridor tube light not working"):
    r = submit(client, w["student"], w[dep], title, is_public=public, floor_id=floor(db, hostel, wing, code).id)
    assert r.status_code == 201, r.text
    return r.json()


# --- Routing ----------------------------------------------------------------------

def test_hostel_complaint_goes_to_the_hmc_member_of_its_wing_pair_and_floor(client, db, w):
    c = raise_at(client, db, w, "OHM", "B", "2")
    assert (c["handling_level"], c["hmc_group_label"], c["escalated_at"]) == ("hmc", "Wings A–B · Floor 2", None)
    assert c["id"] in ids(client.get(HMC_Q, headers=w["hmc_ab2"]))
    assert c["id"] not in ids(client.get(HMC_Q, headers=w["hmc_cd2"]))  # same floor, other pair
    assert c["id"] not in ids(client.get(STAFF_Q, headers=w["ohm_staff"]))  # not until escalated
    assert client.get(f"{STAFF_Q}/{c['id']}", headers=w["ohm_staff"]).status_code == 404
    assert c["id"] in ids(client.get("/api/v1/admin/complaints", headers=w["admin"]))  # admin sees everything


def test_private_hostel_complaints_also_go_to_hmc(client, db, w):
    c = raise_at(client, db, w, "OHM", "A", "2", public=False)
    assert c["handling_level"] == "hmc"
    detail = client.get(f"{HMC_Q}/{c['id']}", headers=w["hmc_ab2"])
    assert detail.status_code == 200 and detail.json()["is_public"] is False


@pytest.mark.parametrize("where", [("OHM", "E", "2"), ("NHM", "L", "1")])
def test_group_without_an_hmc_member_goes_straight_to_hostel_staff(client, db, w, where):
    c = raise_at(client, db, w, *where)
    assert c["handling_level"] == "staff" and c["hmc_group_label"] is not None
    staff = w["ohm_staff"] if where[0] == "OHM" else w["nhm_staff"]
    assert c["id"] in ids(client.get(STAFF_Q, headers=staff))


def test_other_departments_are_never_routed_to_hmc(client, db, w):
    c = raise_at(client, db, w, "OHM", "A", "2", dep="it", title="Room LAN port dead")
    assert (c["handling_level"], c["hmc_group_label"]) == ("staff", None)
    assert c["id"] not in ids(client.get(HMC_Q, headers=w["hmc_ab2"]))
    assert c["id"] in ids(client.get(STAFF_Q, headers=w["it_staff"]))


def test_inactive_hmc_account_means_staff_routing_and_unlocks_stuck_complaints(client, db, w):
    stuck = raise_at(client, db, w, "OHM", "A", "2")
    assert stuck["id"] not in ids(client.get(STAFF_Q, headers=w["ohm_staff"]))
    w["hmc_ab2_user"].is_active = False
    db.commit()
    # Nobody at HMC can act: Hostel staff see it at once and can work on it.
    assert stuck["id"] in ids(client.get(STAFF_Q, headers=w["ohm_staff"]))
    moved = client.patch(f"{STAFF_Q}/{stuck['id']}/status", headers=w["ohm_staff"],
                         json={"status": "in_progress", "remark": "Supervisor taking this."})
    assert moved.status_code == 200, moved.text
    assert raise_at(client, db, w, "OHM", "B", "2")["handling_level"] == "staff"


# --- HMC member actions -------------------------------------------------------------

def test_hmc_member_updates_status_and_the_student_sees_it(client, db, w):
    c = raise_at(client, db, w, "OHM", "A", "2")
    for target in ("in_progress", "resolved"):
        r = client.patch(f"{HMC_Q}/{c['id']}/status", headers=w["hmc_ab2"], json={"status": target, "remark": "Checked."})
        assert r.status_code == 200, r.text
    assert client.get(f"/api/v1/complaints/{c['id']}", headers=w["student"]).json()["status"] == "resolved"
    history = client.get(f"/api/v1/complaints/{c['id']}/history", headers=w["hmc_ab2"])
    assert history.status_code == 200 and [h["to_status"] for h in history.json()][-1] == "resolved"
    bad = client.patch(f"{HMC_Q}/{c['id']}/status", headers=w["hmc_ab2"], json={"status": "in_progress", "remark": "x"})
    assert bad.status_code == 409


def test_escalation_moves_the_complaint_to_hostel_staff_and_hmc_keeps_read_only(client, db, w):
    c = raise_at(client, db, w, "OHM", "B", "2")
    assert client.post(f"{HMC_Q}/{c['id']}/escalate", headers=w["hmc_ab2"], json={"reason": "   "}).status_code == 422
    r = client.post(f"{HMC_Q}/{c['id']}/escalate", headers=w["hmc_ab2"], json={"reason": "Needs a plumber from the estate office."})
    assert r.status_code == 200, r.text
    body = r.json()
    assert (body["handling_level"], body["can_act"], body["escalation_reason"]) == ("staff", False, "Needs a plumber from the estate office.")
    # Hostel staff of that hostel now see it, with the reason; other hostels' staff do not.
    assert c["id"] in ids(client.get(STAFF_Q, headers=w["ohm_staff"]))
    detail = client.get(f"{STAFF_Q}/{c['id']}", headers=w["ohm_staff"]).json()
    assert detail["escalation_reason"] == "Needs a plumber from the estate office." and detail["escalated_at"]
    assert detail["hmc_group_label"] == "Wings A–B · Floor 2"
    assert c["id"] not in ids(client.get(STAFF_Q, headers=w["nhm_staff"]))
    # HMC still sees it, read-only.
    assert client.get(f"{HMC_Q}/{c['id']}", headers=w["hmc_ab2"]).json()["can_act"] is False
    assert client.patch(f"{HMC_Q}/{c['id']}/status", headers=w["hmc_ab2"],
                        json={"status": "in_progress", "remark": "x"}).status_code == 409
    assert client.post(f"{HMC_Q}/{c['id']}/escalate", headers=w["hmc_ab2"], json={"reason": "again please"}).status_code == 409
    # Student sees that it was escalated; the history records it with the reason.
    mine = client.get(f"/api/v1/complaints/{c['id']}", headers=w["student"]).json()
    assert mine["handling_level"] == "staff" and mine["escalated_at"]
    rows = db.query(ComplaintStatusHistory).filter_by(complaint_id=c["id"]).all()
    assert any("Escalated to hostel staff by HMC" in (h.remark or "") for h in rows)
    # Hostel staff handle it as before.
    done = client.patch(f"{STAFF_Q}/{c['id']}/status", headers=w["ohm_staff"], json={"status": "in_progress", "remark": "On it."})
    assert done.status_code == 200 and done.json()["escalation_reason"]


def test_resolved_complaints_cannot_be_escalated_and_reopen_returns_to_the_same_level(client, db, w):
    c = raise_at(client, db, w, "OHM", "A", "2")
    for target in ("in_progress", "resolved"):
        client.patch(f"{HMC_Q}/{c['id']}/status", headers=w["hmc_ab2"], json={"status": target, "remark": "Done."})
    assert client.post(f"{HMC_Q}/{c['id']}/escalate", headers=w["hmc_ab2"], json={"reason": "too late now"}).status_code == 409
    reopened = client.post(f"/api/v1/complaints/{c['id']}/reopen", headers=w["student"], json={"remark": "Still broken."})
    assert reopened.status_code == 200, reopened.text
    assert db.get(Complaint, c["id"]).handling_level == "hmc"
    assert c["id"] in ids(client.get(f"{HMC_Q}?status=reopened", headers=w["hmc_ab2"]))
    assert client.post(f"{HMC_Q}/{c['id']}/escalate", headers=w["hmc_ab2"], json={"reason": "Reopened twice now"}).status_code == 200


def test_hmc_member_cannot_reach_other_groups_or_staff_routes(client, db, w):
    other = raise_at(client, db, w, "OHM", "C", "2")
    h = w["hmc_ab2"]
    assert client.get(f"{HMC_Q}/{other['id']}", headers=h).status_code == 404
    assert client.patch(f"{HMC_Q}/{other['id']}/status", headers=h, json={"status": "in_progress", "remark": "x"}).status_code == 404
    assert client.post(f"{HMC_Q}/{other['id']}/escalate", headers=h, json={"reason": "not mine at all"}).status_code == 404
    assert client.get(f"/api/v1/complaints/{other['id']}/history", headers=h).status_code == 404
    for path in (STAFF_Q, "/api/v1/staff/residences", "/api/v1/hmc/publication-requests", "/api/v1/admin/complaints",
                 GROUPS, "/api/v1/feeds/hostel", "/api/v1/complaints/me"):
        assert client.get(path, headers=h).status_code in (403, 404), path
    assert submit(client, h, w["hostel"], "HMC cannot raise", floor_id=floor(db, "OHM", "A", "2").id).status_code == 403
    # An HMC account with no linked group sees nothing.
    assert client.get(HMC_Q, headers=w["hmc_spare"]).json() == []
    assert client.get("/api/v1/hmc-member/me", headers=w["hmc_spare"]).json() == {"groups": []}
    # Students and staff cannot use HMC member routes.
    for headers in (w["student"], w["ohm_staff"], w["admin"]):
        assert client.get(HMC_Q, headers=headers).status_code == 403


def test_hmc_me_lists_the_linked_groups(client, db, w):
    me = client.get("/api/v1/hmc-member/me", headers=w["hmc_ab2"])
    assert me.status_code == 200
    (group,) = me.json()["groups"]
    assert (group["hostel_name"], group["wings"], group["floor_name"]) == ("Old Hostel for Men", ["A", "B"], "Floor 2")


# --- Member management -----------------------------------------------------------------

def test_hostel_staff_link_and_remove_hmc_accounts_only_in_their_hostels(client, db, w):
    e2 = group_of(db, "OHM", "E", "2")
    l1 = group_of(db, "NHM", "L", "1")
    spare = w["hmc_spare_user"]
    listing = client.get(GROUPS, headers=w["ohm_staff"])
    assert listing.status_code == 200 and {g["group"]["hostel_name"] for g in listing.json()} == {"Old Hostel for Men"}
    assert len(listing.json()) == 12
    assert {a["email"] for a in client.get(f"{GROUPS}/accounts", headers=w["ohm_staff"]).json()} >= {spare.email}

    linked = client.post(f"{GROUPS}/{e2.id}/members", headers=w["ohm_staff"], json={"user_id": spare.id})
    assert linked.status_code == 201 and [m["id"] for m in linked.json()["members"]] == [spare.id]
    assert client.post(f"{GROUPS}/{e2.id}/members", headers=w["ohm_staff"], json={"user_id": spare.id}).status_code == 409
    assert client.post(f"{GROUPS}/{l1.id}/members", headers=w["ohm_staff"], json={"user_id": spare.id}).status_code == 404
    # Only HMC accounts can be linked.
    student_id = client.get("/api/v1/users/me", headers=w["student"]).json()["id"]
    assert client.post(f"{GROUPS}/{e2.id}/members", headers=w["ohm_staff"], json={"user_id": student_id}).status_code == 422
    # New E/2 complaints now go to HMC.
    c = raise_at(client, db, w, "OHM", "F", "2")
    assert c["handling_level"] == "hmc" and c["id"] in ids(client.get(HMC_Q, headers=w["hmc_spare"]))

    removed = client.post(f"{GROUPS}/{e2.id}/members/{spare.id}/remove", headers=w["ohm_staff"])
    assert removed.status_code == 204
    # Without a member, the open complaint shows up for Hostel staff and HMC loses access.
    assert c["id"] in ids(client.get(STAFF_Q, headers=w["ohm_staff"]))
    assert client.get(f"{HMC_Q}/{c['id']}", headers=w["hmc_spare"]).status_code == 404
    assert client.post(f"{GROUPS}/{e2.id}/members/{spare.id}/remove", headers=w["ohm_staff"]).status_code == 404


def test_member_management_is_refused_to_non_hostel_staff_students_and_hmc(client, db, w):
    e2 = group_of(db, "OHM", "E", "2")
    for who in ("it_staff", "student", "hmc_ab2"):
        assert client.get(GROUPS, headers=w[who]).status_code == 403, who
        assert client.post(f"{GROUPS}/{e2.id}/members", headers=w[who],
                           json={"user_id": w["hmc_spare_user"].id}).status_code == 403, who
    # Admins manage every hostel.
    assert len(client.get(GROUPS, headers=w["admin"]).json()) == 23
