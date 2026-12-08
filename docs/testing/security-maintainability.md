# Sprint 5 Security and Maintainability Testing Report (S5-34)

**Task:** S5-34, due Wed 2 Dec 2026, 22:00
**Report date:** 2 December 2026
**Tester:** Deep
**Baseline:** `main` as supplied in `Campus-Complaint-Management-System-main_1.zip`. The archive has no git history, so no commit hash is recorded.
**Environment:** local run only (Linux, Python 3.13.18, Node 22.23.5, npm 10.9.9, SQLite test database). CI uses Python 3.12 and Node 22, so versions differ slightly.
**Staging:** not reachable from the test machine. Every staging item below is marked **NOT RUN** or **TO CONFIRM** and no staging result is claimed.

Status labels used in this report:

| Label | Meaning |
| :--- | :--- |
| **DONE** | Executed in this run; the result is recorded below |
| **NOT RUN** | Needs approval and access that this run did not have; a runbook is given |
| **TO CONFIRM** | Observed locally or in code, but the deployed behaviour must be checked on staging |

---

## 1. Summary

| Area | Check | Result | Status |
| :--- | :--- | :--- | :---: |
| Dependencies | `pip-audit` (backend, 52 packages) | No known vulnerabilities | **DONE** |
| Dependencies | `npm audit` (frontend, 177 packages) | 5 packages flagged (2 high, 3 moderate), all dev tooling; production dependencies: 0 | **DONE** |
| Dynamic scan | OWASP ZAP baseline on staging | Not executed | **NOT RUN** |
| HTTPS and headers | API headers (local), frontend header config, CORS | API sets 2 of 6 common headers; frontend config sets none | **DONE** (local) / **TO CONFIRM** (staging) |
| Token expiry | JWT lifetime, claims, tests | 24 h access token, no refresh or revocation; expiry and tamper tests pass | **DONE** |
| Role matrix | All 44 API operations x 5 principals | Wrong-role requests were refused on every role-guarded route; one low-risk ordering issue (F-7) | **DONE** |
| Lint | `ruff` (pyflakes rules), `tsc --strict` | Backend: 42 findings in `app/`, 156 in all backend code; frontend type-check clean | **DONE** |
| Maintainability | Structure, layering, file size, complexity | Clean layering, no upward imports; a few oversized files | **DONE** |
| Tests | Backend `pytest`, frontend `vitest`, build | 938 passed, 8 skipped (PostgreSQL-only); 211 passed; build succeeds | **DONE** |

### Findings

Ratings are the tester's judgement.

| ID | Rating | Finding | Section |
| :--- | :---: | :--- | :---: |
| F-1 | Medium | The login rate limit can be bypassed by sending a forged `X-Forwarded-For` header. Reproduced locally with the production start flags. | 3.6 |
| F-2 | Medium | The frontend (Vercel) config sets no security headers. The access token lives in `sessionstorage`, so a missing CSP matters. | 3.3 |
| F-3 | Low | `npm audit` reports 2 high and 3 moderate issues in dev tooling (`happy-dom`, `ws`, `vite`, `vitest`). Fixes are available. | 3.1 |
| F-4 | Low | Access tokens last 24 h with no refresh or server-side revocation. | 3.4 |
| F-5 | Low | The backend container runs as root (no `USER` in the `Dockerfile`). | 3.6 |
| F-6 | Low | `requirements.txt` uses version ranges and includes test packages, so audit results depend on the day of installation. | 4.5 |
| F-7 | Info | `POST /hmc/.../decision` and `/unpublish` check that the complaint exists before checking the caller's role. | 3.5 |
| F-8 | Info | Strict config checks (no localhost CORS, HTTPS redirect URI) apply only when `ENVIRONMENT` is exactly `production`. | 3.6 |
| F-9 | Info | No linter is configured, and neither CI workflow runs lint or `npm audit`. | 4.3 |

**Overall:** no critical issue was found. F-1 and F-2 are the two items worth fixing before the final demo, and the ZAP scan plus the staging header checks are still open.

---

## 2. Scope and method

