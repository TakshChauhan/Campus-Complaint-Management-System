"""Final-evaluation UI requests: student delete window, status summary, admin heatmap."""

from datetime import date, datetime, timedelta, timezone

from app.core.config import settings
from app.models.complaint import Complaint
from app.models.complaint_comment import ComplaintComment
from app.models.complaint_status_history import ComplaintStatusHistory
from app.services.admin_metrics_service import get_daily_complaint_activity


def _complaint(db, *, student_id, department_id, status="submitted", age=timedelta(minutes=5)):
    created = datetime.now(timezone.utc) - age
    complaint = Complaint(
        title="Tap leaking in washroom",
        description="The tap on the second floor washroom keeps leaking all night.",
        department_id=department_id,
        created_by_id=student_id,
        status=status,
        is_public=False,
        created_at=created,
        updated_at=created,
    )
    db.add(complaint)
    db.flush()
    db.add(ComplaintStatusHistory(complaint_id=complaint.id, from_status=None, to_status="submitted",
                                  actor_id=student_id, created_at=created))
    db.commit()
    db.refresh(complaint)
    return complaint


# ---------------------------------------------------------------- delete

def test_created_complaint_can_be_deleted_by_owner(client, db, student_headers, seeded_departments):
    created = client.post(
        "/api/v1/complaints",
        json={"title": "Projector broken in LT-3", "description": "The projector in LT-3 does not turn on at all.",
              "department_id": seeded_departments["it"].id},
        headers=student_headers,
    )
    assert created.status_code == 201, created.text
    cid = created.json()["id"]

    detail = client.get(f"/api/v1/complaints/{cid}", headers=student_headers).json()
    assert detail["delete_deadline"] is not None

    res = client.delete(f"/api/v1/complaints/{cid}", headers=student_headers)
    assert res.status_code == 204
    assert db.query(Complaint).filter(Complaint.id == cid).first() is None
    assert db.query(ComplaintStatusHistory).filter(ComplaintStatusHistory.complaint_id == cid).count() == 0
    assert client.get(f"/api/v1/complaints/{cid}", headers=student_headers).status_code == 404


def test_delete_also_removes_comments(client, db, student_user, student_headers, seeded_departments):
    c = _complaint(db, student_id=student_user.id, department_id=seeded_departments["it"].id)
    db.add(ComplaintComment(complaint_id=c.id, author_id=student_user.id, body="Any update?"))
    db.commit()
    assert client.delete(f"/api/v1/complaints/{c.id}", headers=student_headers).status_code == 204
    assert db.query(ComplaintComment).filter(ComplaintComment.complaint_id == c.id).count() == 0


def test_delete_blocked_after_window(client, db, student_user, student_headers, seeded_departments):
    c = _complaint(db, student_id=student_user.id, department_id=seeded_departments["it"].id,
                   age=timedelta(minutes=settings.COMPLAINT_DELETE_WINDOW_MINUTES + 1))
    detail = client.get(f"/api/v1/complaints/{c.id}", headers=student_headers).json()
    assert detail["delete_deadline"] is None
    res = client.delete(f"/api/v1/complaints/{c.id}", headers=student_headers)
    assert res.status_code == 409
    assert db.query(Complaint).filter(Complaint.id == c.id).first() is not None


def test_delete_blocked_once_staff_acted(client, db, student_user, student_headers, seeded_departments):
    c = _complaint(db, student_id=student_user.id, department_id=seeded_departments["it"].id, status="in_progress")
    assert client.delete(f"/api/v1/complaints/{c.id}", headers=student_headers).status_code == 409


def test_other_student_cannot_delete(client, db, student_user, student_b_headers, seeded_departments):
    c = _complaint(db, student_id=student_user.id, department_id=seeded_departments["it"].id)
    assert client.delete(f"/api/v1/complaints/{c.id}", headers=student_b_headers).status_code == 404
    assert db.query(Complaint).filter(Complaint.id == c.id).first() is not None


def test_staff_and_admin_cannot_use_student_delete(client, db, student_user, staff_headers, admin_headers,
                                                   seeded_departments):
    c = _complaint(db, student_id=student_user.id, department_id=seeded_departments["it"].id)
    assert client.delete(f"/api/v1/complaints/{c.id}", headers=staff_headers).status_code == 403
    assert client.delete(f"/api/v1/complaints/{c.id}", headers=admin_headers).status_code == 403
    assert client.delete(f"/api/v1/complaints/{c.id}").status_code == 401


# ---------------------------------------------------------------- summary

def test_my_complaint_summary_counts_by_status(client, db, student_user, student_b_user, student_headers,
                                               seeded_departments):
    dept = seeded_departments["it"].id
    for st in ("submitted", "in_progress", "in_progress", "resolved", "rejected"):
        _complaint(db, student_id=student_user.id, department_id=dept, status=st)
    _complaint(db, student_id=student_b_user.id, department_id=dept, status="resolved")  # not counted

    data = client.get("/api/v1/complaints/mine/summary", headers=student_headers).json()
    assert data == {"total": 5, "submitted": 1, "in_progress": 2, "resolved": 1, "rejected": 1,
                    "reopened": 0, "closed": 0}


def test_summary_is_student_only(client, admin_headers):
    assert client.get("/api/v1/complaints/mine/summary", headers=admin_headers).status_code == 403


# ---------------------------------------------------------------- admin heatmap

def test_daily_activity_buckets_in_campus_time(db, student_user, seeded_departments):
    dept = seeded_departments["it"].id
    today = date(2026, 12, 3)
    # 2026-12-02 20:00 UTC is 2026-12-03 01:30 in India -> counts for Dec 3.
    for ts in (datetime(2026, 12, 2, 20, 0, tzinfo=timezone.utc),
               datetime(2026, 12, 3, 5, 0, tzinfo=timezone.utc),
               datetime(2026, 12, 1, 6, 0, tzinfo=timezone.utc)):
        db.add(Complaint(title="t" * 10, description="d" * 30, department_id=dept, created_by_id=student_user.id,
                         status="submitted", is_public=False, created_at=ts, updated_at=ts))
    db.commit()

    data = get_daily_complaint_activity(db, days=7, today=today)
    assert len(data["days"]) == 7
    assert data["end_date"] == "2026-12-03" and data["start_date"] == "2026-11-27"
    by_day = {d["date"]: d["count"] for d in data["days"]}
    assert by_day["2026-12-03"] == 2
    assert by_day["2026-12-01"] == 1
    assert by_day["2026-12-02"] == 0
    assert data["total"] == 3 and data["max_count"] == 2


def test_daily_endpoint_admin_only(client, admin_headers, student_headers):
    res = client.get("/api/v1/admin/metrics/daily?days=30", headers=admin_headers)
    assert res.status_code == 200
    assert len(res.json()["days"]) == 30
    assert client.get("/api/v1/admin/metrics/daily", headers=student_headers).status_code == 403
    assert client.get("/api/v1/admin/metrics/daily?days=999", headers=admin_headers).status_code == 422
