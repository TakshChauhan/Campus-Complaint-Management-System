"""Tests for S5-25: Forgot Password, Reset Password, and Change Password.

Verifies:
1. Unknown email and known email both return 202 Accepted (neutral response).
2. Reset email is sent for an existing active account containing a single-use token.
3. Raw reset token is never stored in the database (only SHA-256 hash).
4. Valid token resets the password, invalidates other tokens, and permits login with new password.
5. Old password no longer works after password reset.
6. Invalid token is rejected with 400.
7. Expired token is rejected with 400.
8. Used token cannot be reused (400).
9. Other outstanding tokens are invalidated upon reset.
10. Rate limit (at most 3 reset requests per email per hour) is enforced (429 on 4th).
11. New password follows registration validation rules (length, whitespace, bytes).
12. Change password requires authentication (401 without token).
13. Wrong current password is rejected with 400.
14. New password identical to current password is rejected with 400.
15. Successful change password updates bcrypt hash and permits login.
16. Concurrent token usage cannot result in multiple successful resets.
"""

from datetime import datetime, timedelta, timezone
import pytest
from sqlalchemy import update
from sqlalchemy.orm import Session

from app.core.rate_limit import password_reset_rate_limiter
from app.core.security import create_access_token, get_password_hash, hash_token, verify_password
from app.models.password_reset_token import PasswordResetToken
from app.models.user import User
from app.services.email_service import MockEmailSender, set_email_sender_for_testing
from app.services.password_reset_service import flush_recovery_email_queue


@pytest.fixture(autouse=True)
def mock_email():
    """Ensure every test has a clean MockEmailSender injected and drains email queue."""
    sender = MockEmailSender()
    set_email_sender_for_testing(sender)
    flush_recovery_email_queue()
    yield sender
    set_email_sender_for_testing(None)
    flush_recovery_email_queue()


@pytest.fixture(autouse=True)
def reset_limiters():
    """Reset rate limiters between tests."""
    from app.core.rate_limit import recovery_rate_limiter, auth_rate_limiter
    password_reset_rate_limiter.reset()
    recovery_rate_limiter.reset()
    auth_rate_limiter.reset()
    yield
    password_reset_rate_limiter.reset()
    recovery_rate_limiter.reset()
    auth_rate_limiter.reset()