- **Code and configuration review:** `backend/app`, `backend/Dockerfile`, `backend/Procfile`, `frontend/`, `.github/workflows/`.
- **Executed locally:** dependency audits, linters, the backend and frontend test suites, a production build, a local API instance for header and CORS checks, and a status-code probe of every API operation.
- **Not executed:** anything that needs the deployed services (ZAP, live headers, live TLS). The probe and the spoofing test ran against a local server and an in-memory database only.
- **Not covered:** manual penetration testing, load testing (Locust, #122), and the Playwright GUI suites that the README lists as under review (#121, #124). The `e2e/session` Playwright specs in the archive were also not run.

Commands to reproduce are in Appendix B.

---

## 3. Security

### 3.1 Dependency audits: DONE

**Backend: `pip-audit`.** Run against `backend/requirements.txt` and again against the installed environment. Both runs: **52 dependencies audited, no known vulnerabilities.** Key resolved versions: FastAPI 0.165.0, Starlette 1.10.0, Uvicorn 0.55.0, PyJWT 2.15.1, bcrypt 4.3.0, SQLAlchemy 2.1.9, Pydantic 2.14.4, cryptography 51.0.0.

`requirements.txt` uses ranges rather than pinned versions (F-6), so this result describes the versions resolved on 2 December 2026, not a fixed set.

**Frontend: `npm audit` against `package-lock.json`.** 177 packages in the tree (6 production, 172 development, 53 optional; the groups overlap). **5 packages flagged: 2 high, 3 moderate, 0 critical.** `npm audit --omit=dev` reports **0 vulnerabilities**, so nothing flagged is part of the production dependency set.

| Package | Severity | Direct? | Advisory | Fix available |
| :--- | :---: | :---: | :--- | :---: |
| `happy-dom` (17.0.0 to 21.0.3) | High | Yes | GHSA-834v-8h66-3h79: unsanitized import alias leads to host code execution | Yes |
| `ws` (8.0.0 to 8.22.2) | High | No | GHSA-37g9-w4hg-h9qr: memory exhaustion DoS via unbounded automatic pong responses | Yes |
| `vite` (6.4.4) | Moderate | Yes | GHSA-8g5g-mxqh-grgj: `server.fs.deny` bypassed with queries | Yes |
| `vitest` (up to 4.1.11) | Moderate | Yes | Through `@vitest/mocker` | Yes |
| `@vitest/mocker` (up to 4.1.11) | Moderate | No | GHSA-qxg6-89mg-rqv8 (code injection via manual mock registration) and GHSA-xp26-3454-mjgp (Windows path traversal) | Yes |

All five are build, dev-server or test tooling. The deployed site is static files built by Vite. **Recommendation:** run `npm audit fix` on a branch, then run `npm test` and `npm run build`. This report did not change any dependency.

CI coverage: `backend-ci.yml` runs `pip-audit`, but only when `backend/**` changes. `frontend-ci.yml` has no audit step.

### 3.2 OWASP ZAP baseline: NOT RUN

The scan was not executed. The staging services (`https://ccms-staging-api.onrender.com` and the Vercel frontend) are blocked from the test machine, and scanning needs explicit approval from the team. No ZAP result is reported.

**Before scanning:**

1. Record the team's approval to scan staging. Check the Render and Vercel security-testing policies first.
2. Use only the seeded test accounts and make sure no real student data is on staging.
3. Expect `429` responses from the auth endpoints (limit is 15 per minute per client) and slow first responses from Render cold starts.

**Frontend (passive baseline):**

```bash
mkdir -p zap
docker run --rm -v "$(pwd)/zap:/zap/wrk:rw" -t ghcr.io/zaproxy/zaproxy:stable \
  zap-baseline.py -t https://<FRONTEND_URL> -r zap-frontend.html -J zap-frontend.json -I
```

**API (spec-driven).** Staging should have `/openapi.json` switched off, so export the spec from a local copy and point ZAP at the staging host:

```bash
cd backend
ENVIRONMENT=testing JWT_SECRET=<any 32+ character value> \
  python -c "import json; from app.main import app; print(json.dumps(app.openapi()))" > ../zap/openapi.json
cd ..
docker run --rm -v "$(pwd)/zap:/zap/wrk:rw" -t ghcr.io/zaproxy/zaproxy:stable \
  zap-api-scan.py -t /zap/wrk/openapi.json -f openapi -O https://ccms-staging-api.onrender.com \
  -r zap-api.html -J zap-api.json -I
```

The export command was tested locally and produced a spec with 44 paths. Check the ZAP flags against the current ZAP documentation before running.

**Results to record:**

| Target | Date | High | Medium | Low | Informational | Report | Reviewed by |
| :--- | :--- | :---: | :---: | :---: | :---: | :--- | :--- |
| Frontend (Vercel) | _not run_ | | | | | | |
| API (Render) | _not run_ | | | | | | |

### 3.3 HTTPS and security headers

**API headers: DONE (local instance, `ENVIRONMENT=testing`).** Observed on `GET /health`, `POST /api/v1/auth/login` and `GET /api/v1/users/me`:

| Header | `/health` | `/auth/*` and `/users/me` |
| :--- | :--- | :--- |
| `X-Content-Type-Options` | `nosniff` | `nosniff` |
| `Referrer-Policy` | `no-referrer` | `no-referrer` |
| `Cache-Control` | not set | `no-store` |
| `Strict-Transport-Security` | not set | not set |
| `Content-Security-Policy` | not set | not set |
| `X-Frame-Options` | not set | not set |
| `Permissions-Policy` | not set | not set |

For a JSON API, CSP, framing and permissions headers are low value. HSTS depends on what the hosting platform adds, so it is a staging check.

**CORS: DONE (local).** A preflight from `http://localhost:5173` returns 200 and echoes that origin. A preflight from `https://evil.example` returns 400 with no `Access-Control-Allow-Origin`. `Access-Control-Allow-Credentials` is not sent (`allow_credentials=False`), and allowed methods and headers are an explicit list. `tests/test_cors_methods.py` (5 tests) checks the method list against every route.

**Frontend headers: finding F-2 (Medium).** `frontend/vercel.json` contains only a rewrite to `index.html`. The repo configures no CSP, `X-Frame-Options`, `Referrer-Policy`, `X-Content-Type-Options` or `Permissions-Policy` for the SPA. The app stores its token in `sessionstorage` (3.4), so an XSS bug would expose it, and a CSP is the main defence in depth. No `dangerouslySetInnerHTML`, `eval` or `innerHTML` is used in `frontend/src` outside tests, and React escapes output by default.

Suggested starting point, **untested**. Merge it with the existing `rewrites` block:

```json
{
  "headers": [
    {
      "source": "/(.*)",
      "headers": [
        { "key": "X-Content-Type-Options", "value": "nosniff" },
        { "key": "X-Frame-Options", "value": "DENY" },
        { "key": "Referrer-Policy", "value": "strict-origin-when-cross-origin" },
        { "key": "Permissions-Policy", "value": "camera=(), microphone=(), geolocation=()" }
      ]
    }
  ]
}
```

Add a CSP as `Content-Security-Policy-Report-Only` first. The page loads Google Fonts (`fonts.googleapis.com`, `fonts.gstatic.com`) and calls the API origin, so both must be allowed.

**HTTPS on staging: TO CONFIRM.** Record the results here:

```bash
curl -sI https://ccms-staging-api.onrender.com/health          # headers, HTTP version
curl -sI http://ccms-staging-api.onrender.com/health           # expect redirect to https
curl -s  https://ccms-staging-api.onrender.com/health          # note the "environment" value
curl -s -o /dev/null -w "%{http_code}\n" https://ccms-staging-api.onrender.com/docs   # expect 404
curl -sI https://<FRONTEND_URL>/                               # frontend headers
echo | openssl s_client -connect <host>:443 -servername <host> 2>/dev/null | openssl x509 -noout -issuer -dates
```

| Check | Expected | Staging result |
| :--- | :--- | :--- |
| API served over HTTPS with a valid certificate | yes | _to fill_ |
| HTTP redirects to HTTPS | yes | _to fill_ |
| `Strict-Transport-Security` on API and frontend | present (added by host or app) | _to fill_ |
| `/docs` and `/openapi.json` disabled | 404 | _to fill_ |
| `/health` `environment` value | not `development` or `testing` | _to fill_ |

The code supports these expectations. `ENABLE_API_DOCS` defaults to off unless `ENVIRONMENT` is `development` or `testing` (checked locally with `ENVIRONMENT=staging`). Outside development and testing, the config requires `sslmode=require`, `verify-ca` or `verify-full` on PostgreSQL URLs. `GET /health` is public and returns the project name, version and environment value.

### 3.4 Token expiry and session handling: DONE

| Item | Observed | Source |
| :--- | :--- | :--- |
| Algorithm and secret | HS256 with `JWT_SECRET`; outside development and testing the secret must be at least 32 characters and not the default | `core/config.py` |
| Required claims | `sub`, `iat`, `exp`; tokens missing any are rejected | `core/security.py` |
| Lifetime | `ACCESS_TOKEN_EXPIRE_MINUTES = 1440` (24 h); the login response returns `expires_in` in seconds | `core/config.py`, `auth_service.py` |
| Refresh and revocation | None; tokens are stateless | design |
| Role source | The role is read from the database on every request, not from the token | `dependencies/auth.py` |
| Deactivated accounts | Rejected with 403 on the next request, even with a valid token | `dependencies/auth.py` |
| Email verification link | 30 minutes, single use, stored hashed, consumed atomically | `auth_service.py` |
| Google sign-in | State valid 300 s, one-time ticket 60 s, PKCE S256, verifier stored encrypted (Fernet) | `config.py`, `security.py` |
| Frontend storage | Token in `sessionstorage` (`ccms_auth_token`); the client reads `exp` and signs out when it passes, including across tabs | `api/client.ts`, `lib/jwt.ts` |

Backend tests covering this (all in the passing run): `test_jwt_missing_required_claims`, `test_jwt_expired_token`, `test_jwt_alg_none_and_invalid_signature`, `test_login_jwt_payload_minimization`, `test_deactivated_user_cannot_login`. The Playwright expiry spec (`e2e/session/tests/expiry.spec.ts`) needs a disposable backend with 1-minute tokens (`E2E_TOKEN_MINUTES=1`) and was **not run** here.

**F-4 (Low):** a stolen token stays valid for up to 24 hours and cannot be revoked short of deactivating the account. For this project that can be a documented, accepted limitation. A shorter lifetime would reduce the exposure.

Note: if `GOOGLE_OAUTH_ENCRYPTION_KEY` is unset or shorter than 32 characters, the Fernet key is derived from `JWT_SECRET`. Set a separate key on staging.

### 3.5 Role matrix evidence: DONE

**S5-07 link:** _add Shrey's S5-07 role matrix here._ That document was not in the supplied archive and is not reproduced. The table below was produced independently, so each S5-07 row should map to a row here.

**Method.** A temporary test (not committed) called each of the 44 API operations as five principals against the in-memory test database: anonymous, student, IT staff, Hostel-department staff and admin. Valid payloads were sent for routes that check the role after validation. A `401` or `403` means the request was refused. Any other code (`200`, `404`, `422`) means the caller got past the role check. The full per-operation results are in Appendix A.

| Operations | Guard | Anonymous | Student | IT staff | Hostel staff | Admin |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: |
| 7 public auth routes (register, verify-email, resend-verification, login, Google start, callback, exchange) | none | open | open | open | open | open |
| 16 "any authenticated" routes (`users/me`, Google link and status, `departments`, `locations/hostels`, `feeds/*`, complaint `history`, `staff/residences`, `hmc/*`) | `get_current_user`, then rules in the endpoint or service | 401 | by rule | by rule | by rule | by rule |
| 9 student-only routes (own residence, department suggestions, create, list, view and reopen own complaints) | `require_student` | 401 | allowed | 403 | 403 | 403 |
| 4 staff-only routes (`staff/complaints*`, `staff/me/hostels`) | `require_staff` | 401 | 403 | allowed | allowed | **403** |
| 8 admin-only routes (`admin/*`) | `require_admin` | 401 | 403 | 403 | 403 | allowed |

Observations:

- Admins are refused on the staff-only routes by design and use the `admin/*` routes instead.
- Among the "any authenticated" routes, the list endpoints `GET /staff/residences`, `GET /hmc/publication-requests` and `GET /feeds/hostel` returned 403 for students and IT staff and 200 for Hostel staff and admin. A student needs a verified residence to see the hostel feed.
- `GET /complaints/{id}/history` applies ownership for students and department plus hostel scope for staff, so out-of-scope complaints return 404. This matches `tests/test_hostel_scoped_staff_access.py`.
- The server-side checks are backed by the passing suites `test_sprint3_visibility_matrix.py` (188 tests), `test_sprint3_privacy.py` (48), `test_hostel_scoped_staff_access.py` (21), `test_staff_routes.py` (22), `test_admin_staff_routes.py` (19), `test_admin_metrics_routes.py` (17) and `test_authorization.py` (7).

**F-7 (Info): order of checks on moderation routes.** For `POST /hmc/publication-requests/{id}/decision` and `POST /hmc/complaints/{id}/unpublish`, the service looks up the complaint first and checks the caller's role afterwards (`public_feed_service.py`). A non-moderator therefore gets 404 for an ID that does not exist or is not a public complaint, and 403 for one that is. The only thing revealed is whether an ID belongs to a complaint marked public, and complaint IDs are sequential. The risk is low. Checking the role first would remove it.

### 3.6 Other controls checked

| Control | Result |
| :--- | :--- |
| Login errors | Generic 401 for wrong password, unknown email and over-length passwords; a dummy bcrypt check runs for unknown accounts to reduce timing differences (`test_login_nonexistent_email_exercises_password_verification`) |
| Passwords | bcrypt; input over 72 UTF-8 bytes is rejected instead of silently truncated. The policy is minimum 8 characters and not all whitespace, with no complexity rules |
| Rate limiting | 15 requests per 60 s per client IP, in process memory, on 8 of the 10 `/auth` routes (not `google/callback` or `google/status`). The limiter is not shared across workers or instances, as its own docstring notes |
| Secrets in the repo | No `.env` files in the archive (only `.env.example` files), and `.gitignore` excludes them. A pattern search for Stripe, AWS, Resend, GitHub and Google API keys and private keys found nothing. This is not a full secret scan and cannot see git history |
| Log hygiene | OAuth `code=` and `state=` query values are redacted from logs |
| Config guards outside dev and testing | Non-default 32+ character JWT secret, `DEBUG` off, no wildcard CORS, no demo seeding, real email provider, TLS on PostgreSQL |
| Demo credentials | `backend/README.md` documents dev credentials and `config.py` has dev defaults for them. `ALLOW_DEMO_SEEDING` is refused outside development and testing. **TO CONFIRM:** that no demo account with these passwords exists on staging |
| `ruff` security rules (S) | 10 hits in `app/` and `scripts/`, all reviewed: dev-default values guarded by the config validator, `token_type="bearer"` and a URL constant flagged as "passwords", two `try/except/pass` blocks (one is the CORS comma-split fallback), and a test-script password in `scripts/verify_deployment.py` |

**F-1 (Medium): login rate limit bypass through `X-Forwarded-For`.**

- `Procfile` and `Dockerfile` start Uvicorn with `--proxy-headers --forwarded-allow-ips='*'`. With `*`, Uvicorn 0.55.0 takes the **left-most** `X-Forwarded-For` value as the client address (`get_trusted_client_address`), and a caller controls that value.
- The rate limiter keys on `request.client.host`, which is therefore attacker-controlled.
- Local reproduction against `/api/v1/auth/login`, started with the production flags:

| Test | Requests | Result |
| :--- | :---: | :--- |
| Same `X-Forwarded-For` every time | 20 | 15 x `401`, then 5 x `429` |
| A different forged `X-Forwarded-For` each time | 20 | 20 x `401`, never limited |
| Forged value followed by `, 10.0.0.5` (simulating a proxy that appends) | 20 | 20 x `401`, never limited |

- **Impact:** brute-force and email-sending protection (`register`, `resend-verification`) can be avoided if the platform passes a client-supplied header through. bcrypt's cost slows guessing but is not a replacement for the limiter.
- **TO CONFIRM on staging:** whether Render's edge overwrites or sanitises a client-supplied header. This was not tested against staging.
- **Fix options:** read the right-most `X-Forwarded-For` entry (the one the platform proxy adds) when building the limiter key, or set `--forwarded-allow-ips` to the proxy's address range. Either needs a check on staging.

**F-1 status: fixed in code (CCMS-25), staging check still pending.**

- All limiters now key on `app/core/client_ip.py::client_ip()`, which takes the entry `TRUSTED_PROXY_HOPS` places from the **right** of `X-Forwarded-For`. That entry is added by our own proxy, so a client cannot choose it. `request.client.host` is no longer used.
- `TRUSTED_PROXY_HOPS` defaults to `1` when `RENDER=true` (Render always sets it) and to `0` elsewhere. With `0`, `X-Forwarded-For` is ignored and the TCP peer is used.
- Trust boundary: Render's proxy appends the address it saw to `X-Forwarded-For` and keeps any client-supplied entries (reported by Render users in the Render community forum; not in Render's official docs). That makes exactly one trusted hop. `--proxy-headers --forwarded-allow-ips='*'` stays in `Procfile`/`Dockerfile` because `X-Forwarded-Proto` is still needed for the `https` scheme; only the client address is now taken from our helper.
- Local re-run with the production flags and `RENDER=true`, a different forged value each time followed by the appended "real" address: **15 × `401`, then 5 × `429`** (was 20 × `401`).
- **Deployment:** no change is required on Render. Setting `TRUSTED_PROXY_HOPS=1` in the Render environment makes the choice explicit. For a local run without a proxy, leave it unset (or `0`). If a CDN or another proxy is ever put in front of Render, raise it by one per extra proxy.
- **TO CONFIRM on staging (not production):** from one machine, send about 20 failed logins with a different `X-Forwarded-For` value each time; expect `429` after 15. If two different real users are ever limited together, Render is adding more than one entry: check the header and adjust `TRUSTED_PROXY_HOPS`.

