"""PostgreSQL races between password-reset links, resets and password changes.

Each test pauses one transaction at a fixed point (after it has read or
written what matters) so the interleaving is deterministic, then checks the
outcome a user would see. They need a real PostgreSQL database because SQLite
serialises every write and has no row locks.

    CCMS_DISPOSABLE_TEST_POSTGRES_URL=postgresql+psycopg://... \
        pytest tests/test_postgresql_password_races.py -v
"""
import secrets
import threading
import time
import uuid
from datetime import datetime, timedelta, timezone

import pytest
from fastapi import HTTPException

from app.core.rate_limit import password_reset_rate_limiter
from app.core.security import get_password_hash, hash_token, verify_password
from app.models.password_reset_token import PasswordResetToken
from app.models.user import User
from app.services import password_reset_service as prs
from test_postgresql_concurrency import pg_engine, pg_session_factory, pytestmark  # noqa: F401

OLD_PASSWORD = "OldPassword1!"
PAUSE_TIMEOUT = 15
# Long enough for a waiting transaction to reach its lock and block on it.
SETTLE_SECONDS = 0.7


class Pause:
    """Stop the threads named in `names` at a hook until release() is called."""

    def __init__(self, *names: str) -> None:
        self.names = set(names)
        self.reached = {name: threading.Event() for name in names}
        self.go = threading.Event()

    def __call__(self) -> None:
        name = threading.current_thread().name
        if name in self.names:
            self.reached[name].set()
            assert self.go.wait(PAUSE_TIMEOUT), f"{name} was never released"

    def release(self) -> None:
        self.go.set()


def _start(name: str, fn):
    box: dict = {}

    def run():
        try:
            box["result"] = fn()
        except BaseException as exc:  # noqa: BLE001 - inspected by the test
            box["error"] = exc

    thread = threading.Thread(target=run, name=name, daemon=True)
    thread.start()
    return thread, box


def _join(*threads) -> None:
    for thread in threads:
        thread.join(timeout=60)
    assert not any(t.is_alive() for t in threads), "a transaction never finished"


@pytest.fixture
def student(pg_session_factory):
    session = pg_session_factory()
    try:
        user = User(
            name="Race Student", email=f"race.{uuid.uuid4().hex[:10]}@student.campus.edu",
            password_hash=get_password_hash(OLD_PASSWORD), role="student",
            is_active=True, email_verified=True,
        )
        session.add(user)
        session.commit()
        return {"id": user.id, "email": user.email}
    finally:
        session.close()


@pytest.fixture(autouse=True)
def _no_email(monkeypatch):
    password_reset_rate_limiter.reset()
    monkeypatch.setattr(prs.recovery_email_queue, "submit", lambda *a, **k: None)


def _issue_link(factory, user_id: int) -> str:
    raw = secrets.token_urlsafe(32)
    session = factory()
    try:
        session.add(PasswordResetToken(
            user_id=user_id, token_hash=hash_token(raw),
            expires_at=datetime.now(timezone.utc) + timedelta(minutes=30),
        ))
        session.commit()
        return raw
    finally:
        session.close()


def _valid_links(factory, user_id: int) -> int:
    session = factory()
    try:
        return (
            session.query(PasswordResetToken)
            .filter(
                PasswordResetToken.user_id == user_id,
                PasswordResetToken.used_at.is_(None),
                PasswordResetToken.expires_at > datetime.now(timezone.utc),
            )
            .count()
        )
    finally:
        session.close()


def _password_hash(factory, user_id: int) -> str:
    session = factory()
    try:
        return session.get(User, user_id).password_hash
    finally:
        session.close()


def test_postgresql_two_simultaneous_reset_requests_leave_only_one_valid_link(
    pg_session_factory, student, monkeypatch
):
    """Requesting a link voids older ones; two requests at once must not leave two valid links."""
    pause = Pause("first")
    real_hash_token = prs.hash_token

    def paused_hash_token(raw):
        pause()  # "first" has already voided the old links but not stored its own
        return real_hash_token(raw)

    monkeypatch.setattr(prs, "hash_token", paused_hash_token)

    def request():
        session = pg_session_factory()
        try:
            prs.request_password_reset(session, student["email"])
        finally:
            session.close()

    first, first_box = _start("first", request)
    assert pause.reached["first"].wait(PAUSE_TIMEOUT)
    second, second_box = _start("second", request)
    time.sleep(SETTLE_SECONDS)
    pause.release()
    _join(first, second)

    assert "error" not in first_box and "error" not in second_box, (first_box, second_box)
    assert _valid_links(pg_session_factory, student["id"]) == 1


