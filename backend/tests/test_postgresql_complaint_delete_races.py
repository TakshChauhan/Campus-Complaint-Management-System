"""PostgreSQL races between a student deleting a complaint and staff/HMC acting on it.

Each test pauses one transaction right after it has locked or changed the
complaint row, starts the other action, checks that it is really waiting, then
lets both finish. Whatever the order, the result must match one of the two
serial orders: either the complaint is gone and the other action is refused, or
the action is kept (with its history) and the delete is refused.

    CCMS_DISPOSABLE_TEST_POSTGRES_URL=postgresql+psycopg://... \
        pytest tests/test_postgresql_complaint_delete_races.py -v
"""
import threading
import time
import uuid

import pytest
from fastapi import HTTPException
from sqlalchemy.orm import sessionmaker

from app.models.complaint import Complaint
from app.models.complaint_comment import ComplaintComment
from app.models.complaint_status_history import ComplaintStatusHistory
from app.models.department import Department
from app.models.hmc_group_moderator import HMCGroupModerator
from app.models.user import User
from app.schemas.staff import StaffComplaintStatusUpdate
from app.services import comment_service, complaint_lifecycle_service, complaint_service, hmc_service
from test_hmc_escalation import group_of
from test_hmc_final_policy import floor, init_groups, load_structure
from test_postgresql_concurrency import pg_engine, pg_session_factory, pytestmark  # noqa: F401

PAUSE_TIMEOUT = 15
SETTLE_SECONDS = 0.7


class Pause:
    def __init__(self, name: str) -> None:
        self.name = name
        self.reached = threading.Event()
        self.go = threading.Event()

    def __call__(self) -> None:
        if threading.current_thread().name == self.name:
            self.reached.set()
            assert self.go.wait(PAUSE_TIMEOUT), f"{self.name} was never released"


def _start(name: str, fn):
    box: dict = {}

    def run():
        try:
            box["result"] = fn()
        except BaseException as exc:  # noqa: BLE001
            box["error"] = exc

    thread = threading.Thread(target=run, name=name, daemon=True)
    thread.start()
    return thread, box


def _race(first_name, first_fn, second_name, second_fn, pause):
    """Run first until its pause, start second, confirm second waits, then release."""
    first, first_box = _start(first_name, first_fn)
    assert pause.reached.wait(PAUSE_TIMEOUT), f"{first_name} never reached its pause"
    second, second_box = _start(second_name, second_fn)
    time.sleep(SETTLE_SECONDS)
    waited = second.is_alive()
    pause.go.set()
    for thread in (first, second):
        thread.join(timeout=60)
    assert not first.is_alive() and not second.is_alive(), "a transaction never finished"
    return first_box, second_box, waited


@pytest.fixture(scope="module")
def world(pg_engine):
    pg_session_factory = sessionmaker(autocommit=False, autoflush=False, bind=pg_engine)
    s = pg_session_factory()
    try:
        load_structure(s)
        init_groups(s)
        tag = uuid.uuid4().hex[:8]
        hostel = Department(name="Hostel", description="race", is_active=True)
        it = Department(name=f"IT Services {tag}", description="race", is_active=True)
        s.add_all([hostel, it])
        s.flush()

        def user(name, role, dep=None):
            u = User(name=name, email=f"{name}.{tag}@campus.edu", password_hash=None,
                     role=role, is_active=True, department_id=dep)
            s.add(u)
            s.flush()
            return u

        student = user("race.student", "student")
        warden = user("race.warden", "staff", hostel.id)
        hmc = user("race.hmc", "hmc")
        it_staff = user("race.it", "staff", it.id)
        ab2 = group_of(s, "OHM", "A", "2")
        s.add(HMCGroupModerator(hmc_group_id=ab2.id, user_id=hmc.id, assigned_by_user_id=warden.id))
        s.commit()
        return {
            "factory": pg_session_factory, "student": student.id, "hmc": hmc.id, "it_staff": it_staff.id,
            "hostel": hostel.id, "it": it.id, "group": ab2.id, "floor": floor(s, "OHM", "A", "2").id,
        }
    finally:
        s.close()


def _complaint(world, *, hmc_level: bool) -> int:
    s = world["factory"]()
    try:
        c = Complaint(
            title="Corridor tube light not working",
            description="The corridor light near room 204 has been off for two days.",
            department_id=world["hostel"] if hmc_level else world["it"],
            created_by_id=world["student"], status="submitted", is_public=False,
        )
        if hmc_level:
            c.handling_level, c.hmc_group_id, c.floor_id = "hmc", world["group"], world["floor"]
        s.add(c)
        s.flush()
        s.add(ComplaintStatusHistory(complaint_id=c.id, from_status=None, to_status="submitted",
                                     actor_id=world["student"], remark="Complaint submitted"))
        s.commit()
        return c.id
    finally:
        s.close()


def _state(world, cid):
    s = world["factory"]()
    try:
        c = s.get(Complaint, cid)
        history = s.query(ComplaintStatusHistory).filter_by(complaint_id=cid).count()
        comments = s.query(ComplaintComment).filter_by(complaint_id=cid).count()
        return c, history, comments
    finally:
        s.close()