**F-5 (Low):** `backend/Dockerfile` has no `USER` directive, so the container runs as root. This matters if Render builds from the Dockerfile.

**F-8 (Info):** the localhost-origin and HTTPS-redirect-URI checks in `validate_security` run only when `ENVIRONMENT == "production"`. A staging service named anything else gets the general checks (secret, DEBUG, wildcard CORS, TLS) but not those two. The `/health` check in 3.3 shows which value staging uses.

---

## 4. Maintainability

### 4.1 Folder structure: DONE

- **Backend** (`backend/`): `app/` with `api/v1/endpoints` (14 route modules), `core`, `db`, `dependencies`, `models` (18), `repositories` (3), `schemas` (15), `services` (17) and `scripts`; plus `alembic/` migrations, `scripts/` and `tests/`.
- **Frontend** (`frontend/src`): `api`, `components`, `context`, `hooks`, `layouts`, `lib`, `pages`, `routes`, `styles`, `types`, `utils` and `test`. `features/` and `services/` contain only `.gitkeep`.
- **Elsewhere:** `ml/` (datasets and evaluation), `e2e/session/` (Playwright session tests), `docs/`, `Documents/`, `.github/workflows/`.
- **Size:** `backend/app` is 9,735 lines against 16,562 lines of backend tests. `frontend/src` is 8,202 lines of TypeScript against 6,572 lines of tests.

