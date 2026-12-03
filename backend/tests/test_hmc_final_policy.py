"""Final HMC group policy (Nov 2026) on the real DAU hostel structure.

These tests load the unchanged ``app/scripts/data/dau_hostels.csv`` with the
production importer, create the canonical HMC groups with
``scripts/init_hmc_groups.py`` and then check, through the HTTP API, who can see
what:

* OHM A-B, C-D, E-F, G-H; NHM L-R, M-P; HFW J-K -> 23 groups, 46 mappings.
* A verified resident sees only the group their verified residence floor maps
  to. Pending, rejected or missing residences and unmapped floors grant nothing.
* A report about the student's own group auto-publishes; any other group goes to
  staff/admin review and, once approved, is visible to the affected group only.
* Hostel-located complaints are HMC-scoped whatever the department; private
  complaints never appear in a feed.

Run just this file:   pytest tests/test_hmc_final_policy.py -v
"""
from pathlib import Path

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.db.base import Base
from app.models.hmc_group import HMCGroup, HMCGroupFloor
from app.models.hostel import Hostel
from app.models.hostel_floor import HostelFloor
from app.models.hostel_wing import HostelWing
from app.models.student_residence import StudentResidence
from app.services.public_feed_service import valid_hmc_group
from scripts import import_hostel_structure as importer
from scripts import init_hmc_groups as init
from sprint3_hmc_world import headers_for, make_user, set_residence, submit

HOSTEL_FEED = "/api/v1/feeds/hostel"
GROUP_INFO = "/api/v1/feeds/hostel/group"
QUEUE = "/api/v1/hmc/publication-requests"
MY_RESIDENCE = "/api/v1/users/me/residence"
RESIDENCE_QUEUE = "/api/v1/staff/residences"
CSV = init.DEFAULT_CSV

EXPECTED_PAIRS = {
    "OHM": [("A", "B"), ("C", "D"), ("E", "F"), ("G", "H")],
    "NHM": [("L", "R"), ("M", "P")],
    "HFW": [("J", "K")],
}
EXPECTED_FLOORS = {"OHM": ["G", "1", "2"], "NHM": ["G", "1", "2", "3"], "HFW": ["G", "1", "2"]}


def decision(complaint_id):
    return f"{QUEUE}/{complaint_id}/decision"


def ids(response):
    assert response.status_code == 200, response.text
    return {item["id"] for item in response.json()}


def load_structure(db):
    importer.import_rows(db, importer.read_rows(CSV))
    db.commit()


def init_groups(db):
    report = init.analyse(db, CSV)
    assert report.conflicts == []
    created = init.apply(db, report)
    db.commit()
    return report, created


def floor(db, hostel, wing, code):
    return (
        db.query(HostelFloor).join(HostelWing)
        .filter(HostelWing.code == f"{hostel}-{wing}", HostelFloor.code == code)
        .one()
    )


# --------------------------------------------------------------------------- #
# 1. Initialization command
# --------------------------------------------------------------------------- #

def test_dau_csv_plans_exactly_the_23_canonical_groups_and_46_mappings():
    planned, problems = init.plan_from_csv(CSV)
    assert problems == []
    assert len(planned) == 23
    assert 2 * len(planned) == 46
    got = {(p.hostel_code, p.wing_letters, p.floor_code) for p in planned}
    expected = {(h, pair, f) for h, pairs in EXPECTED_PAIRS.items() for pair in pairs for f in EXPECTED_FLOORS[h]}
    assert got == expected
    names = {p.name for p in planned}
    assert "Old Hostel for Men Floor 2 HMC Wings A-B" in names
    assert not any("L-M" in n or "P-R" in n or "R-L" in n for n in names)  # never the old demo pairing


def test_apply_creates_23_groups_and_46_mappings_then_is_idempotent(db):
    load_structure(db)
    first, (groups, mappings) = init_groups(db)
    assert (len(first.groups_to_create), len(first.mappings_to_create)) == (23, 46)
    assert (groups, mappings) == (23, 46)
    assert db.query(HMCGroup).count() == 23 and db.query(HMCGroupFloor).count() == 46
    # Every floor in the CSV has exactly one group, and every group passes the pairing rules.
    assert db.query(HMCGroupFloor.floor_id).distinct().count() == db.query(HostelFloor).count() == 46
    assert all(valid_hmc_group(db, g) for g in db.query(HMCGroup).all())

    second = init.analyse(db, CSV)
    assert second.conflicts == []
    assert (second.groups_to_create, second.mappings_to_create) == ([], [])
    assert (second.already_correct_groups, second.already_correct_mappings) == (23, 46)
    assert init.apply(db, second) == (0, 0)
    db.commit()
    assert db.query(HMCGroup).count() == 23 and db.query(HMCGroupFloor).count() == 46


