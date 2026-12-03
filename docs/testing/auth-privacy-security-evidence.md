# CCMS Auth, Privacy & Security Evidence (Sprint 5)

**Owner:** Shrey (S5-07, S5-25, S5-34; distinct from general codebase maintainability in `#160`)  
**Verified Baseline:** `origin/main` (`1a443d6`, 3 December 2026) plus merged-with-`main` verification on PR `#146` (`c0f5c18`) and PR `#117` (`a59b9ec`)

---

## 1. HTTP Security Response Headers & Client Session Model

Verified in [`backend/app/main.py`](../../backend/app/main.py) (`add_api_security_headers` middleware and `readiness_check`) and [`frontend/src/api/client.ts`](../../frontend/src/api/client.ts):

| Control | Value / Behavior | Scope | Purpose |
|---|---|---|---|
| `X-Content-Type-Options` | `nosniff` | All API responses (`add_api_security_headers`) | Prevents MIME-type sniffing |
| `Referrer-Policy` | `no-referrer` | All API responses (`add_api_security_headers`) | Prevents URL/query parameter leakage across origins |
| `Cache-Control` | `no-store` | `/api/v1/auth*`, `/api/v1/users/me` (`add_api_security_headers`), and `/health/ready` (`readiness_check`) | Prevents browser/intermediate caching of auth payloads, profiles, and readiness probes (`/health` liveness does **not** set `Cache-Control: no-store`) |
| **OAuth log redaction** | `SensitiveQueryFilter` | Root & `uvicorn.access` logs (`backend/app/main.py`) | Strips `code=` and `state=` query parameters (`[QUERY_PARAMS_REDACTED]`) |
| **CORS hardening** | Allowed methods `["GET", "POST", "PUT", "PATCH", "OPTIONS", "HEAD"]`, `allow_credentials=False` | FastAPI `CORSMiddleware` (`backend/tests/test_cors_methods.py`) | Bearer header auth only (never cookies); mutating removals (`/hmc-groups/{id}/members/{user_id}/remove`, `/admin/signup-codes/{type}/disable`) use `POST` to preserve the method surface |
| **Multi-tab session isolation (`#138`)** | `window.localStorage` (`TOKEN_KEY = 'ccms_auth_token'`) + per-tab in-memory `sessionToken` + `storage` event sync (`frontend/src/api/client.ts`) | Frontend SPA requests & `AuthContext` | Persists session across refreshes/tabs for one browser profile, while each tab pins outgoing requests to its adopted in-memory `sessionToken` so another tab signing in never mutates an open page's in-flight token silently |

---

## 2. Authentication, Password Hashing, Recovery & Signup Codes

Verified in [`backend/app/core/security.py`](../../backend/app/core/security.py), [`backend/app/dependencies/auth.py`](../../backend/app/dependencies/auth.py), [`backend/app/api/v1/endpoints/admin_signup_codes.py`](../../backend/app/api/v1/endpoints/admin_signup_codes.py), and PR `#117` (`a59b9ec`):

| Control | Implementation | Verification |
|---|---|---|
| **Password hashing** | `bcrypt` via `get_password_hash` / `verify_password`; explicit `<= 72` UTF-8 byte boundary | `test_auth.py`, `test_password_reset.py` |
| **JWT access tokens** | HS256 signed JWT (`create_access_token` / `decode_access_token`); requires `sub`, `iat`, `exp` (`ACCESS_TOKEN_EXPIRE_MINUTES=1440`); `get_current_user` enforces `user.is_active` (`403` when deactivated) | `test_auth.py`, `test_authorization.py` |
| **PKCE OAuth verification** | SHA-256 base64url challenge + constant-time comparison (`verify_pkce_challenge`) | `test_google_auth.py` |
| **Password reset tokens (`#117`)** | Single-use CSPRNG token, 30-minute TTL, stored hashed via SHA-256 (`hash_token`), atomic consumption (`used_at`) | `test_password_reset.py` (in PR `#117`) |
| **Session revocation (`#117`)** | `get_current_user` validates JWT `iat` against latest `PasswordResetToken.used_at`; returns `401` for tokens issued prior to a completed password reset or password change (`Requesting another reset link` leaves `used_at=None` and does **not** end active sessions) | `test_password_reset.py` |
| **Reset email & rate-limit safety (`#117`)** | Neutral `202` response regardless of account existence; `recovery_rate_limiter` + `password_reset_rate_limiter` (3/hr/email) isolated from `auth_rate_limiter`; recipient `to_email` excluded from logs | `test_password_reset.py` |
| **Staff & HMC signup codes (`#173`, `0019`)** | One shared active code per `account_type` (`staff` \| `hmc`) stored as SHA-256 hash in `staff_signup_codes`; code entry normalized case-insensitively without spaces/dashes; admin role cannot be self-registered | `test_staff_signup.py`, `test_sprint5_privacy.py` (`#146`) |