Naming is consistent: one schema, service and endpoint module per feature area, and migrations are numbered.

### 4.2 Layering: DONE

An import-graph check of `backend/app` found **no upward or cross-layer imports**: services never import `api`, models never import services or schemas, and schemas never import services.

| Importer | Imports from |
| :--- | :--- |
| `api` | `services` (23 import statements), `schemas` (20), `models` (19), `dependencies` (14), `db` (14) |
| `services` | `models` (61), `schemas` (12), `core` (6), `repositories` (2) |
| `repositories` | `models` (9) |
| `models` | `db` (18) |

Weak spots:

- Four endpoint modules run database queries or commits themselves instead of going through a service: `admin_staff.py` (4 queries, 1 commit), `complaints.py` (2 queries, in the history endpoint), `staff_scope.py` (1 query) and `users.py` (1 commit).
- The repository layer is only partly adopted: 3 modules, used by 2 services. Most services query models directly. That works but the layer boundary is uneven.
- Role and scope rules sit in three places (`dependencies/auth.py`, endpoint bodies, services), which makes a role audit harder. This report needed all three to build the matrix in 3.5.

### 4.3 Lint and type checks: DONE

The repo has **no linter configuration** (no `ruff`, `flake8`, `eslint` or `prettier` files) and neither CI workflow has a lint step (F-9). Results below come from an ad-hoc run that is not part of the project.

