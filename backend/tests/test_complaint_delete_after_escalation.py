"""A student cannot delete a complaint once HMC has escalated it.

Escalation keeps the status 'submitted' but is handling: deleting the complaint
would also erase its history. Untouched complaints can still be deleted by the
owner within the delete window.

Run just this file:   pytest tests/test_complaint_delete_after_escalation.py -v
"""
from app.models.complaint_status_history import ComplaintStatusHistory
from sprint3_hmc_world import submit
from test_hmc_escalation import HMC_Q, w  # noqa: F401  (w is a fixture)
from test_hmc_final_policy import floor


def _hmc_complaint(client, db, w):
    r = submit(client, w["student"], w["hostel"], "Corridor tube light not working",
               is_public=True, floor_id=floor(db, "OHM", "A", "2").id)
    assert r.status_code == 201, r.text
    c = r.json()
    assert c["handling_level"] == "hmc"
    return c["id"]


def test_untouched_hmc_complaint_can_still_be_deleted_by_owner(client, db, w):
    cid = _hmc_complaint(client, db, w)
    assert client.get(f"/api/v1/complaints/{cid}", headers=w["student"]).json()["delete_deadline"] is not None
    assert client.delete(f"/api/v1/complaints/{cid}", headers=w["student"]).status_code == 204


def test_escalated_complaint_cannot_be_deleted_and_keeps_history(client, db, w):
    cid = _hmc_complaint(client, db, w)
    r = client.post(f"{HMC_Q}/{cid}/escalate", headers=w["hmc_ab2"], json={"reason": "Needs an electrician"})
    assert r.status_code == 200, r.text
    assert r.json()["status"] == "submitted"  # escalation does not change the lifecycle status
    history_before = db.query(ComplaintStatusHistory).filter_by(complaint_id=cid).count()
    assert history_before >= 2  # created + escalated

    detail = client.get(f"/api/v1/complaints/{cid}", headers=w["student"]).json()
    assert detail["delete_deadline"] is None  # the UI must not offer Delete

    res = client.delete(f"/api/v1/complaints/{cid}", headers=w["student"])
    assert res.status_code == 409, res.text
    assert "escalated" in res.json()["detail"].lower()
    assert db.query(ComplaintStatusHistory).filter_by(complaint_id=cid).count() == history_before
