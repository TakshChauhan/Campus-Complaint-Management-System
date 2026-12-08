"""Per-account row lock shared by every flow that checks or changes a password.

Email verification, verification resend, password-reset links, password reset and password change
all call lock_account() before touching token rows. They therefore run one at a
time per account and always lock `users` before any token table, so two of
them can never deadlock. populate_existing() replaces any copy of the user
loaded earlier in the request with the stored row. No-op on SQLite, which
serialises writes anyway.
"""
from typing import Optional

from sqlalchemy.orm import Session

from app.models.user import User


def lock_account(db: Session, user_id: int) -> Optional[User]:
    return (
        db.query(User)
        .filter(User.id == user_id)
        .populate_existing()
        .with_for_update()
        .first()
    )