**Backend:** `ruff 0.17.6 --isolated --select E4,E7,E9,F` (pyflakes and basic error rules).

| Location | Findings | Breakdown |
| :--- | :---: | :--- |
| `backend/app` | 42 | 36 unused imports (F401), 5 unused variables (F841), 1 late import (E402) |
| `backend/scripts` | 47 | |
| `backend/alembic` | 3 | |
| `backend/tests` | 64 | |
| **Total** | **156** | 38 of the 42 in `app/` are auto-fixable |

Caution before running `ruff --fix`: 23 of the 36 unused imports in `app/` are in `app/models/`, and several of those are sibling-model imports. Check that SQLAlchemy relationships still resolve after removing them.

**Frontend:** `tsc --noEmit` with `"strict": true` reports no errors, and `npm run build` succeeds. `noUnusedLocals` and `noUnusedParameters` are off. There is 1 use of `any` or `@ts-ignore` outside tests.

### 4.4 Largest files and complexity: DONE

| File | Lines | Note |
| :--- | :---: | :--- |
| `frontend/src/pages/pages.css` | 1,774 | Shared stylesheet for the pages |
| `frontend/src/pages/StaffDashboard.tsx` | 1,137 | Largest component |
| `backend/app/services/google_auth_service.py` | 977 | Largest backend module |
| `frontend/src/context/AuthContext.tsx` | 653 | Session, tabs and Google flow in one context |
| `frontend/src/pages/RaiseComplaintPage.tsx` | 633 | |
| `frontend/src/pages/CampusFeedPage.tsx` | 572 | |
| `frontend/src/pages/AdminDashboard.tsx` | 506 | |
| `backend/app/services/complaint_lifecycle_service.py` | 464 | |
| `backend/app/services/public_feed_service.py` | 462 | |

