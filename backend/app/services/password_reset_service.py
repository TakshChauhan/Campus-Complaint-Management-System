import logging
import secrets
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from typing import Optional, Set
from fastapi import BackgroundTasks, HTTPException, status
from sqlalchemy import update
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.rate_limit import password_reset_rate_limiter
from app.core.security import get_password_hash, hash_token, verify_password
from app.models.password_reset_token import PasswordResetToken
from app.models.user import User
from app.services.email_service import get_email_sender

logger = logging.getLogger("ccms.password_reset")


class RecoveryEmailQueue:
    """Thread-safe background worker queue for asynchronous recovery email delivery."""

    def __init__(self, max_workers: int = 4) -> None:
        self._executor = ThreadPoolExecutor(
            max_workers=max_workers,
            thread_name_prefix="email-recovery",
        )
        self._lock = threading.Lock()
        self._pending: Set = set()

    def submit(self, fn, *args, **kwargs):
        future = self._executor.submit(fn, *args, **kwargs)
        with self._lock:
            self._pending.add(future)
        future.add_done_callback(self._on_done)
        return future

    def _on_done(self, future) -> None:
        with self._lock:
            self._pending.discard(future)

    def drain(self, timeout: float = 2.0) -> None:
        """Wait for pending background tasks to complete (useful for tests and graceful shutdown)."""
        t0 = time.perf_counter()
        while time.perf_counter() - t0 < timeout:
            with self._lock:
                pending = list(self._pending)
            if not pending:
                return
            for f in pending:
                try:
                    f.result(timeout=max(0.01, timeout - (time.perf_counter() - t0)))
                except Exception:
                    pass


recovery_email_queue = RecoveryEmailQueue(max_workers=4)


def flush_recovery_email_queue(timeout: float = 2.0) -> None:
    """Flush pending recovery email dispatches."""
    recovery_email_queue.drain(timeout=timeout)


def dispatch_password_reset_email_background(
    to_email: str,
    name: str,
    token: str,
    max_retries: int = 3,
) -> None:
    """Send password reset email in a background task with automatic retry logic.

    Failures are logged and retried internally. Exceptions are safely handled
    so background worker threads never crash or leak account state externally.
    """
    for attempt in range(1, max_retries + 1):
        try:
            get_email_sender().send_password_reset_email(
                to_email=to_email,
                name=name,
                token=token,
            )
            logger.info("Password reset email sent to %s (attempt %d)", to_email, attempt)
            return
        except Exception as exc:
            logger.warning(
                "Password reset email delivery attempt %d/%d failed for %s: %s",
                attempt,
                max_retries,
                to_email,
                str(exc),
            )
            if attempt < max_retries:
                time.sleep(0.1 * attempt)

    logger.error("All %d delivery attempts failed for password reset email to %s", max_retries, to_email)


def request_password_reset(
    db: Session,
    email: str,
    background_tasks: Optional[BackgroundTasks] = None,
) -> None:
    """Process a password reset request.

    Enforces at most 3 requests per email per hour.
    Always returns without error to prevent user enumeration.
    Dispatches a single-use token valid for 30 minutes to registered, active accounts.
    Email delivery is executed asynchronously via background worker queue.
    """
    normalized_email = email.strip().lower()

    # Enforce email rate limit (at most 3 reset emails per hour per address)
    allowed = password_reset_rate_limiter.allow_request(normalized_email)
    if not allowed:
        # Rate limit reached: silently suppress sending and perform dummy work for constant timing
        dummy_raw = secrets.token_urlsafe(32)
        _ = hash_token(dummy_raw)
        _ = db.query(PasswordResetToken).filter(PasswordResetToken.token_hash == "0" * 64).first()
        logger.info("Password reset rate limit exceeded for email: suppressed sending")
        return

    user = db.query(User).filter(User.email == normalized_email).first()

    # Neutral return if user doesn't exist or is deactivated (prevents enumeration)
    if not user or not user.is_active:
        # Perform constant-time dummy operations to match registered user timing
        dummy_raw = secrets.token_urlsafe(32)
        _ = hash_token(dummy_raw)
        _ = db.query(PasswordResetToken).filter(PasswordResetToken.token_hash == "0" * 64).first()
        logger.info("Password reset requested for unknown or inactive email")
        return

    now = datetime.now(timezone.utc)

    # Invalidate prior unused tokens for this user by expiring them.
    # Note: used_at is kept None so requesting a new link does NOT invalidate active login sessions.
    db.query(PasswordResetToken).filter(
        PasswordResetToken.user_id == user.id,
        PasswordResetToken.used_at.is_(None),
        PasswordResetToken.expires_at > now,
    ).update({"expires_at": now}, synchronize_session=False)

    # Generate single-use secure random token and store its SHA-256 hash
    raw_token = secrets.token_urlsafe(32)
    token_h = hash_token(raw_token)
    expires_at = now + timedelta(minutes=settings.PASSWORD_RESET_TOKEN_TTL_MINUTES)

    reset_token = PasswordResetToken(
        user_id=user.id,
        token_hash=token_h,
        expires_at=expires_at,
    )
    db.add(reset_token)
    db.commit()

    # Dispatch email asynchronously via background worker queue to avoid blocking HTTP request path
    recovery_email_queue.submit(
        dispatch_password_reset_email_background,
        user.email,
        user.name,
        raw_token,
    )
    if background_tasks is not None:
        # Optional FastAPI BackgroundTasks compatibility hook
        background_tasks.add_task(lambda: None)