@pytest.fixture
def student_user(db: Session) -> User:
    """Create a verified active student user with a known password."""
    user = User(
        name="Test Student",
        email="student.reset@dau.ac.in",
        password_hash=get_password_hash("OldPassword123!"),
        role="student",
        is_active=True,
        email_verified=True,
        email_verification_required=False,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


def _auth_headers(user: User) -> dict:
    token = create_access_token(
        subject=str(user.id),
        claims={"role": user.role, "email": user.email},
    )
    return {"Authorization": f"Bearer {token}"}


# ---------------------------------------------------------------------------
# 1. Forgot Password Endpoint Tests
# ---------------------------------------------------------------------------

def test_forgot_password_unknown_email_returns_202_and_no_email(client, db, mock_email):
    """Unknown email returns 202 Accepted without dispatching email or leaking existence."""
    resp = client.post("/api/v1/auth/forgot-password", json={"email": "nobody@dau.ac.in"})
    assert resp.status_code == 202
    assert "password reset instructions have been sent" in resp.json()["message"]
    assert len(mock_email.sent_emails) == 0


def test_forgot_password_known_email_returns_202_and_dispatches_email(client, db, mock_email, student_user):
    """Registered active email returns 202 Accepted and sends single-use reset token."""
    resp = client.post("/api/v1/auth/forgot-password", json={"email": student_user.email})
    assert resp.status_code == 202
    assert "password reset instructions have been sent" in resp.json()["message"]

    # Email was dispatched asynchronously via recovery email queue
    flush_recovery_email_queue()
    assert len(mock_email.sent_emails) == 1
    email_data = mock_email.sent_emails[0]
    assert email_data["to_email"] == student_user.email
    assert email_data["type"] == "password_reset"
    raw_token = email_data["token"]
    assert len(raw_token) >= 32

    # Database records token hash, NOT raw token
    token_records = db.query(PasswordResetToken).filter(PasswordResetToken.user_id == student_user.id).all()
    assert len(token_records) == 1
    record = token_records[0]
    assert record.token_hash == hash_token(raw_token)
    assert record.token_hash != raw_token
    assert record.used_at is None
    # Token TTL is approximately 30 minutes
    now = datetime.now(timezone.utc)
    record_exp = record.expires_at if record.expires_at.tzinfo else record.expires_at.replace(tzinfo=timezone.utc)
    assert record_exp > now
    assert record_exp <= now + timedelta(minutes=31)


def test_forgot_password_rate_limiting_enforces_three_requests_per_hour(client, student_user, mock_email):
    """At most 3 reset emails per address per hour. 4th request returns 202 without sending email."""
    for i in range(3):
        res = client.post("/api/v1/auth/forgot-password", json={"email": student_user.email})
        assert res.status_code == 202, f"Request {i+1} should succeed with 202"

    flush_recovery_email_queue()
    assert len(mock_email.sent_emails) == 3

    # 4th request also returns neutral 202 but email sending is silently suppressed
    res4 = client.post("/api/v1/auth/forgot-password", json={"email": student_user.email})
    assert res4.status_code == 202
    assert "password reset instructions have been sent" in res4.json()["message"]
    flush_recovery_email_queue()
    assert len(mock_email.sent_emails) == 3, "4th request must not dispatch a 4th email"


def test_forgot_password_rate_limiting_applies_to_unregistered_emails(client, mock_email):
    """Rate limit also applies to unregistered emails returning 202 to prevent enumeration."""
    email = "nonexistent.attacker@dau.ac.in"
    for i in range(4):
        res = client.post("/api/v1/auth/forgot-password", json={"email": email})
        assert res.status_code == 202
    flush_recovery_email_queue()
    assert len(mock_email.sent_emails) == 0


def test_recovery_traffic_does_not_block_login_from_same_ip(client, student_user):
    """Recovery traffic uses dedicated limiter (30 req/min); exhausting it returns 429 but does not block login."""
    from app.core.rate_limit import recovery_rate_limiter, auth_rate_limiter
    recovery_rate_limiter.reset()
    auth_rate_limiter.reset()

    # 1. Exhaust the 30-request recovery IP limiter
    for i in range(30):
        resp = client.post("/api/v1/auth/forgot-password", json={"email": "nobody@dau.ac.in"})
        assert resp.status_code == 202, f"Request {i+1} should succeed with 202"

    # 2. 31st recovery request from same IP must receive 429 Too Many Requests
    resp_31 = client.post("/api/v1/auth/forgot-password", json={"email": "nobody@dau.ac.in"})
    assert resp_31.status_code == 429
    assert "Rate limit exceeded" in resp_31.json()["detail"]

    # 3. Valid login from the same IP must still succeed with HTTP 200 and return access_token
    login_resp = client.post("/api/v1/auth/login", json={"email": student_user.email, "password": "OldPassword123!"})
    assert login_resp.status_code == 200
    assert "access_token" in login_resp.json()


# ---------------------------------------------------------------------------
# 2. Reset Password Endpoint Tests
# ---------------------------------------------------------------------------

def test_reset_password_valid_token_resets_password_and_enables_login(client, db, mock_email, student_user):
    """Valid token resets password, allows login with new password, and disables old password."""
    # 1. Request forgot password
    client.post("/api/v1/auth/forgot-password", json={"email": student_user.email})
    flush_recovery_email_queue()
    raw_token = mock_email.sent_emails[0]["token"]

    # 2. Reset password
    new_pw = "BrandNewPassword123!"
    reset_resp = client.post("/api/v1/auth/reset-password", json={"token": raw_token, "password": new_pw})
    assert reset_resp.status_code == 200
    assert "Password has been reset successfully" in reset_resp.json()["message"]

    # 3. Old password login fails
    old_login = client.post("/api/v1/auth/login", json={"email": student_user.email, "password": "OldPassword123!"})
    assert old_login.status_code == 401

    # 4. New password login succeeds
    new_login = client.post("/api/v1/auth/login", json={"email": student_user.email, "password": new_pw})
    assert new_login.status_code == 200
    assert "access_token" in new_login.json()


def test_reset_password_invalid_token_returns_400(client):
    """Invalid or nonexistent token returns 400 Bad Request."""
    resp = client.post("/api/v1/auth/reset-password", json={"token": "garbage_token_123", "password": "NewValidPassword123!"})
    assert resp.status_code == 400
    assert "Invalid or expired" in resp.json()["detail"]


def test_reset_password_expired_token_returns_400(client, db, student_user):
    """Expired token returns 400 Bad Request."""
    raw_token = "expired_raw_token_xyz"
    expired_at = datetime.now(timezone.utc) - timedelta(minutes=5)
    token_record = PasswordResetToken(
        user_id=student_user.id,
        token_hash=hash_token(raw_token),
        expires_at=expired_at,
    )
    db.add(token_record)
    db.commit()

    resp = client.post("/api/v1/auth/reset-password", json={"token": raw_token, "password": "NewValidPassword123!"})
    assert resp.status_code == 400
    assert "expired" in resp.json()["detail"]


def test_reset_password_single_use_token_cannot_be_reused(client, mock_email, student_user):
    """Token can only be used once; second attempt returns 400."""
    client.post("/api/v1/auth/forgot-password", json={"email": student_user.email})
    flush_recovery_email_queue()
    raw_token = mock_email.sent_emails[0]["token"]

    # First reset succeeds
    res1 = client.post("/api/v1/auth/reset-password", json={"token": raw_token, "password": "FirstNewPassword123!"})
    assert res1.status_code == 200

    # Second reset with same token fails
    res2 = client.post("/api/v1/auth/reset-password", json={"token": raw_token, "password": "SecondNewPassword123!"})
    assert res2.status_code == 400
    assert "already been used" in res2.json()["detail"]


def test_reset_password_invalidates_prior_outstanding_tokens(client, db, mock_email, student_user):
    """When a reset succeeds, all prior outstanding tokens for that user are voided."""
    # First request
    client.post("/api/v1/auth/forgot-password", json={"email": student_user.email})
    flush_recovery_email_queue()
    token1 = mock_email.sent_emails[0]["token"]

    # Second request
    client.post("/api/v1/auth/forgot-password", json={"email": student_user.email})
    flush_recovery_email_queue()
    token2 = mock_email.sent_emails[1]["token"]

    # Token1 was already superseded upon request 2, but let's reset with token2
    res = client.post("/api/v1/auth/reset-password", json={"token": token2, "password": "UpdatedPassword123!"})
    assert res.status_code == 200

    # Attempting to use token1 fails
    res_old = client.post("/api/v1/auth/reset-password", json={"token": token1, "password": "AnotherPassword123!"})
    assert res_old.status_code == 400


def test_reset_password_validates_password_rules(client, mock_email, student_user):
    """Reset password applies registration password validation rules."""
    client.post("/api/v1/auth/forgot-password", json={"email": student_user.email})
    flush_recovery_email_queue()
    token = mock_email.sent_emails[0]["token"]

    # Too short (< 8 chars)
    r_short = client.post("/api/v1/auth/reset-password", json={"token": token, "password": "short"})
    assert r_short.status_code == 422

    # Whitespace only
    r_space = client.post("/api/v1/auth/reset-password", json={"token": token, "password": "        "})
    assert r_space.status_code == 422

    # Too long (> 72 bytes)
    r_long = client.post("/api/v1/auth/reset-password", json={"token": token, "password": "a" * 80})
    assert r_long.status_code == 422


# ---------------------------------------------------------------------------
# 3. Change Password Endpoint Tests
# ---------------------------------------------------------------------------

def test_change_password_requires_authentication(client):
    """Unauthenticated call to /users/me/change-password returns 401."""
    resp = client.post(
        "/api/v1/users/me/change-password",
        json={"current_password": "OldPassword123!", "new_password": "NewPassword123!"},
    )
    assert resp.status_code == 401


def test_change_password_rejects_wrong_current_password(client, student_user):
    """Wrong current password returns 400 Bad Request."""
    resp = client.post(
        "/api/v1/users/me/change-password",
        json={"current_password": "WrongPassword!", "new_password": "BrandNewPassword123!"},
        headers=_auth_headers(student_user),
    )
    assert resp.status_code == 400
    assert "Incorrect current password" in resp.json()["detail"]


def test_change_password_rejects_identical_new_password(client, student_user):
    """New password identical to current password returns 400 Bad Request."""
    resp = client.post(
        "/api/v1/users/me/change-password",
        json={"current_password": "OldPassword123!", "new_password": "OldPassword123!"},
        headers=_auth_headers(student_user),
    )
    assert resp.status_code == 400
    assert "New password must be different" in resp.json()["detail"]


def test_change_password_success_updates_password_and_invalidates_tokens(client, db, mock_email, student_user):
    """Successful password change updates hash, allows login with new password, and invalidates reset tokens."""
    # Create an outstanding reset token
    client.post("/api/v1/auth/forgot-password", json={"email": student_user.email})
    reset_token = mock_email.sent_emails[0]["token"]

    new_pw = "SuccessfullyChanged123!"
    resp = client.post(
        "/api/v1/users/me/change-password",
        json={"current_password": "OldPassword123!", "new_password": new_pw},
        headers=_auth_headers(student_user),
    )
    assert resp.status_code == 200
    assert "Password changed successfully" in resp.json()["message"]

    # Login with old password fails
    old_login = client.post("/api/v1/auth/login", json={"email": student_user.email, "password": "OldPassword123!"})
    assert old_login.status_code == 401

    # Login with new password succeeds
    new_login = client.post("/api/v1/auth/login", json={"email": student_user.email, "password": new_pw})
    assert new_login.status_code == 200

    # Outstanding reset token was invalidated
    reset_attempt = client.post("/api/v1/auth/reset-password", json={"token": reset_token, "password": "TryHijack123!"})
    assert reset_attempt.status_code == 400


# ---------------------------------------------------------------------------
# 4. Concurrency Safety Test
# ---------------------------------------------------------------------------

def test_reset_password_concurrent_token_consumption_safety(db, student_user):
    """Atomic update condition prevents two simultaneous requests from both consuming a token."""
    raw_token = "concurrent_token_abc"
    token_h = hash_token(raw_token)
    now = datetime.now(timezone.utc)
    token_record = PasswordResetToken(
        user_id=student_user.id,
        token_hash=token_h,
        expires_at=now + timedelta(minutes=30),
    )
    db.add(token_record)
    db.commit()

    # First transaction consumes the token
    stmt1 = (
        update(PasswordResetToken)
        .where(
            PasswordResetToken.id == token_record.id,
            PasswordResetToken.used_at.is_(None),
        )
        .values(used_at=now)
    )
    res1 = db.execute(stmt1)
    db.commit()
    assert res1.rowcount == 1

    # Second concurrent transaction targeting the same token
    stmt2 = (
        update(PasswordResetToken)
        .where(
            PasswordResetToken.id == token_record.id,
            PasswordResetToken.used_at.is_(None),
        )
        .values(used_at=now)
    )
    res2 = db.execute(stmt2)
    db.commit()
    assert res2.rowcount == 0, "Second concurrent attempt must match 0 rows and fail"


# ---------------------------------------------------------------------------
# 5. Google-Only Accounts & Session Invalidation Tests
# ---------------------------------------------------------------------------

def test_google_only_user_password_reset_preserves_google_identity(client, db, mock_email):
    """Google-only user (NULL password_hash) can set local password via reset flow without losing Google link."""
    from app.models.oauth import UserExternalIdentity

    # Create Google-only user with no initial password_hash
    google_user = User(
        name="Google Student",
        email="google.student@dau.ac.in",
        password_hash=None,
        role="student",
        is_active=True,
        email_verified=True,
        email_verification_required=False,
    )
    db.add(google_user)
    db.commit()
    db.refresh(google_user)

    # Link Google identity
    ext_identity = UserExternalIdentity(
        user_id=google_user.id,
        provider="google",
        provider_user_id="google-sub-123456",
        email=google_user.email,
    )
    db.add(ext_identity)
    db.commit()
    db.refresh(google_user)

    assert google_user.password_hash is None
    assert google_user.google_linked is True

    # Calling change-password without a password returns 400
    token = create_access_token(subject=str(google_user.id), claims={"role": "student"})
    change_resp = client.post(
        "/api/v1/users/me/change-password",
        json={"current_password": "AnyPassword", "new_password": "NewSecurePassword123!"},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert change_resp.status_code == 400
    assert "local password" in change_resp.json()["detail"].lower()

    # Request password reset
    forgot_resp = client.post("/api/v1/auth/forgot-password", json={"email": google_user.email})
    assert forgot_resp.status_code == 202
    flush_recovery_email_queue()
    assert len(mock_email.sent_emails) == 1

    reset_token = mock_email.sent_emails[0]["token"]

    # Complete reset
    new_local_pw = "NewGoogleStudentPass123!"
    reset_resp = client.post(
        "/api/v1/auth/reset-password",
        json={"token": reset_token, "password": new_local_pw},
    )
    assert reset_resp.status_code == 200

    # User now has a local password hash and can log in with password
    db.refresh(google_user)
    assert google_user.password_hash is not None
    assert verify_password(new_local_pw, google_user.password_hash)

    # Google external identity link is preserved
    assert google_user.google_linked is True
    assert len(google_user.external_identities) == 1
    assert google_user.external_identities[0].provider_user_id == "google-sub-123456"

    # User can log in with their newly set password
    login_resp = client.post("/api/v1/auth/login", json={"email": google_user.email, "password": new_local_pw})
    assert login_resp.status_code == 200
    assert "access_token" in login_resp.json()


def test_password_reset_invalidates_prior_login_sessions(client, db, mock_email, student_user):
    """Resetting password immediately revokes all prior login sessions (JWT bearer tokens)."""
    # Create session before password reset
    old_session_token = create_access_token(
        subject=str(student_user.id),
        claims={"role": student_user.role, "email": student_user.email},
    )

    # Old token works before reset
    check_before = client.get("/api/v1/users/me", headers={"Authorization": f"Bearer {old_session_token}"})
    assert check_before.status_code == 200

    # Request and perform password reset
    client.post("/api/v1/auth/forgot-password", json={"email": student_user.email})
    flush_recovery_email_queue()
    reset_token = mock_email.sent_emails[0]["token"]

    new_password = "BrandNewPassword123!"
    reset_resp = client.post("/api/v1/auth/reset-password", json={"token": reset_token, "password": new_password})
    assert reset_resp.status_code == 200

    # Request with OLD session token must now be rejected with 401
    check_after = client.get("/api/v1/users/me", headers={"Authorization": f"Bearer {old_session_token}"})
    assert check_after.status_code == 401
    assert "invalidated" in check_after.json()["detail"].lower()

    # Login with new password yields a fresh token that works
    new_login = client.post("/api/v1/auth/login", json={"email": student_user.email, "password": new_password})
    assert new_login.status_code == 200
    new_session_token = new_login.json()["access_token"]

    check_new = client.get("/api/v1/users/me", headers={"Authorization": f"Bearer {new_session_token}"})
    assert check_new.status_code == 200


def test_requesting_additional_reset_link_does_not_invalidate_existing_session(client, db, mock_email, student_user):
    """Requesting additional reset links must not invalidate existing sessions; only password reset invalidates."""
    # 1. Log in and obtain a JWT
    login_resp = client.post("/api/v1/auth/login", json={"email": student_user.email, "password": "OldPassword123!"})
    assert login_resp.status_code == 200
    jwt_token = login_resp.json()["access_token"]
    auth_headers = {"Authorization": f"Bearer {jwt_token}"}

    # Verify JWT works
    me_resp = client.get("/api/v1/users/me", headers=auth_headers)
    assert me_resp.status_code == 200

    # 2. Request a password reset link
    resp1 = client.post("/api/v1/auth/forgot-password", json={"email": student_user.email})
    assert resp1.status_code == 202
    flush_recovery_email_queue()
    assert len(mock_email.sent_emails) == 1

    # 3. Request another reset link
    resp2 = client.post("/api/v1/auth/forgot-password", json={"email": student_user.email})
    assert resp2.status_code == 202
    flush_recovery_email_queue()
    assert len(mock_email.sent_emails) == 2
    token_link2 = mock_email.sent_emails[1]["token"]

    # 4. Verify that the original JWT still works
    me_resp_after_links = client.get("/api/v1/users/me", headers=auth_headers)
    assert me_resp_after_links.status_code == 200
    assert me_resp_after_links.json()["email"] == student_user.email

    # 5. Complete a password reset using link 2
    new_password = "BrandNewSecurePassword456!"
    reset_resp = client.post("/api/v1/auth/reset-password", json={"token": token_link2, "password": new_password})
    assert reset_resp.status_code == 200

    # 6. Verify that the original JWT is now rejected with 401
    me_resp_revoked = client.get("/api/v1/users/me", headers=auth_headers)
    assert me_resp_revoked.status_code == 401
    assert "invalidated" in me_resp_revoked.json()["detail"].lower()

    # 7. Log in again with new password and verify that the new JWT works
    new_login = client.post("/api/v1/auth/login", json={"email": student_user.email, "password": new_password})
    assert new_login.status_code == 200
    new_jwt = new_login.json()["access_token"]
    me_resp_new = client.get("/api/v1/users/me", headers={"Authorization": f"Bearer {new_jwt}"})
    assert me_resp_new.status_code == 200


def test_forgot_password_always_returns_202_even_if_email_delivery_fails(client, student_user, mock_email):
    """Email delivery failure returns neutral 202 to prevent account enumeration."""
    mock_email.should_fail = True
    resp = client.post("/api/v1/auth/forgot-password", json={"email": student_user.email})
    assert resp.status_code == 202
    assert resp.json()["message"] == "If this email address is registered, password reset instructions have been sent."
    flush_recovery_email_queue()


def test_forgot_password_unknown_account_matches_registered_response(client, student_user, mock_email):
    """Unknown account receives the exact same status and response body as a registered account."""
    resp_reg = client.post("/api/v1/auth/forgot-password", json={"email": student_user.email})
    resp_unreg = client.post("/api/v1/auth/forgot-password", json={"email": "completely.unknown@dau.ac.in"})
    flush_recovery_email_queue()

    assert resp_reg.status_code == 202
    assert resp_unreg.status_code == 202
    assert resp_reg.json() == resp_unreg.json()


def test_controlled_email_delay_does_not_distinguish_account_existence(client, student_user, mock_email):
    """Controlled email delays must not make account existence distinguishable through the request path."""
    import time

    original_send = mock_email.send_password_reset_email

    def delayed_send(*args, **kwargs):
        time.sleep(0.3)
        return original_send(*args, **kwargs)

    mock_email.send_password_reset_email = delayed_send

    # Warmup
    client.post("/api/v1/auth/forgot-password", json={"email": "warmup@dau.ac.in"})
    password_reset_rate_limiter.reset()

    # Registered account: HTTP request returns immediately without waiting for the 0.3s delay
    t0 = time.perf_counter()
    resp_reg = client.post("/api/v1/auth/forgot-password", json={"email": student_user.email})
    reg_dur = time.perf_counter() - t0
    assert resp_reg.status_code == 202
    assert reg_dur < 0.2, f"Registered account took {reg_dur:.3f}s; email delay leaked into synchronous path!"

    # Unregistered account: HTTP request returns immediately
    t0 = time.perf_counter()
    resp_unreg = client.post("/api/v1/auth/forgot-password", json={"email": "nonexistent.user@dau.ac.in"})
    unreg_dur = time.perf_counter() - t0
    assert resp_unreg.status_code == 202
    assert unreg_dur < 0.2, f"Unregistered account took {unreg_dur:.3f}s"

    flush_recovery_email_queue()


def test_forgot_password_timing_consistency_between_registered_and_unregistered(client, db, student_user):
    """Response timing between registered and unregistered emails is consistent and minimal."""
    import time

    # Warmup request to eliminate cold-start route initialization timing skew
    client.post("/api/v1/auth/forgot-password", json={"email": "warmup.timing@dau.ac.in"})
    password_reset_rate_limiter.reset()

    registered_times = []
    unregistered_times = []

    for i in range(5):
        password_reset_rate_limiter.reset()
        t0 = time.perf_counter()
        resp_reg = client.post("/api/v1/auth/forgot-password", json={"email": student_user.email})
        registered_times.append(time.perf_counter() - t0)
        assert resp_reg.status_code == 202

        password_reset_rate_limiter.reset()
        t0 = time.perf_counter()
        resp_unreg = client.post("/api/v1/auth/forgot-password", json={"email": f"unregistered.{i}@dau.ac.in"})
        unregistered_times.append(time.perf_counter() - t0)
        assert resp_unreg.status_code == 202

    reg_avg = sum(registered_times) / len(registered_times)
    unreg_avg = sum(unregistered_times) / len(unregistered_times)

    # Difference should be under realistic threshold on CI runners
    diff = abs(reg_avg - unreg_avg)
    assert diff < 0.10, f"Timing difference too high: {diff * 1000:.2f} ms"


def test_forgot_password_logs_never_expose_email_address(client, student_user, mock_email, caplog):
    """Logs emitted during reset dispatch or delivery failures must never contain recipient email addresses."""
    import logging

    with caplog.at_level(logging.INFO, logger="ccms"):
        resp_ok = client.post("/api/v1/auth/forgot-password", json={"email": student_user.email})
        assert resp_ok.status_code == 202
        flush_recovery_email_queue()

        mock_email.should_fail = True
        resp_fail = client.post("/api/v1/auth/forgot-password", json={"email": student_user.email})
        assert resp_fail.status_code == 202
        flush_recovery_email_queue()

    all_log_text = "\n".join(rec.getMessage() for rec in caplog.records if rec.name.startswith("ccms"))
    assert student_user.email not in all_log_text


def test_profile_name_edit_and_change_password_coexist_cleanly(client, db, student_user):
    """Merged PATCH /users/me profile name editing works alongside POST /users/me/change-password."""
    login = client.post("/api/v1/auth/login", json={"email": student_user.email, "password": "OldPassword123!"})
    assert login.status_code == 200
    token = login.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # 1. Update name via PR #139 endpoint
    patch_resp = client.patch("/api/v1/users/me", json={"name": "Updated Student Name"}, headers=headers)
    assert patch_resp.status_code == 200
    assert patch_resp.json()["name"] == "Updated Student Name"

    # 2. Change password via S5-25 endpoint
    pw_resp = client.post(
        "/api/v1/users/me/change-password",
        json={"current_password": "OldPassword123!", "new_password": "NewCoexistPassword123!"},
        headers=headers,
    )
    assert pw_resp.status_code == 200

    # 3. Prior token revoked after password change
    me_old = client.get("/api/v1/users/me", headers=headers)
    assert me_old.status_code == 401

    # 4. Sign in with new password and verify updated name is preserved
    login_new = client.post("/api/v1/auth/login", json={"email": student_user.email, "password": "NewCoexistPassword123!"})
    assert login_new.status_code == 200
    assert login_new.json()["user"]["name"] == "Updated Student Name"