The largest test files are `backend/tests/test_google_auth.py` (1,500), `frontend/src/test/campusFeed.test.tsx` (1,408) and `backend/tests/test_sprint2_acceptance.py` (1,029).

Cyclomatic complexity above 10 (`ruff` rule C901): 9 functions in `backend/app`. The highest are `Settings.validate_security` (22), `find_similar` in `duplicate_service.py` (19), `seed_sprint2_demo` (16) and `handle_google_callback` (15).

**Suggested splits** (none applied): break `StaffDashboard.tsx` into queue, detail and residence panels; split `google_auth_service.py` into token verification, callback handling and account linking; move page styles out of `pages.css` next to their components.

### 4.5 Tests and CI: DONE

| Suite | Result |
| :--- | :--- |
| Backend `pytest` (SQLite, as CI) | **938 passed, 8 skipped** in 290 s. All 8 skips need `CCMS_DISPOSABLE_TEST_POSTGRES_URL` or `TEST_POSTGRESQL_URL`; CI runs them in its separate `postgres` job |
| Frontend `vitest` | **211 passed** across 19 test files |
| Frontend `npm run build` | Succeeds (JS bundle 268 kB, 81 kB gzipped) |

CI coverage: backend tests, PostgreSQL migration and concurrency tests, `pip-audit`, frontend tests and build. Missing: lint, `npm audit`, any SAST or secret scanning, and a scheduled dependency scan. Both workflows use path filters, so a new advisory in unchanged dependencies is not caught until `backend/**` or `frontend/**` changes.

