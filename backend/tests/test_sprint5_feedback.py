"""S5-08 feedback API contract and validation tests."""
from datetime import datetime, timezone

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.complaint import Complaint
from app.models.complaint_feedback import ComplaintFeedback
from app.models.user import User
from tests.test_hostel_scoped_staff_access import _auth_headers, scoped_world  # noqa: F401


def _resolve(db: Session, complaint: Complaint) -> None:
    complaint.status = "resolved"
    complaint.resolved_at = datetime.now(timezone.utc)
    db.commit()


def test_feedback_lifecycle_owner_only_once_for_life(client: TestClient, db: Session, scoped_world: dict):
    headers = _auth_headers(scoped_world["users"]["student"])
    complaint = scoped_world["complaints"]["it"]
    url = f"/api/v1/complaints/{complaint.id}/feedback"
    assert client.get(url, headers=headers).json() is None
    assert client.post(url, json={"rating": 4}, headers=headers).status_code == 409
    _resolve(db, complaint)
    response = client.post(url, json={"rating": 5, "comment": "  Fixed quickly.  "}, headers=headers)
    assert response.status_code == 201, response.text
    assert response.json()["comment"] == "Fixed quickly."
    assert client.post(url, json={"rating": 1}, headers=headers).status_code == 409
    complaint.status = "reopened"
    db.commit()
    _resolve(db, complaint)
    assert client.post(url, json={"rating": 2}, headers=headers).status_code == 409
    assert db.query(ComplaintFeedback).filter_by(complaint_id=complaint.id).count() == 1


@pytest.mark.parametrize("rating", [0, 6, "3", 3.0, True, None])
def test_feedback_rating_is_strict_integer(client: TestClient, db: Session, scoped_world: dict, rating):
    complaint = scoped_world["complaints"]["it"]
    _resolve(db, complaint)
    response = client.post(
        f"/api/v1/complaints/{complaint.id}/feedback",
        json={"rating": rating},
        headers=_auth_headers(scoped_world["users"]["student"]),
    )
    assert response.status_code == 422


def test_feedback_comment_trimmed_before_limit(client: TestClient, db: Session, scoped_world: dict):
    complaint = scoped_world["complaints"]["it"]
    _resolve(db, complaint)
    headers = _auth_headers(scoped_world["users"]["student"])
    response = client.post(
        f"/api/v1/complaints/{complaint.id}/feedback",
        json={"rating": 3, "comment": " " + "x" * 500 + " "},
        headers=headers,
    )
    assert response.status_code == 201, response.text
    assert response.json()["comment"] == "x" * 500


def test_feedback_integrity_error_rolls_back_and_returns_409(
    client: TestClient, db: Session, scoped_world: dict, monkeypatch: pytest.MonkeyPatch
):
    complaint = scoped_world["complaints"]["it"]
    complaint_id = complaint.id
    _resolve(db, complaint)

    def fail_commit():
        raise IntegrityError("INSERT complaint_feedback", {}, Exception("unique complaint_id"))

    monkeypatch.setattr(db, "commit", fail_commit)
    response = client.post(
        f"/api/v1/complaints/{complaint_id}/feedback",
        json={"rating": 4},
        headers=_auth_headers(scoped_world["users"]["student"]),
    )
    assert response.status_code == 409
    assert db.query(ComplaintFeedback).filter_by(complaint_id=complaint_id).count() == 0


def test_feedback_non_owner_is_hidden_and_non_student_forbidden(
    client: TestClient, db: Session, scoped_world: dict
):
    complaint = scoped_world["complaints"]["it"]
    _resolve(db, complaint)
    other = User(name="Other Student", email="other.feedback@student.campus.edu", role="student", is_active=True)
    db.add(other)
    db.commit()
    url = f"/api/v1/complaints/{complaint.id}/feedback"
    assert client.get(url, headers=_auth_headers(other)).status_code == 404
    assert client.post(url, json={"rating": 3}, headers=_auth_headers(other)).status_code == 404
    assert client.post(url, json={"rating": 3}).status_code == 401
