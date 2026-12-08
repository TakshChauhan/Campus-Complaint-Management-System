"""CCMS-25: forged X-Forwarded-For values must not get their own rate-limit bucket.

On Render the proxy appends the real address as the LAST X-Forwarded-For entry
and keeps whatever the client sent before it. The limiter must key on that
last entry (TRUSTED_PROXY_HOPS=1, the default when RENDER=true), never on the
first one, which uvicorn's --forwarded-allow-ips='*' exposes as request.client.
"""
import pytest
from starlette.requests import Request

from app.core import client_ip as cip
from app.core.config import settings
from app.core.rate_limit import auth_rate_limiter, recovery_rate_limiter, signup_options_rate_limiter

LOGIN = "/api/v1/auth/login"
BAD_LOGIN = {"email": "nobody@dau.ac.in", "password": "WrongPass123!"}
REAL = "203.0.113.7"  # what Render's proxy appends


@pytest.fixture(autouse=True)
def _limiters():
    for limiter in (auth_rate_limiter, recovery_rate_limiter, signup_options_rate_limiter):
        limiter.reset()
    yield
    for limiter in (auth_rate_limiter, recovery_rate_limiter, signup_options_rate_limiter):
        limiter.reset()


@pytest.fixture
def hops(monkeypatch):
    def set_hops(value):
        monkeypatch.setattr(settings, "TRUSTED_PROXY_HOPS", value)
    return set_hops


def _request(xff=None, peer="10.0.0.5"):
    headers = [] if xff is None else [(b"x-forwarded-for", v.encode()) for v in (xff if isinstance(xff, list) else [xff])]
    return Request({"type": "http", "headers": headers, "client": (peer, 1234)})


@pytest.mark.parametrize("setting, render, expected", [
    (None, None, 0), (None, "true", 1), (0, "true", 0), (2, None, 2),
])
def test_hops_default_to_one_only_on_render(monkeypatch, hops, setting, render, expected):
    hops(setting)
    if render is None:
        monkeypatch.delenv("RENDER", raising=False)
    else:
        monkeypatch.setenv("RENDER", render)
    assert cip.trusted_proxy_hops() == expected


def test_client_ip_uses_only_entries_added_by_trusted_proxies(hops):
    hops(1)
    assert cip.client_ip(_request(f"1.1.1.1, 2.2.2.2, {REAL}")) == REAL
    assert cip.client_ip(_request(["1.1.1.1", REAL])) == REAL  # repeated headers
    assert cip.client_ip(_request(None)) == "10.0.0.5"  # no proxy header: TCP peer
    hops(2)
    assert cip.client_ip(_request(f"1.1.1.1, {REAL}, 10.1.1.1")) == REAL
    assert cip.client_ip(_request(REAL)) == "untrusted-forwarded-for"  # chain too short
    hops(0)
    assert cip.client_ip(_request(f"1.1.1.1, {REAL}")) == "10.0.0.5"  # header ignored


def test_forged_forwarded_for_cannot_bypass_the_login_limit(client, hops):
    hops(1)
    codes = [
        client.post(LOGIN, json=BAD_LOGIN, headers={"X-Forwarded-For": f"10.9.{i}.{i}, {REAL}"}).status_code
        for i in range(20)
    ]
    assert codes[:15] == [401] * 15
    assert set(codes[15:]) == {429}


def test_forwarded_for_is_ignored_without_a_trusted_proxy(client, hops):
    hops(0)
    codes = [
        client.post(LOGIN, json=BAD_LOGIN, headers={"X-Forwarded-For": f"10.9.{i}.{i}"}).status_code
        for i in range(17)
    ]
    assert codes[-1] == 429


def test_different_real_clients_keep_separate_buckets(client, hops):
    hops(1)
    for _ in range(15):
        client.post(LOGIN, json=BAD_LOGIN, headers={"X-Forwarded-For": REAL})
    assert client.post(LOGIN, json=BAD_LOGIN, headers={"X-Forwarded-For": REAL}).status_code == 429
    assert client.post(LOGIN, json=BAD_LOGIN, headers={"X-Forwarded-For": "198.51.100.9"}).status_code == 401


def test_login_recovery_and_signup_option_limits_stay_independent(client, hops):
    hops(1)
    headers = {"X-Forwarded-For": REAL}
    for _ in range(16):
        client.post(LOGIN, json=BAD_LOGIN, headers=headers)
    assert client.post(LOGIN, json=BAD_LOGIN, headers=headers).status_code == 429
    assert client.post("/api/v1/auth/forgot-password", json={"email": "nobody@dau.ac.in"}, headers=headers).status_code == 202
    assert client.get("/api/v1/auth/staff-signup/options", headers=headers).status_code == 200
