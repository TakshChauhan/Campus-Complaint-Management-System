"""PostgreSQL races for password-confirmed email verification (CCMS-09).

Verification takes the same account row lock as password reset and change,
so these flows run one at a time per account and the outcome always matches a
serial order.

    CCMS_DISPOSABLE_TEST_POSTGRES_URL=postgresql+psycopg://... \
        pytest tests/test_postgresql_verification_races.py -v
"""
import secrets
import time
import uuid
from datetime import datetime, timedelta, timezone

import pytest
from fastapi import HTTPException

from app.core.security import get_password_hash, hash_token, verify_password
from app.models.user import User
from app.models.verification_token import EmailVerificationToken
from app.services import auth_service
from app.services import password_reset_service as prs
from test_postgresql_concurrency import pg_engine, pg_session_factory, pytestmark  # noqa: F401
from test_postgresql_password_races import (  # noqa: F401
    PAUSE_TIMEOUT, SETTLE_SECONDS, Pause, _issue_link, _join, _no_email, _start,
)

REGISTERED = "Registered1!"


@pytest.fixture
def unverified(pg_session_factory):
    s = pg_session_factory()
    try:
        user = User(
            name="Pending Student", email=f"pending.{uuid.uuid4().hex[:10]}@dau.ac.in",
            password_hash=get_password_hash(REGISTERED), role="student", is_active=True,
            email_verified=False, email_verification_required=True,
        )
        s.add(user)
        s.flush()
        raw = secrets.token_urlsafe(32)
        s.add(EmailVerificationToken(
            user_id=user.id, token_hash=hash_token(raw),
            expires_at=datetime.now(timezone.utc) + timedelta(minutes=30),
        ))
        s.commit()
        return {"id": user.id, "link": raw}
    finally:
        s.close()


def _run(factory, fn):
    s = factory()
    try:
        return fn(s)
    finally:
        s.close()


def _user(factory, user_id):
    return _run(factory, lambda s: s.get(User, user_id))


def test_postgresql_same_link_submitted_twice_at_once_verifies_once(pg_session_factory, unverified, monkeypatch):
    pause = Pause("v1")
    real_verify = auth_service.verify_password

    def paused_verify(plain, hashed):
        ok = real_verify(plain, hashed)
        pause()  # v1 holds the account lock and has checked the password
        return ok

    monkeypatch.setattr(auth_service, "verify_password", paused_verify)

    def verify():
        return _run(pg_session_factory,
                    lambda s: auth_service.verify_email_token(s, unverified["link"], REGISTERED))

    first, first_box = _start("v1", verify)
    assert pause.reached["v1"].wait(PAUSE_TIMEOUT)
    second, second_box = _start("v2", verify)
    time.sleep(SETTLE_SECONDS)
    waited = second.is_alive()
    pause.release()
    _join(first, second)

    assert waited, "the second verification did not wait for the account lock"
    assert "error" not in first_box, repr(first_box.get("error"))
    err = second_box.get("error")
    assert isinstance(err, HTTPException) and err.status_code == 400, repr(err)
    assert _user(pg_session_factory, unverified["id"]).email_verified is True


def test_postgresql_verification_and_reset_at_once_both_apply_in_order(pg_session_factory, unverified, monkeypatch):
    reset_link = _issue_link(pg_session_factory, unverified["id"])
    pause = Pause("verify")
    real_verify = auth_service.verify_password

    def paused_verify(plain, hashed):
        ok = real_verify(plain, hashed)
        pause()
        return ok

    monkeypatch.setattr(auth_service, "verify_password", paused_verify)

    verifier, verify_box = _start("verify", lambda: _run(
        pg_session_factory, lambda s: auth_service.verify_email_token(s, unverified["link"], REGISTERED)))
    assert pause.reached["verify"].wait(PAUSE_TIMEOUT)
    resetter, reset_box = _start("reset", lambda: _run(
        pg_session_factory, lambda s: prs.reset_password_with_token(s, reset_link, "AfterReset1!")))
    time.sleep(SETTLE_SECONDS)
    waited = resetter.is_alive()
    pause.release()
    _join(verifier, resetter)

    assert waited, "the reset did not wait for the verification's account lock"
    assert "error" not in verify_box and "error" not in reset_box, (verify_box, reset_box)
    user = _user(pg_session_factory, unverified["id"])
    assert user.email_verified is True
    assert verify_password("AfterReset1!", user.password_hash)