def reset_password_with_token(db: Session, raw_token: str, new_password: str) -> None:
    """Verify single-use token and update user password hash.

    Atomically consumes token, voids other outstanding tokens, and hashes the new password.
    """
    token_h = hash_token(raw_token)
    token_record = db.query(PasswordResetToken).filter(PasswordResetToken.token_hash == token_h).first()

    if not token_record:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired password reset token.",
        )

    now = datetime.now(timezone.utc)

    if token_record.used_at is not None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This password reset token has already been used.",
        )

    token_exp = token_record.expires_at
    if token_exp.tzinfo is None:
        token_exp = token_exp.replace(tzinfo=timezone.utc)

    if token_exp <= now:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This password reset token has expired.",
        )

    # Atomically mark this token as consumed to prevent concurrent race conditions
    stmt = (
        update(PasswordResetToken)
        .where(
            PasswordResetToken.id == token_record.id,
            PasswordResetToken.used_at.is_(None),
        )
        .values(used_at=now)
    )
    result = db.execute(stmt)

    if result.rowcount != 1:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This password reset token has already been used.",
        )

    user = db.query(User).filter(User.id == token_record.user_id).first()
    if not user or not user.is_active:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="User account associated with this token is invalid or deactivated.",
        )

    # Update password using existing bcrypt hash utility
    user.password_hash = get_password_hash(new_password)
    user.email_verified = True

    # Invalidate any other outstanding reset tokens for this user by expiring them
    db.query(PasswordResetToken).filter(
        PasswordResetToken.user_id == user.id,
        PasswordResetToken.id != token_record.id,
        PasswordResetToken.used_at.is_(None),
        PasswordResetToken.expires_at > now,
    ).update({"expires_at": now}, synchronize_session=False)

    db.commit()
    logger.info("Password successfully reset for user ID %s", user.id)


def change_current_user_password(
    db: Session,
    user: User,
    current_password: str,
    new_password: str,
) -> None:
    """Change password for an authenticated user.

    Verifies current password and ensures new password differs.
    """
    if user.password_hash is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Account does not have a local password configured.",
        )

    if not verify_password(current_password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Incorrect current password.",
        )

    if current_password == new_password:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="New password must be different from current password.",
        )

    user.password_hash = get_password_hash(new_password)

    # Invalidate any outstanding reset tokens by expiring them
    now = datetime.now(timezone.utc)
    db.query(PasswordResetToken).filter(
        PasswordResetToken.user_id == user.id,
        PasswordResetToken.used_at.is_(None),
        PasswordResetToken.expires_at > now,
    ).update({"expires_at": now}, synchronize_session=False)

    # Record session revocation record for password change
    revocation_record = PasswordResetToken(
        user_id=user.id,
        token_hash=hash_token(secrets.token_urlsafe(32)),
        expires_at=now,
        used_at=now,
    )
    db.add(revocation_record)

    db.commit()
    logger.info("Password successfully changed for user ID %s", user.id)