def test_init_never_creates_changes_or_verifies_residences(db):
    load_structure(db)
    student = make_user(db, "pending.resident", "student")
    set_residence(db, student, floor(db, "OHM", "A", "2"), None, status="pending")
    init_groups(db)
    residences = db.query(StudentResidence).all()
    assert len(residences) == 1
    assert (residences[0].status, residences[0].verified_by_id, residences[0].verified_at) == ("pending", None, None)


def test_existing_conflicting_mapping_is_reported_and_never_overwritten(db):
    load_structure(db)
    nhm = db.query(Hostel).filter_by(code="NHM").one()
    wrong = HMCGroup(name="NHM Floor 1 wrong L-M", hostel_id=nhm.id, floor_code="1", is_active=True)
    db.add(wrong)
    db.flush()
    l1, m1 = floor(db, "NHM", "L", "1"), floor(db, "NHM", "M", "1")
    db.add_all([HMCGroupFloor(hmc_group_id=wrong.id, floor_id=l1.id), HMCGroupFloor(hmc_group_id=wrong.id, floor_id=m1.id)])
    db.commit()

    report = init.analyse(db, CSV)
    assert any("NHM/NHM-L/1" in c and "not overwritten" in c for c in report.conflicts)
    assert any("NHM/NHM-M/1" in c and "not overwritten" in c for c in report.conflicts)
    with pytest.raises(RuntimeError):
        init.apply(db, report)
    assert {m.hmc_group_id for m in db.query(HMCGroupFloor).all()} == {wrong.id}
    assert db.query(HMCGroup).count() == 1
    # The wrongly paired group also fails closed at read time (L-M is not a DAU pair).
    assert valid_hmc_group(db, wrong) is False


def test_inactive_existing_group_and_missing_structure_are_conflicts(db):
    report = init.analyse(db, CSV)  # nothing imported yet
    assert report.conflicts and all("is missing" in c for c in report.conflicts)
    assert report.groups_to_create == []

    load_structure(db)
    init_groups(db)
    group = db.query(HMCGroup).filter_by(name="Hostel for Women Ground HMC Wings J-K").one()
    group.is_active = False
    db.commit()
    assert any("inactive" in c for c in init.analyse(db, CSV).conflicts)


def test_cli_dry_run_changes_nothing_and_apply_is_repeatable(tmp_path, monkeypatch, capsys):
    engine = create_engine(f"sqlite:///{tmp_path / 'hmc.db'}")
    Base.metadata.create_all(engine)
    Session = sessionmaker(bind=engine)
    session = Session()
    importer.import_rows(session, importer.read_rows(CSV))
    session.commit()
    session.close()
    monkeypatch.setattr(init, "SessionLocal", Session)
    try:
        assert init.main([]) == 0
        assert "Dry run only" in capsys.readouterr().out
        check = Session()
        assert check.query(HMCGroup).count() == 0
        check.close()

        assert init.main(["--apply"]) == 0
        assert "created 23 groups and 46 mappings" in capsys.readouterr().out
        assert init.main(["--apply"]) == 0
        assert "created 0 groups and 0 mappings" in capsys.readouterr().out
        check = Session()
        assert (check.query(HMCGroup).count(), check.query(HMCGroupFloor).count()) == (23, 46)
        # A conflict makes the command exit 2 without changing anything.
        mapping = check.query(HMCGroupFloor).first()
        mapping_group = mapping.hmc_group_id
        other_id = check.query(HMCGroup).filter(HMCGroup.id != mapping_group).first().id
        mapping.hmc_group_id = other_id
        check.commit()
        check.close()
        assert init.main(["--apply"]) == 2
        assert "not overwritten" in capsys.readouterr().out
        check = Session()
        assert check.query(HMCGroupFloor).filter_by(hmc_group_id=other_id).count() == 3
        check.close()
    finally:
        Base.metadata.drop_all(engine)
        engine.dispose()