def test_postgresql_link_cannot_be_used_with_the_old_password_after_a_reset(pg_session_factory, unverified):
    """Reclaim path: once the inbox owner resets, the registration password and link are dead."""
    reset_link = _issue_link(pg_session_factory, unverified["id"])
    _run(pg_session_factory, lambda s: prs.reset_password_with_token(s, reset_link, "Reclaimed1!"))

    with pytest.raises(HTTPException) as refused:
        _run(pg_session_factory, lambda s: auth_service.verify_email_token(s, unverified["link"], REGISTERED))
    assert refused.value.status_code == 400
    user = _user(pg_session_factory, unverified["id"])
    assert user.email_verified is True and verify_password("Reclaimed1!", user.password_hash)


def _unused_verification_links(factory, user_id):
    return _run(factory, lambda s: s.query(EmailVerificationToken).filter(
        EmailVerificationToken.user_id == user_id,
        EmailVerificationToken.used_at.is_(None),
        EmailVerificationToken.expires_at > datetime.now(timezone.utc),
    ).count())


def test_postgresql_two_resends_leave_one_valid_verification_link(pg_session_factory, unverified, monkeypatch):
    """Serialize replacement even when the initial link has already been invalidated."""
    user_id = unverified["id"]
    email = _user(pg_session_factory, user_id).email
    _run(pg_session_factory, lambda s: _invalidate_verification_links(s, user_id))
    pause = Pause("first-resend")
    real_hash = auth_service.hash_token

    def paused_hash(raw):
        pause()
        return real_hash(raw)

    monkeypatch.setattr(auth_service, "hash_token", paused_hash)
    def resend():
        return _run(pg_session_factory, lambda s: auth_service.resend_verification_email(s, email))

    first, first_box = _start("first-resend", resend)
    assert pause.reached["first-resend"].wait(PAUSE_TIMEOUT)
    second, second_box = _start("second-resend", resend)
    try:
        time.sleep(SETTLE_SECONDS)
        waited = second.is_alive()
    finally:
        pause.release()
        _join(first, second)
    assert waited, "resend did not wait for the account lock"
    assert "error" not in first_box and "error" not in second_box, (first_box, second_box)
    assert _unused_verification_links(pg_session_factory, user_id) == 1


def _invalidate_verification_links(session, user_id):
    session.query(EmailVerificationToken).filter(
        EmailVerificationToken.user_id == user_id,
    ).update({EmailVerificationToken.used_at: datetime.now(timezone.utc)}, synchronize_session=False)
    session.commit()


@pytest.mark.parametrize("winner", ["verify", "reset"])
def test_postgresql_resend_waits_and_rechecks_after_account_activation(
    pg_session_factory, unverified, monkeypatch, winner,
):
    """A resend queued behind activation must not issue a new verification link."""
    user_id = unverified["id"]
    email = _user(pg_session_factory, user_id).email
    pause = Pause("activate")
    real_lock = auth_service.lock_account if winner == "verify" else prs._lock_account

    def paused_lock(session, uid):
        user = real_lock(session, uid)
        pause()
        return user

    if winner == "verify":
        monkeypatch.setattr(auth_service, "lock_account", paused_lock)
        def activate():
            return _run(pg_session_factory, lambda s: auth_service.verify_email_token(
                s, unverified["link"], REGISTERED))
    else:
        reset_link = _issue_link(pg_session_factory, user_id)
        monkeypatch.setattr(prs, "_lock_account", paused_lock)
        def activate():
            return _run(pg_session_factory, lambda s: prs.reset_password_with_token(
                s, reset_link, "Reclaimed1!"))

    first, first_box = _start("activate", activate)
    assert pause.reached["activate"].wait(PAUSE_TIMEOUT)
    second, second_box = _start("resend", lambda: _run(
        pg_session_factory, lambda s: auth_service.resend_verification_email(s, email)))
    try:
        time.sleep(SETTLE_SECONDS)
        waited = second.is_alive()
    finally:
        pause.release()
        _join(first, second)
    assert waited, "resend did not wait for account activation"
    assert "error" not in first_box and "error" not in second_box, (first_box, second_box)
    assert _user(pg_session_factory, user_id).email_verified is True
    assert _unused_verification_links(pg_session_factory, user_id) == 0