def _in_session(world, fn):
    def run():
        s = world["factory"]()
        try:
            return fn(s)
        finally:
            s.close()
    return run


def _delete(world, cid):
    return _in_session(world, lambda s: complaint_service.delete_my_complaint(s, world["student"], cid))


def _hmc_action(world, cid, action):
    def run(s):
        member = s.get(User, world["hmc"])
        if action == "escalate":
            return hmc_service.escalate_member_complaint(s, member, cid, "Needs an electrician")
        return hmc_service.update_member_complaint_status(
            s, member, cid, StaffComplaintStatusUpdate(status="in_progress", remark="Looking into it"))
    return _in_session(world, run)


def _staff_update(world, cid):
    def run(s):
        staff = s.get(User, world["it_staff"])
        return complaint_lifecycle_service.update_department_complaint_status(
            s, staff, cid, StaffComplaintStatusUpdate(status="in_progress", remark="Technician assigned"))
    return _in_session(world, run)


def _pause_delete_after_lock(monkeypatch):
    pause = Pause("delete")
    real = complaint_service.complaint_delete_deadline

    def paused(complaint):
        pause()  # the complaint row is locked FOR UPDATE at this point
        return real(complaint)

    monkeypatch.setattr(complaint_service, "complaint_delete_deadline", paused)
    return pause


def _pause_history_write(monkeypatch, module, name):
    pause = Pause(name)
    real = module.ComplaintStatusHistory

    def paused(**kwargs):
        pause()  # the conditional UPDATE has run; nothing is committed yet
        return real(**kwargs)

    monkeypatch.setattr(module, "ComplaintStatusHistory", paused)
    return pause


def _conflict(box):
    err = box.get("error")
    assert isinstance(err, HTTPException) and err.status_code == 409, repr(err)
    return err.detail


@pytest.mark.parametrize("action", ["escalate", "status"])
def test_postgresql_delete_first_then_hmc_action_is_refused(world, monkeypatch, action):
    cid = _complaint(world, hmc_level=True)
    pause = _pause_delete_after_lock(monkeypatch)
    delete_box, hmc_box, waited = _race("delete", _delete(world, cid), "hmc", _hmc_action(world, cid, action), pause)

    assert waited, "the HMC action did not wait for the delete's row lock"
    assert "error" not in delete_box, repr(delete_box.get("error"))
    assert "changed" in _conflict(hmc_box).lower()
    complaint, history, _ = _state(world, cid)
    assert complaint is None and history == 0


@pytest.mark.parametrize("action", ["escalate", "status"])
def test_postgresql_hmc_action_first_then_delete_is_refused_and_history_kept(world, monkeypatch, action):
    cid = _complaint(world, hmc_level=True)
    pause = _pause_history_write(monkeypatch, hmc_service, "hmc")
    hmc_box, delete_box, waited = _race("hmc", _hmc_action(world, cid, action), "delete", _delete(world, cid), pause)

    assert waited, "the delete did not wait for the HMC transaction"
    assert "error" not in hmc_box, repr(hmc_box.get("error"))
    detail = _conflict(delete_box).lower()
    assert ("escalated" in detail) if action == "escalate" else ("being handled" in detail)
    complaint, history, _ = _state(world, cid)
    assert complaint is not None and history == 2
    assert (complaint.escalated_at is not None) if action == "escalate" else (complaint.status == "in_progress")


def test_postgresql_delete_first_then_staff_status_update_is_refused(world, monkeypatch):
    cid = _complaint(world, hmc_level=False)
    pause = _pause_delete_after_lock(monkeypatch)
    delete_box, staff_box, waited = _race("delete", _delete(world, cid), "staff", _staff_update(world, cid), pause)

    assert waited
    assert "error" not in delete_box, repr(delete_box.get("error"))
    assert "changed" in _conflict(staff_box).lower()
    assert _state(world, cid)[0] is None


def test_postgresql_staff_status_update_first_then_delete_is_refused_and_history_kept(world, monkeypatch):
    cid = _complaint(world, hmc_level=False)
    pause = _pause_history_write(monkeypatch, complaint_lifecycle_service, "staff")
    staff_box, delete_box, waited = _race("staff", _staff_update(world, cid), "delete", _delete(world, cid), pause)

    assert waited
    assert "error" not in staff_box, repr(staff_box.get("error"))
    assert "being handled" in _conflict(delete_box).lower()
    complaint, history, _ = _state(world, cid)
    assert complaint.status == "in_progress" and history == 2


def test_postgresql_staff_comment_racing_a_delete_gets_404_not_a_server_error(world, monkeypatch):
    cid = _complaint(world, hmc_level=False)
    pause = _pause_delete_after_lock(monkeypatch)

    def comment(s):
        staff = s.get(User, world["it_staff"])
        return comment_service.add_staff_comment(s, staff, cid, "We will send someone today.")

    delete_box, comment_box, waited = _race("delete", _delete(world, cid), "comment", _in_session(world, comment), pause)

    assert waited, "the comment insert did not wait for the delete's row lock"
    assert "error" not in delete_box, repr(delete_box.get("error"))
    err = comment_box.get("error")
    assert isinstance(err, HTTPException) and err.status_code == 404, repr(err)
    complaint, _, comments = _state(world, cid)
    assert complaint is None and comments == 0
