from datetime import datetime, timezone

import pytest

from app.models.user import User
from app.schemas.user import UserSafeResponse


@pytest.mark.parametrize("password_hash, expected", [(None, False), ("test-hash", True)])
def test_safe_profile_exposes_only_password_availability(password_hash, expected):
    user = User(
        id=1, name="Test Student", email="test@dau.ac.in", role="student",
        is_active=True, email_verified=True, email_verification_required=True,
        password_hash=password_hash,
        created_at=datetime.now(timezone.utc),
    )
    data = UserSafeResponse.model_validate(user).model_dump()
    assert data["has_password"] is expected
    assert "password_hash" not in data