# --------------------------------------------------------------------------- #
# 2. Visibility on the DAU structure
# --------------------------------------------------------------------------- #

@pytest.fixture
def dau(db, seeded_departments, admin_user):
    load_structure(db)
    init_groups(db)
    return {"hostel": seeded_departments["hostel"].id, "it": seeded_departments["it"].id, "admin": admin_user}


def resident(db, dau, key, hostel, wing, code, status="verified"):
    user = make_user(db, key, "student")
    set_residence(db, user, floor(db, hostel, wing, code), dau["admin"] if status != "pending" else None, status=status)
    return headers_for(user)


@pytest.mark.parametrize("home,target,same_group", [
    (("OHM", "A", "2"), ("OHM", "A", "2"), True),    # same floor
    (("OHM", "A", "2"), ("OHM", "B", "2"), True),    # paired wing, same floor
    (("OHM", "A", "2"), ("OHM", "A", "1"), False),   # same wing, different floor
    (("OHM", "A", "2"), ("OHM", "C", "2"), False),   # different pair, same floor level
    (("OHM", "A", "2"), ("NHM", "L", "2"), False),   # different hostel, same floor code
    (("NHM", "L", "1"), ("NHM", "R", "1"), True),    # NHM pair L-R
    (("NHM", "L", "1"), ("NHM", "M", "1"), False),   # L and M are different groups
    (("NHM", "M", "3"), ("NHM", "P", "3"), True),    # NHM pair M-P, top floor
    (("NHM", "R", "G"), ("NHM", "P", "G"), False),
    (("HFW", "J", "G"), ("HFW", "K", "G"), True),    # HFW pair J-K
    (("HFW", "K", "2"), ("HFW", "J", "1"), False),
])
def test_auto_publish_and_visibility_follow_the_canonical_pairs(client, db, dau, home, target, same_group):
    reporter = resident(db, dau, "reporter", *home)
    groupmate = resident(db, dau, "groupmate", *home)
    target_resident = resident(db, dau, "target.resident", *target)
    created = submit(client, reporter, dau["hostel"], "Corridor light broken",
                     floor_id=floor(db, *target).id)
    assert created.status_code == 201, created.text
    cid = created.json()["id"]
    assert created.json()["publication_status"] == ("published" if same_group else "pending_review")
    assert (cid in ids(client.get(HOSTEL_FEED, headers=groupmate))) is same_group
    assert (cid in ids(client.get(HOSTEL_FEED, headers=target_resident))) is same_group

    if not same_group:
        approved = client.post(decision(cid), json={"decision": "approved"}, headers=headers_for(dau["admin"]))
        assert approved.status_code == 200, approved.text
        # After review: the affected group sees it; the reporter's own (other) group does not.
        assert cid in ids(client.get(HOSTEL_FEED, headers=target_resident))
        assert cid not in ids(client.get(HOSTEL_FEED, headers=groupmate))
        assert client.get(f"/api/v1/feeds/items/{cid}", headers=groupmate).status_code == 404
    # The reporter always keeps their own complaint in My Complaints.
    assert client.get(f"/api/v1/complaints/{cid}", headers=reporter).status_code == 200


@pytest.mark.parametrize("state,access", [
    ("pending", "residence_pending"), ("rejected", "residence_rejected"), ("none", "residence_missing"),
])
def test_pending_rejected_or_missing_residence_grants_nothing(client, db, dau, state, access):
    published = submit(client, resident(db, dau, "owner", "OHM", "E", "1"), dau["hostel"], "Wing E tap leak",
                       floor_id=floor(db, "OHM", "E", "1").id).json()
    assert published["publication_status"] == "published"
    if state == "none":
        headers = headers_for(make_user(db, "nobody", "student"))
    else:
        headers = resident(db, dau, "unverified", "OHM", "E", "1", status=state)
    assert client.get(GROUP_INFO, headers=headers).json() == {"access": access, "group": None}
    feed = client.get(HOSTEL_FEED, headers=headers)
    assert feed.status_code == 403 and feed.json()["detail"]["code"] == "residence_not_verified"
    assert client.get(f"/api/v1/feeds/items/{published['id']}", headers=headers).status_code == 404
    # Their own report about the same floor is not auto-published either.
    own = submit(client, headers, dau["hostel"], "Wing E fan broken", floor_id=floor(db, "OHM", "E", "1").id).json()
    assert own["publication_status"] == "pending_review"


