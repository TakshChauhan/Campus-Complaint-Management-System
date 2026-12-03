from typing import List, Optional
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.security import decode_access_token
from app.db.session import get_db
from app.models.user import User

bearer_scheme = HTTPBearer(auto_error=False)


def get_current_user(
    auth: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    """Validate bearer token and retrieve the active authenticated user."""
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials or token expired",
        headers={"WWW-Authenticate": "Bearer"},
    )

    if not auth or not auth.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing authentication credentials",
            headers={"WWW-Authenticate": "Bearer"},
        )

    token = auth.credentials
    payload = decode_access_token(token)
    if not payload:
        raise credentials_exception

    subject = payload.get("sub")
    if not subject:
        raise credentials_exception

    try:
        user_id = int(subject)
    except (ValueError, TypeError):
        raise credentials_exception

    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise credentials_exception

    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="User account is deactivated",
        )

    # Invalidate sessions issued before a password reset
    token_iat = payload.get("iat")
    if token_iat is not None:
        from app.models.password_reset_token import PasswordResetToken
        from datetime import timezone

        latest_revocation = (
            db.query(PasswordResetToken.used_at)
            .filter(
                PasswordResetToken.user_id == user.id,
                PasswordResetToken.used_at.is_not(None),
            )
            .order_by(PasswordResetToken.used_at.desc())
            .first()
        )
        if latest_revocation and latest_revocation[0]:
            rev_dt = latest_revocation[0]
            if rev_dt.tzinfo is None:
                rev_dt = rev_dt.replace(tzinfo=timezone.utc)
            if token_iat < rev_dt.timestamp():
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Session invalidated due to password change. Please sign in again.",
                    headers={"WWW-Authenticate": "Bearer"},
                )

    return user


class RoleChecker:
    """Dependency factory that restricts route access to specific user roles."""
    def __init__(self, allowed_roles: List[str]):
        self.allowed_roles = allowed_roles

    def __call__(self, current_user: User = Depends(get_current_user)) -> User:
        if current_user.role not in self.allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Access denied: Operation requires one of the following roles: {', '.join(self.allowed_roles)}",
            )
        return current_user


# Pre-configured role guards
require_student = RoleChecker(["student"])
require_staff = RoleChecker(["staff"])
require_admin = RoleChecker(["admin"])
require_staff_or_admin = RoleChecker(["staff", "admin"])
require_any_authenticated = get_current_user