**F-6 (Low):** `backend/requirements.txt` has no lock file or pins, and includes `pytest`, `httpx` and `httpx2` alongside runtime packages. Builds are not reproducible and the production image carries test tooling. A `requirements-dev.txt` plus pinned or constrained runtime versions would fix both.

---

## 5. Recommended follow-ups

| Priority | Action | Owner |
| :---: | :--- | :--- |
| 1 | Fix the limiter key so a forged `X-Forwarded-For` cannot reset the count (F-1), then re-run the local reproduction | Backend |
| 2 | Add security headers to `frontend/vercel.json` and trial a report-only CSP (F-2) | Frontend |
| 3 | Run the staging header checks in 3.3 and fill in the tables | Tester |
| 4 | With approval, run the ZAP baseline per 3.2 and record the results | Tester |
| 5 | Run `npm audit fix` on a branch, then tests and build (F-3) | Frontend |
| 6 | Link S5-07 in 3.5 and reconcile its rows with the table | Shrey / tester |
| 7 | Decide whether the 24 h token lifetime is acceptable and document it (F-4) | Team |
| 8 | Add a `ruff` config and an `npm audit` / `ruff` step to CI; split dev requirements from runtime (F-6, F-9) | Dev |
| 9 | Commit the role probe as a regression test so the matrix is checked on every run | Backend |

---

## 6. Limitations

- No staging result is reported. ZAP, live headers and live TLS are open items.
- The rate-limit reproduction and header checks used a local server, not Render.
- The role matrix was observed on an in-memory SQLite database with empty tables, so `404` means "reached the handler with a missing ID". Object-level rules (ownership, hostel scope, visibility) are evidenced by the existing test suites, not by the probe.
- The Python version differs from CI (3.13.18 against 3.12), and unpinned dependencies resolved to the versions available on 2 December 2026.
- Lint results come from an ad-hoc `ruff` run, not a project configuration.
- Severity ratings are the tester's judgement.

---

## Appendix A: Observed status codes for all 44 operations

Observed by the temporary probe described in 3.5. `401`/`403` = refused; other codes = the request passed the role check. Payloads were minimal, so `422` means validation failed after the role check, and `404` means the object ID did not exist.