def test_group_endpoint_returns_only_the_callers_own_group(client, db, dau, staff_headers, admin_headers):
    headers = resident(db, dau, "ab2", "OHM", "B", "2")
    info = client.get(GROUP_INFO, headers=headers)
    assert info.status_code == 200
    body = info.json()
    assert body["access"] == "available"
    group = body["group"]
    assert set(group) == {"id", "name", "hostel_name", "wings", "floor_name"}
    assert (group["hostel_name"], group["wings"], group["floor_name"]) == ("Old Hostel for Men", ["A", "B"], "Floor 2")
    # A client-supplied group id never changes the answer.
    other = db.query(HMCGroup).filter(HMCGroup.id != group["id"]).first()
    assert client.get(f"{GROUP_INFO}?hmc_group_id={other.id}&group_id={other.id}", headers=headers).json() == body
    for non_student in (staff_headers, admin_headers):
        assert client.get(GROUP_INFO, headers=non_student).json() == {"access": "not_applicable", "group": None}
    assert client.get(GROUP_INFO).status_code == 401


def test_client_cannot_choose_another_group_or_hostel(client, db, dau):
    headers = resident(db, dau, "gh0", "OHM", "G", "G")
    other = submit(client, resident(db, dau, "ef0", "OHM", "E", "G"), dau["hostel"], "Wing E ground leak",
                   floor_id=floor(db, "OHM", "E", "G").id).json()["id"]
    other_group = db.query(HMCGroupFloor).filter_by(floor_id=floor(db, "OHM", "E", "G").id).one().hmc_group_id
    for query in (f"?hmc_group_id={other_group}", f"?group_id={other_group}", f"?floor_id={floor(db, 'OHM', 'E', 'G').id}",
                  "?scope=hostel"):
        assert other not in ids(client.get(f"{HOSTEL_FEED}{query}", headers=headers))
    hostel_id = db.query(Hostel).filter_by(code="OHM").one().id
    forbidden = client.get(f"{HOSTEL_FEED}?hostel_id={hostel_id}", headers=headers)
    assert forbidden.status_code == 403 and forbidden.json()["detail"]["code"] == "hostel_selection_forbidden"
    assert client.get(f"/api/v1/feeds/items/{other}", headers=headers).status_code == 404


def test_residence_change_removes_access_until_staff_reverify(client, db, dau):
    mover_user = make_user(db, "mover", "student")
    set_residence(db, mover_user, floor(db, "OHM", "A", "2"), dau["admin"])
    mover = headers_for(mover_user)
    old_item = submit(client, resident(db, dau, "a2.mate", "OHM", "A", "2"), dau["hostel"], "Wing A floor 2 leak",
                      floor_id=floor(db, "OHM", "A", "2").id).json()["id"]
    new_item = submit(client, resident(db, dau, "c2.mate", "OHM", "C", "2"), dau["hostel"], "Wing C floor 2 leak",
                      floor_id=floor(db, "OHM", "C", "2").id).json()["id"]
    assert ids(client.get(HOSTEL_FEED, headers=mover)) == {old_item}

    moved = client.patch(MY_RESIDENCE, headers=mover, json={"floor_id": floor(db, "OHM", "D", "2").id})
    assert moved.status_code == 200 and moved.json()["status"] == "pending"
    assert client.get(HOSTEL_FEED, headers=mover).status_code == 403
    assert client.get(GROUP_INFO, headers=mover).json()["access"] == "residence_pending"
    for item in (old_item, new_item):
        assert client.get(f"/api/v1/feeds/items/{item}", headers=mover).status_code == 404

    residence = db.query(StudentResidence).filter_by(student_id=mover_user.id).one()
    approved = client.post(f"{RESIDENCE_QUEUE}/{residence.id}/decision", headers=headers_for(dau["admin"]),
                           json={"decision": "approve"})
    assert approved.status_code == 200, approved.text
    assert ids(client.get(HOSTEL_FEED, headers=mover)) == {new_item}  # D/2 is paired with C/2
    assert client.get(GROUP_INFO, headers=mover).json()["group"]["wings"] == ["C", "D"]


