"""A password reset link that was replaced by a newer one can never be used.

This must hold even when the old link was checked just before it was replaced
(two requests overlapping): the replaced link expires before any request already
in flight, and using a link re-checks its expiry in the same atomic update.

Run just this file:   pytest tests/test_password_reset_replaced_link.py -v
"""
from datetime import datetime, timedelta, timezone

import pytest
from fastapi import HTTPException
from sqlalchemy import event

from app.core.security import hash_token
from app.models.password_reset_token import PasswordResetToken
from app.services.password_reset_service import request_password_reset, reset_password_with_token


def _token(db, user, raw: str, minutes: int = 30) -> PasswordResetToken:
    row = PasswordResetToken(user_id=user.id, token_hash=hash_token(raw),
                             expires_at=datetime.now(timezone.utc) + timedelta(minutes=minutes))
    db.add(row)
    db.commit()
    return row


def _utc(value: datetime) -> datetime:
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


def test_replaced_link_expires_before_any_request_already_in_flight(db, student_user):
    """A request that started before the replacement must see the old link as expired."""
    old = _token(db, student_user, "old-link")
    request_started = datetime.now(timezone.utc)
    request_password_reset(db, student_user.email)  # the user asks for a new link
    db.refresh(old)
    assert _utc(old.expires_at) < request_started


def test_using_a_link_rechecks_expiry_in_the_atomic_update(db, student_user):
    """If the link is replaced between the expiry check and the update, the reset fails."""
    old = _token(db, student_user, "old-link")
    engine = db.get_bind().engine
    statements: list[str] = []

    def replace_link_just_before_using_it(conn, cursor, statement, params, context, executemany):
        statements.append(statement)
        if statement.lstrip().upper().startswith("UPDATE PASSWORD_RESET_TOKENS SET USED_AT"):
            # Another request voids this link at the last possible moment.
            cursor.execute("UPDATE password_reset_tokens SET expires_at = '2000-01-01 00:00:00.000000' "
                           "WHERE id = ?", (old.id,))

    event.listen(engine, "before_cursor_execute", replace_link_just_before_using_it)
    try:
        with pytest.raises(HTTPException) as exc:
            reset_password_with_token(db, "old-link", "BrandNewPassword123!")
    finally:
        event.remove(engine, "before_cursor_execute", replace_link_just_before_using_it)

    assert exc.value.status_code == 400
    # The service rolls back (which also clears this test's fixture data), so check the
    # SQL that was sent: the password must never have been written.
    assert not [s for s in statements if s.lstrip().upper().startswith("UPDATE USERS")]