**Documented Security Trade-Off (Staff/HMC Shared Signup Codes):**
Admin-generated signup codes in `/admin/signup-codes` are **shared per account kind** (`staff` or `hmc`), bypass student email verification (`email_verified=True`), and auto-link new `hmc` accounts to their chosen HMC group (`assigned_by_user_id` = self). Anyone holding an active code can create a `staff` or `hmc` account with an eligible campus email until the admin regenerates or disables that code (`/admin/signup-codes/{account_type}/generate` or `/disable`). Admin accounts remain CLI-only (`app/scripts/create_staff_user.py`).

---

## 3. Authorization, Role Boundaries & Privacy Matrix Summary

Role guards in `backend/app/dependencies/auth.py` (`require_student`, `require_staff`, `require_admin`, `require_staff_or_admin`) and `backend/app/api/v1/endpoints/hmc_member.py` (`require_hmc = RoleChecker(["hmc"])`), combined with department, S4-04 `StaffHostelAssignment` (`app/services/hostel_scope_service.py`), and HMC-group feed/handling rules (`HMCGroup`, `HMCGroupFloor`, `HMCGroupModerator`), are regression-tested in [`backend/tests/test_sprint5_privacy.py`](../../backend/tests/test_sprint5_privacy.py) (`#146` merged with `1a443d6`: **54 passed, 2 feature-gated skipped** — Comments PR `#115` and Feedback PR `#163`):

- **401 Fail-Closed:** Anonymous requests without a valid bearer token are rejected on all private student, history, staff, admin, profile, HMC, signup-code, and comment routes.
- **403 Role Boundary:** Students and admins are blocked from `/staff/*`; staff and admins are blocked from student-only `/complaints/{id}`; students and staff are blocked from `/admin/*` and `/admin/signup-codes*`; non-Hostel staff and students are blocked from `/hmc/publication-requests*`; `hmc` role accounts (`require_hmc`) are blocked (`403`) from student, staff, admin, `/hmc-groups`, and `/admin/signup-codes` routes.
- **404 Anti-Enumeration & Hostel/Group Scope Isolation:** Out-of-department staff, other-hostel staff, and Hostel staff with 0 `StaffHostelAssignment` rows receive `404` on complaint detail/status/history routes; legacy free-text `hostel` fields never override canonical `floor_id` and fail closed on unknown or duplicate hostel names. Students on hostel feeds (`GET /api/v1/feeds/hostel`, `GET /api/v1/feeds/items/{id}`) are restricted strictly to floors inside their own verified residence's active `HMCGroup` (even within the same hostel).
- **HMC Complaint Handling & Escalation Isolation (`#169`, `0018`):** Hostel complaints routed to an active HMC-moderated group (`handling_level = "hmc"`) are hidden (`404`) from `hostel_staff_in` until escalated via `POST /api/v1/hmc-member/complaints/{id}/escalate`. Once escalated (`handling_level = "staff"`), `hmc` accounts keep read-only `GET` access (`can_act = false`) while `PATCH /status` returns `409`, and in-scope Hostel staff gain `200` access (out-of-scope Hostel staff still receive `404`).
- **Zero Feed/Search Identity Leakage:** Seeded `ComplaintComment` and `ComplaintFeedback` rows never appear in department feeds, hostel feeds, single feed items, or duplicate suggestions; staff search `?q=` does not match student names or emails; `/hmc-member/complaints*` excludes reporter identity.
- **Self-only Profile Mutation:** `PATCH /api/v1/users/me` (`#139`) mutates only `current_user.name` and rejects privilege fields (`role`, `department_id`, `user_id`) with `422`.

---

## 4. Dependency Security Audit

- **Python dependencies (`pip-audit`):** Historical GitHub Backend CI (`run 46414663285` on commit `d7e3f47`) reported **`No known vulnerabilities found`**. (Dependency audit was not re-run locally on `1a443d6`; tracked in GitHub Backend CI on each PR.)
- **Authorized DAST / OWASP ZAP Baseline:** Not executed in local workspaces; reserved for staging/disposable instances authorized by the repository maintainer (Taksh).

---

## 5. Maintainability & Schema Hygiene Checks

- **Strict schema validation:** Request DTOs (`StaffComplaintStatusUpdate`, `UserProfileUpdate`, `DuplicateSuggestionRequest`, `HmcEscalateRequest`, `HmcMemberLinkRequest`, password-reset schemas) use `ConfigDict(extra="forbid")` to reject unexpected/privilege parameters cleanly (`422`).
- **Layered separation of concerns:** FastAPI route handlers (`app/api/v1/endpoints/`) delegate validation/transactions to dedicated domain services (`app/services/`) and SQLAlchemy models/repositories (`app/models/`, `app/repositories/`).
- **Database migration safety:** Single linear Alembic chain verified cleanly (`0016_complaint_feedback` → `0017_password_reset_tokens` → `0018_hmc_complaint_handling` → `0019_staff_signup_codes`); `0017` is already merged on `origin/main` (`1a443d6`) and shared directly by `#117` without creating multiple Alembic heads.
- **Frontend static type check & build:** `tsc && vite build` (`npm run build`) compiles cleanly with zero TypeScript errors on `origin/main` (`1a443d6`) and on merged PR `#117` (`a59b9ec`).
- **CORS route completeness check:** `backend/tests/test_cors_methods.py` enforces parity between FastAPI route HTTP methods and configured CORS allowed methods.