| Method | Path | Anonymous | Student | IT staff | Hostel staff | Admin |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: |
| POST | `/api/v1/auth/register` | 422 | 422 | 422 | 422 | 422 |
| POST | `/api/v1/auth/verify-email` | 422 | 422 | 422 | 422 | 422 |
| POST | `/api/v1/auth/resend-verification` | 422 | 422 | 422 | 422 | 422 |
| POST | `/api/v1/auth/login` | 422 | 422 | 422 | 422 | 422 |
| POST | `/api/v1/auth/google/start` | 422 | 422 | 422 | 422 | 422 |
| GET | `/api/v1/auth/google/callback` | 200 | 200 | 200 | 200 | 200 |
| POST | `/api/v1/auth/google/exchange` | 422 | 422 | 422 | 422 | 422 |
| POST | `/api/v1/auth/google/link/start` | 401 | 422 | 422 | 422 | 422 |
| POST | `/api/v1/auth/google/link/exchange` | 401 | 422 | 422 | 422 | 422 |
| GET | `/api/v1/auth/google/status` | 401 | 200 | 200 | 200 | 200 |
| GET | `/api/v1/users/me` | 401 | 200 | 200 | 200 | 200 |
| PATCH | `/api/v1/users/me` | 401 | 200 | 200 | 200 | 200 |
| GET | `/api/v1/users/me/residence` | 401 | 404 | 403 | 403 | 403 |
| PATCH | `/api/v1/users/me/residence` | 401 | 422 | 403 | 403 | 403 |
| GET | `/api/v1/departments` | 401 | 200 | 200 | 200 | 200 |
| POST | `/api/v1/departments/suggest` | 401 | 422 | 403 | 403 | 403 |
| POST | `/api/v1/complaints/suggest` | 401 | 422 | 403 | 403 | 403 |
| POST | `/api/v1/complaints/duplicate-suggestions` | 401 | 422 | 403 | 403 | 403 |
| POST | `/api/v1/complaints` | 401 | 422 | 403 | 403 | 403 |
| GET | `/api/v1/complaints/mine` | 401 | 200 | 403 | 403 | 403 |
| GET | `/api/v1/complaints/{id}/history` | 401 | 404 | 404 | 404 | 404 |
| POST | `/api/v1/complaints/{id}/reopen` | 401 | 404 | 403 | 403 | 403 |
| GET | `/api/v1/complaints/{id}` | 401 | 404 | 403 | 403 | 403 |
| GET | `/api/v1/staff/complaints` | 401 | 403 | 200 | 200 | 403 |
| GET | `/api/v1/staff/complaints/{id}` | 401 | 403 | 404 | 404 | 403 |
| PATCH | `/api/v1/staff/complaints/{id}/status` | 401 | 403 | 404 | 404 | 403 |
| GET | `/api/v1/staff/residences` | 401 | 403 | 403 | 200 | 200 |
| POST | `/api/v1/staff/residences/{id}/decision` | 401 | 403 | 403 | 404 | 404 |
| GET | `/api/v1/staff/me/hostels` | 401 | 403 | 200 | 200 | 403 |
| GET | `/api/v1/locations/hostels` | 401 | 200 | 200 | 200 | 200 |
| GET | `/api/v1/feeds/departments/{id}` | 401 | 200 | 200 | 200 | 200 |
| GET | `/api/v1/feeds/hostel` | 401 | 403 | 403 | 200 | 200 |
| GET | `/api/v1/feeds/items/{id}` | 401 | 404 | 404 | 404 | 404 |
| GET | `/api/v1/hmc/publication-requests` | 401 | 403 | 403 | 200 | 200 |
| POST | `/api/v1/hmc/publication-requests/{id}/decision` | 401 | 404 | 404 | 404 | 404 |
| POST | `/api/v1/hmc/complaints/{id}/unpublish` | 401 | 404 | 404 | 404 | 404 |
| GET | `/api/v1/admin/coverage-gaps` | 401 | 403 | 403 | 403 | 200 |
| GET | `/api/v1/admin/metrics/resolution` | 401 | 403 | 403 | 403 | 200 |
| GET | `/api/v1/admin/metrics/summary` | 401 | 403 | 403 | 403 | 200 |
| GET | `/api/v1/admin/metrics/resolution/by-hostel` | 401 | 403 | 403 | 403 | 200 |
| GET | `/api/v1/admin/staff` | 401 | 403 | 403 | 403 | 200 |
| PUT | `/api/v1/admin/staff/{id}/hostels` | 401 | 403 | 403 | 403 | 422 |
| GET | `/api/v1/admin/complaints` | 401 | 403 | 403 | 403 | 200 |
| GET | `/api/v1/admin/complaints/{id}` | 401 | 403 | 403 | 403 | 404 |

The two `404` rows for `POST /hmc/...` across all roles illustrate F-7: the existence lookup runs before the role check.

## Appendix B: Commands used

```bash
# Backend (from backend/)
pip install -r requirements.txt pip-audit ruff
pip-audit -r requirements.txt
pip-audit
ENVIRONMENT=testing JWT_SECRET=test_secret_key_for_ci_pipeline_minimum_32_characters_long pytest -q
ruff check --isolated --select E4,E7,E9,F backend --statistics
ruff check --isolated --select C901 --config 'lint.mccabe.max-complexity = 10' backend/app

# Frontend (from frontend/)
npm ci
npm audit
npm audit --omit=dev
npx tsc --noEmit -p .
npm test -- --run
npm run build

# Rate-limit reproduction (local server started with the production flags)
uvicorn app.main:app --host 127.0.0.1 --port 8765 --proxy-headers --forwarded-allow-ips='*'
for i in $(seq 1 20); do
  curl -s -o /dev/null -w "%{http_code} " -H "X-Forwarded-For: 198.51.100.$i" \
    -H 'Content-Type: application/json' \
    -d '{"email":"nobody@dau.ac.in","password":"wrongpass1"}' \
    http://127.0.0.1:8765/api/v1/auth/login
done
```
