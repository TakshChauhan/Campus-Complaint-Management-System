"""The public staff/HMC sign-up options have their own rate limit.

Loading the sign-up form must not use up the login limit for everyone behind
the same IP (for example campus Wi-Fi), but the options endpoint is still
protected against abuse by its own limit.

Run just this file:   pytest tests/test_signup_options_rate_limit.py -v
"""
from app.core.rate_limit import signup_options_rate_limiter

OPTIONS = "/api/v1/auth/staff-signup/options"
LOGIN = "/api/v1/auth/login"


def test_signup_options_traffic_does_not_block_login(client, student_user):
    for i in range(20):  # more than the 15/min login limit
        assert client.get(OPTIONS).status_code == 200, f"options request {i + 1}"
    login = client.post(LOGIN, json={"email": student_user.email, "password": "Password123!"})
    assert login.status_code == 200, login.text


def test_signup_options_still_has_its_own_abuse_limit(client):
    for _ in range(signup_options_rate_limiter.requests_limit):
        assert client.get(OPTIONS).status_code == 200
    over = client.get(OPTIONS)
    assert over.status_code == 429
    assert "Retry-After" in over.headers