def test_missing_or_inactive_mapping_fails_closed(client, db, dau):
    headers = resident(db, dau, "lr3", "NHM", "L", "3")
    item = submit(client, headers, dau["hostel"], "Wing L floor 3 leak", floor_id=floor(db, "NHM", "L", "3").id).json()
    assert item["publication_status"] == "published"
    group = db.query(HMCGroupFloor).filter_by(floor_id=floor(db, "NHM", "L", "3").id).one().group
    group.is_active = False
    db.commit()
    assert client.get(GROUP_INFO, headers=headers).json() == {"access": "group_unavailable", "group": None}
    feed = client.get(HOSTEL_FEED, headers=headers)
    assert feed.status_code == 403 and feed.json()["detail"]["code"] == "hmc_group_unavailable"
    group.is_active = True
    db.query(HMCGroupFloor).filter_by(floor_id=floor(db, "NHM", "L", "3").id).delete()
    db.commit()
    assert client.get(HOSTEL_FEED, headers=headers).status_code == 403
    # The paired wing is left with half a DAU pair, which is not a valid group: it fails closed too.
    r3 = resident(db, dau, "r3", "NHM", "R", "3")
    closed = client.get(HOSTEL_FEED, headers=r3)
    assert closed.status_code == 403 and closed.json()["detail"]["code"] == "hmc_group_unavailable"
    assert client.get(f"/api/v1/feeds/items/{item['id']}", headers=r3).status_code == 404


def test_hostel_located_complaint_in_another_department_is_hmc_scoped(client, db, dau):
    reporter = resident(db, dau, "it.reporter", "OHM", "A", "1")
    affected = resident(db, dau, "it.affected", "OHM", "D", "1")
    other_floor = resident(db, dau, "it.other.floor", "OHM", "C", "2")
    created = submit(client, reporter, dau["it"], "Wing C floor 1 access point dead",
                     floor_id=floor(db, "OHM", "C", "1").id).json()
    cid = created["id"]
    assert (created["visibility_scope"], created["publication_status"]) == ("hmc_group_public", "pending_review")
    dept_feed = f"/api/v1/feeds/departments/{dau['it']}"
    assert cid not in ids(client.get(dept_feed, headers=affected))
    assert cid in {i["id"] for i in client.get(QUEUE, headers=headers_for(dau["admin"])).json()}
    client.post(decision(cid), json={"decision": "approved"}, headers=headers_for(dau["admin"]))
    assert cid in ids(client.get(HOSTEL_FEED, headers=affected))
    assert cid not in ids(client.get(dept_feed, headers=affected))  # never campus-wide
    for outsider in (reporter, other_floor):
        assert cid not in ids(client.get(HOSTEL_FEED, headers=outsider))


def test_private_hostel_complaints_never_reach_any_feed(client, db, dau, admin_headers):
    owner = resident(db, dau, "private.owner", "HFW", "J", "1")
    mate = resident(db, dau, "private.mate", "HFW", "K", "1")
    created = submit(client, owner, dau["hostel"], "Room lock broken", is_public=False,
                     floor_id=floor(db, "HFW", "J", "1").id).json()
    assert created["publication_status"] == "private"
    for headers in (owner, mate, admin_headers):
        assert created["id"] not in ids(client.get(HOSTEL_FEED, headers=headers))
        assert client.get(f"/api/v1/feeds/items/{created['id']}", headers=headers).status_code == 404
    assert client.get(f"/api/v1/complaints/{created['id']}", headers=mate).status_code in (403, 404)


def test_staff_and_admin_oversight_is_unchanged(client, db, dau, admin_headers, staff_headers):
    a = submit(client, resident(db, dau, "s1", "OHM", "A", "G"), dau["hostel"], "Wing A ground leak",
               floor_id=floor(db, "OHM", "A", "G").id).json()["id"]
    b = submit(client, resident(db, dau, "s2", "HFW", "K", "2"), dau["hostel"], "Wing K floor 2 leak",
               floor_id=floor(db, "HFW", "K", "2").id).json()["id"]
    assert {a, b} <= ids(client.get(HOSTEL_FEED, headers=admin_headers))
    # Non-Hostel staff (the conftest staff user is IT) have no hostel feed or moderation queue.
    assert client.get(HOSTEL_FEED, headers=staff_headers).status_code == 403
    assert client.get(QUEUE, headers=staff_headers).status_code == 403
