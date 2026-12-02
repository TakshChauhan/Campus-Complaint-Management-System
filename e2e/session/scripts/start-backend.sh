#!/usr/bin/env bash
# Starts the CCMS backend for the session regression suite on a DISPOSABLE
# SQLite file. It deletes and recreates that file, so it refuses anything else:
#   * the DB must be <E2E_PKG_DIR>/.e2e-data/e2e*.db (override the name with
#     E2E_DB_NAME, never the directory);
#   * every setting that could point elsewhere is forced by environment variables,
#     which take precedence over backend/.env, and the resolved values are
#     asserted before anything is deleted or migrated.
# Never point this at Render, Supabase or any shared/production database.
set -euo pipefail

PKG_DIR="${E2E_PKG_DIR:?E2E_PKG_DIR not set (run through playwright.config.ts)}"
BACKEND_DIR="${BACKEND_DIR:?BACKEND_DIR not set}"
PY="${E2E_PYTHON:-$BACKEND_DIR/.venv/bin/python}"
DB_NAME="${E2E_DB_NAME:-e2e_session.db}"
API_PORT="${E2E_API_PORT:-8020}"
WEB_PORT="${E2E_WEB_PORT:-5190}"

case "$DB_NAME" in
  e2e*.db) ;;
  *) echo "Refusing: E2E_DB_NAME must look like e2e*.db (got '$DB_NAME')" >&2; exit 1 ;;
esac
case "$DB_NAME" in */*|*..*) echo "Refusing: E2E_DB_NAME must be a bare file name" >&2; exit 1 ;; esac

DATA_DIR="$PKG_DIR/.e2e-data"
mkdir -p "$DATA_DIR"
DB_FILE="$(cd "$DATA_DIR" && pwd)/$DB_NAME"
EXPECTED_URL="sqlite:///$DB_FILE"

# Force every setting that matters; env vars override backend/.env in pydantic-settings.
export DATABASE_URL="$EXPECTED_URL"
export ENVIRONMENT=development
export EMAIL_PROVIDER=mock
export GOOGLE_AUTH_ENABLED=false
export ALLOW_DEMO_SEEDING=false
export CORS_ORIGINS="http://127.0.0.1:$WEB_PORT"
export ACCESS_TOKEN_EXPIRE_MINUTES="${E2E_TOKEN_MINUTES:-1440}"
export E2E_PASSWORD="${E2E_PASSWORD:-E2e-Only-Passw0rd!}"
unset TEST_POSTGRESQL_URL CCMS_DISPOSABLE_TEST_POSTGRES_URL || true

# A fresh random JWT secret for every run. It is never printed and cannot be
# supplied from outside, so tokens issued by Render/production, CI or an earlier
# run are invalid here, and tokens issued here are useless anywhere else.
export JWT_SECRET="$("$PY" -c 'import secrets; print(secrets.token_urlsafe(48))')"
export JWT_ALGORITHM=HS256

# No credentials for any external service: Google OAuth, Gmail API, Resend, SMTP.
export GOOGLE_OAUTH_CLIENT_ID="" GOOGLE_OAUTH_CLIENT_SECRET="" GOOGLE_OAUTH_REDIRECT_URI="" GOOGLE_OAUTH_ENCRYPTION_KEY=""
export RESEND_API_KEY="" GMAIL_CLIENT_ID="" GMAIL_CLIENT_SECRET="" GMAIL_REFRESH_TOKEN=""
export SMTP_HOST=127.0.0.1 SMTP_USERNAME="" SMTP_PASSWORD=""
EVIDENCE_DIR="${E2E_EVIDENCE_DIR:-$PKG_DIR/evidence}"
mkdir -p "$EVIDENCE_DIR"

cd "$BACKEND_DIR"
EXPECTED_URL="$EXPECTED_URL" ISOLATION_FILE="$EVIDENCE_DIR/isolation-check.json" "$PY" - <<'PY'
import json, os
from app.core.config import settings
expected = os.environ["EXPECTED_URL"]
DEFAULT_DEV_SECRET = "dev-insecure-jwt-secret-key-change-in-production-min-32-chars"
external = [settings.GOOGLE_OAUTH_CLIENT_ID, settings.GOOGLE_OAUTH_CLIENT_SECRET, settings.GOOGLE_OAUTH_ENCRYPTION_KEY,
            settings.RESEND_API_KEY, settings.GMAIL_CLIENT_ID, settings.GMAIL_CLIENT_SECRET, settings.GMAIL_REFRESH_TOKEN,
            settings.SMTP_USERNAME, settings.SMTP_PASSWORD]
checks = {
    "database_is_disposable_sqlite_file": settings.DATABASE_URL == expected
        and settings.DATABASE_URL.startswith("sqlite:///") and "/.e2e-data/e2e" in settings.DATABASE_URL,
    "jwt_secret_is_this_runs_random_secret": settings.JWT_SECRET == os.environ["JWT_SECRET"],
    "jwt_secret_is_not_repo_default": settings.JWT_SECRET != DEFAULT_DEV_SECRET,
    "jwt_secret_length_ok": len(settings.JWT_SECRET) >= 48,
    "email_provider_is_mock": settings.EMAIL_PROVIDER == "mock",
    "google_auth_disabled": not settings.GOOGLE_AUTH_ENABLED,
    "no_external_service_credentials": not any(external),
}
with open(os.environ["ISOLATION_FILE"], "w") as fh:
    json.dump({"database_file": os.path.basename(settings.DATABASE_URL), "checks": checks,
               "token_minutes": settings.ACCESS_TOKEN_EXPIRE_MINUTES}, fh, indent=2)
failed = [k for k, ok in checks.items() if not ok]
assert not failed, f"isolation checks failed: {failed}"
print(f"Isolation OK: {os.path.basename(settings.DATABASE_URL)} | random per-run JWT secret (not printed) | "
      f"no external credentials | token minutes {settings.ACCESS_TOKEN_EXPIRE_MINUTES}")
PY

rm -f "$DB_FILE"
"$PY" -m alembic upgrade head >/dev/null 2>&1
"$PY" -m app.scripts.seed_departments >/dev/null
PYTHONPATH=. "$PY" "$PKG_DIR/seed/seed_session.py"
PYTHONPATH=. "$PY" "$PKG_DIR/seed/seed_hmc.py"

# Runtime-only change for this disposable server: the suite signs in many times
# per minute, so the in-process login rate limiter is switched off here. No
# backend code is modified.
exec "$PY" - <<PY
import app.core.rate_limit as rl
rl.auth_rate_limiter.enabled = False
import uvicorn
uvicorn.run("app.main:app", host="127.0.0.1", port=int("$API_PORT"), log_level="warning")
PY
