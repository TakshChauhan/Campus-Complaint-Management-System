"""The one place that decides which client address the rate limiters use (CCMS-25).

On Render, requests reach uvicorn through Render's proxy. That proxy appends
the address it saw to X-Forwarded-For but keeps whatever the client already
put there, so only the RIGHT-most entries are trustworthy. Uvicorn runs with
`--proxy-headers --forwarded-allow-ips='*'` (needed for X-Forwarded-Proto), and
with '*' it sets request.client to the LEFT-most entry, which the client
controls. Before this fix, every forged X-Forwarded-For value got its own
rate-limit bucket.

TRUSTED_PROXY_HOPS says how many proxies we run behind:
  * 0: use the TCP peer (request.client), for local runs with no proxy.
  * 1: use the last X-Forwarded-For entry, i.e. the one Render added.
  * N: use the N-th entry from the right.
When it is not set, it defaults to 1 on Render (Render always sets RENDER=true)
and 0 everywhere else.
"""
import os

from fastapi import Request

from app.core.config import settings


def trusted_proxy_hops() -> int:
    if settings.TRUSTED_PROXY_HOPS is not None:
        return settings.TRUSTED_PROXY_HOPS
    return 1 if os.getenv("RENDER", "").lower() == "true" else 0


def _forwarded_for_entries(request: Request) -> list[str]:
    entries: list[str] = []
    for value in request.headers.getlist("x-forwarded-for"):
        entries.extend(part.strip() for part in value.split(",") if part.strip())
    return entries


def client_ip(request: Request) -> str:
    hops = trusted_proxy_hops()
    if hops > 0:
        entries = _forwarded_for_entries(request)
        if len(entries) >= hops:
            return entries[-hops]
        # Fewer entries than proxies: the request did not come through the
        # expected chain (or hops is misconfigured). Fall back to one shared
        # bucket instead of trusting anything the client sent.
        if entries:
            return "untrusted-forwarded-for"
    return request.client.host if request.client else "unknown"
