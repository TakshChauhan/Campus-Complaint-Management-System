"""CCMS-09: someone pre-registers a student's email with their own password.

Before the fix the real owner's verification click activated the account with
the stranger's password, and the stranger could sign in. Verification now also
needs the password chosen at registration, so only the person who registered
AND owns the inbox can activate it. The owner reclaims a hijacked registration
with Forgot password.
"""
import pytest

from app.core.rate_limit import auth_rate_limiter, password_reset_rate_limiter, recovery_rate_limiter
from app.models.user import User
from app.models.verification_token import EmailVerificationToken
from app.services.email_service import MockEmailSender, set_email_sender_for_testing
from app.services.password_reset_service import flush_recovery_email_queue

A = "/api/v1/auth"
VICTIM = "victim.ccms09@dau.ac.in"
ATTACKER_PW = "AttackerPass1!"
OWNER_PW = "OwnerPass1!"


@pytest.fixture(autouse=True)
def mail():
    sender = MockEmailSender()
    set_email_sender_for_testing(sender)
    for limiter in (auth_rate_limiter, password_reset_rate_limiter, recovery_rate_limiter):
        limiter.reset()
    flush_recovery_email_queue()
    yield sender
    flush_recovery_email_queue()
    set_email_sender_for_testing(None)


def _latest(mail, kind):
    flush_recovery_email_queue()
    return [m for m in mail.sent_emails if m["type"] == kind][-1]["token"]


def _verify(client, token, password):
    body = {"token": token} if password is None else {"token": token, "password": password}
    return client.post(f"{A}/verify-email", json=body)


def _login(client, password):
    return client.post(f"{A}/login", json={"email": VICTIM, "password": password})


def _token_row(db, raw):
    from app.core.security import hash_token
    db.expire_all()
    return db.query(EmailVerificationToken).filter_by(token_hash=hash_token(raw)).one()


def _preregister_and_owner_clicks(client, mail):
    assert client.post(f"{A}/register", json={"name": "Attacker", "email": VICTIM, "password": ATTACKER_PW}).status_code == 201
    assert client.post(f"{A}/register", json={"name": "Owner", "email": VICTIM, "password": OWNER_PW}).status_code == 409
    assert client.post(f"{A}/resend-verification", json={"email": VICTIM}).status_code == 200
    return _latest(mail, "verification")  # this link lands in the real owner's inbox


def test_owner_clicking_the_link_no_longer_activates_a_preregistered_account(client, db, mail):
    link = _preregister_and_owner_clicks(client, mail)

    r = _verify(client, link, OWNER_PW)
    assert r.status_code == 400
    assert "forgot password" in r.json()["detail"].lower()

    assert _token_row(db, link).used_at is None
    assert db.query(User).filter_by(email=VICTIM).one().email_verified is False
    assert _login(client, ATTACKER_PW).status_code == 403  # still unverified, attacker cannot sign in


def test_owner_reclaims_a_preregistered_account_with_forgot_password(client, db, mail):
    link = _preregister_and_owner_clicks(client, mail)

    assert client.post(f"{A}/forgot-password", json={"email": VICTIM}).status_code == 202
    reset = _latest(mail, "password_reset")
    assert client.post(f"{A}/reset-password", json={"token": reset, "password": OWNER_PW}).status_code == 200

    assert _login(client, OWNER_PW).status_code == 200
    assert _login(client, ATTACKER_PW).status_code == 401
    # Old verification link is void, even with the attacker's original password.
    assert _verify(client, link, ATTACKER_PW).status_code == 400
    user = db.query(User).filter_by(email=VICTIM).one()
    db.refresh(user)
    assert user.email_verified is True and user.email_verified_at is not None


def test_missing_password_is_rejected_and_does_not_use_the_link(client, db, mail):
    client.post(f"{A}/register", json={"name": "Owner", "email": VICTIM, "password": OWNER_PW})
    link = _latest(mail, "verification")

    assert _verify(client, link, None).status_code == 422
    assert _verify(client, link, "").status_code == 422
    assert _token_row(db, link).used_at is None
    assert _verify(client, link, OWNER_PW).status_code == 200


def test_wrong_password_keeps_link_usable_then_link_is_single_use(client, db, mail):
    client.post(f"{A}/register", json={"name": "Owner", "email": VICTIM, "password": OWNER_PW})
    link = _latest(mail, "verification")

    assert _verify(client, link, "NotMyPassword1!").status_code == 400
    assert _token_row(db, link).used_at is None
    assert db.query(User).filter_by(email=VICTIM).one().email_verified is False

    assert _verify(client, link, OWNER_PW).status_code == 200
    again = _verify(client, link, OWNER_PW)
    assert again.status_code == 400 and "already been used" in again.json()["detail"]
    assert _login(client, OWNER_PW).status_code == 200


def test_verification_is_still_rate_limited(client, mail):
    client.post(f"{A}/register", json={"name": "Owner", "email": VICTIM, "password": OWNER_PW})
    link = _latest(mail, "verification")
    codes = [_verify(client, link, f"Guess{i}Password!").status_code for i in range(40)]
    assert 429 in codes