def test_postgresql_password_change_authenticated_before_a_reset_cannot_overwrite_it(
    pg_session_factory, student
):
    """A change-password request that loaded the account before a reset must not undo the reset.

    The change request authenticated (and loaded the old password hash) first.
    The owner then reset the password. The in-flight change must re-check the
    current password against what is stored now, so the reset wins.
    """
    change_session = pg_session_factory()
    try:
        in_flight_user = change_session.get(User, student["id"])  # what get_current_user loaded

        link = _issue_link(pg_session_factory, student["id"])
        reset_session = pg_session_factory()
        try:
            prs.reset_password_with_token(reset_session, link, "OwnerReset1!")
        finally:
            reset_session.close()

        with pytest.raises(HTTPException) as refused:
            prs.change_current_user_password(change_session, in_flight_user, OLD_PASSWORD, "Attacker1!")
        assert refused.value.status_code == 400
    finally:
        change_session.close()

    stored = _password_hash(pg_session_factory, student["id"])
    assert verify_password("OwnerReset1!", stored)
    assert not verify_password("Attacker1!", stored)


def test_postgresql_two_resets_with_two_valid_links_do_not_deadlock(
    pg_session_factory, student, monkeypatch
):
    """Two valid links used at the same moment: one reset wins, the other gets a clean 400."""
    links = {"r1": _issue_link(pg_session_factory, student["id"]),
             "r2": _issue_link(pg_session_factory, student["id"])}
    passwords = {"r1": "FirstReset1!", "r2": "SecondReset1!"}
    pause = Pause("r1", "r2")
    real_hash = prs.get_password_hash

    def paused_hash(password):
        pause()  # each reset has already consumed its own link
        return real_hash(password)

    monkeypatch.setattr(prs, "get_password_hash", paused_hash)

    def reset(name):
        session = pg_session_factory()
        try:
            prs.reset_password_with_token(session, links[name], passwords[name])
        finally:
            session.close()

    threads = {name: _start(name, lambda n=name: reset(n)) for name in ("r1", "r2")}
    for name in ("r1", "r2"):
        pause.reached[name].wait(2)  # with row locking only one gets here
    time.sleep(SETTLE_SECONDS)
    pause.release()
    _join(*(t for t, _ in threads.values()))

    outcomes = {name: box.get("error") for name, (_, box) in threads.items()}
    winners = [name for name, err in outcomes.items() if err is None]
    losers = [err for err in outcomes.values() if err is not None]
    assert len(winners) == 1, outcomes
    assert isinstance(losers[0], HTTPException) and losers[0].status_code == 400, repr(losers[0])
    assert verify_password(passwords[winners[0]], _password_hash(pg_session_factory, student["id"]))
    assert _valid_links(pg_session_factory, student["id"]) == 0


def test_postgresql_reset_and_change_at_the_same_time_finish_without_errors(
    pg_session_factory, student, monkeypatch
):
    """Reset and change at once: they run one after the other, and the loser is told so."""
    link = _issue_link(pg_session_factory, student["id"])
    pause = Pause("change")
    real_verify = prs.verify_password

    def paused_verify(plain, hashed):
        ok = real_verify(plain, hashed)
        pause()  # the change request has checked the current password
        return ok

    monkeypatch.setattr(prs, "verify_password", paused_verify)

    def change():
        session = pg_session_factory()
        try:
            user = session.get(User, student["id"])
            prs.change_current_user_password(session, user, OLD_PASSWORD, "Attacker1!")
        finally:
            session.close()

    def reset():
        session = pg_session_factory()
        try:
            prs.reset_password_with_token(session, link, "OwnerReset1!")
        finally:
            session.close()

    changer, change_box = _start("change", change)
    assert pause.reached["change"].wait(PAUSE_TIMEOUT)
    resetter, reset_box = _start("reset", reset)
    time.sleep(SETTLE_SECONDS)
    pause.release()
    _join(changer, resetter)

    # The outcome must match one of the two serial orders. Never both "success"
    # with one of them silently lost, and never a database error.
    change_error, reset_error = change_box.get("error"), reset_box.get("error")
    stored = _password_hash(pg_session_factory, student["id"])
    if change_error is None:
        # Change ran first: it voided the outstanding link, so the reset is refused.
        assert isinstance(reset_error, HTTPException) and reset_error.status_code == 400, repr(reset_error)
        assert verify_password("Attacker1!", stored)
    else:
        # Reset ran first: the old password no longer matches, so the change is refused.
        assert isinstance(change_error, HTTPException) and change_error.status_code == 400, repr(change_error)
        assert reset_error is None, repr(reset_error)
        assert verify_password("OwnerReset1!", stored)
