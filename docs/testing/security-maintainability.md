# CCMS Security & Maintainability Verification Report (Sprint 5)

**Owners:** Deep & Shrey (Shared Testing — S5-07, S5-25, S5-34)  
**Verified Codebase:** `origin/main` (`d7e3f47`) plus verified security controls in PR `#117` (S5-25), PR `#144` (S5-03), and PR `#146` (S5-07)

---

## 1. HTTP Security Response Headers

Verified in [`backend/app/main.py`](../../backend/app/main.py) (`add_api_security_headers` middleware):

| Header | Value / Rule | Scope | Purpose |
|---|---|---|---|
| `X-Content-Type-Options` | `nosniff` | All API responses | Prevents MIME-type sniffing |
| `Referrer-Policy` | `no-referrer` | All API responses | Prevents URL/query parameter leakage across origins |
| `Cache-Control` | `no-store` | `/api/v1/auth*`, `/api/v1/users/me`, `/health`, `/health/ready` | Prevents shared/browser caching of auth tokens, user profiles, and health payloads |

Additional runtime & log protections in `backend/app/main.py`:
- **OAuth query redaction (`SensitiveQueryFilter`):** Strips `code=` and `state=` query parameters from root and `uvicorn.access` logs (`[QUERY_PARAMS_REDACTED]`).
- **CORS hardening:** Explicit allowed methods `["GET", "POST", "PUT", "PATCH", "OPTIONS", "HEAD"]` (validated against every FastAPI route by `backend/tests/test_cors_methods.py`) and `allow_credentials=False` (bearer tokens via `Authorization` header, never ambient cookies).
- **Per-tab session isolation (`#138`):** Frontend stores auth state in `sessionStorage` rather than shared `localStorage`, preventing cross-tab session bleed when multiple accounts are tested in separate browser tabs.

---

## 2. Authentication, Password Hashing & Token Expiry

Verified in [`backend/app/core/security.py`](../../backend/app/core/security.py), [`backend/app/dependencies/auth.py`](../../backend/app/dependencies/auth.py), and PR `#117`:

| Control | Implementation | Verification |
|---|---|---|
| **Password hashing** | `bcrypt` via `get_password_hash` / `verify_password`; enforces explicit `<= 72` UTF-8 byte boundary | `test_auth.py`, `test_password_reset.py` |
| **JWT access tokens** | HS256 signed JWT (`create_access_token` / `decode_access_token`); requires `sub`, `iat`, `exp` (`ACCESS_TOKEN_EXPIRE_MINUTES=1440` default); `get_current_user` enforces `user.is_active` (`403` when deactivated) | `test_auth.py`, `test_authorization.py` |
| **PKCE OAuth verification** | SHA-256 base64url challenge + constant-time check (`verify_pkce_challenge`) | `test_google_auth.py` |
| **Password reset tokens (`#117`)** | Single-use opaque token, 30-minute TTL, stored hashed via SHA-256 (`hash_token`), atomic consumption (`used_at`) | `test_password_reset.py` (64 targeted tests passed) |
| **Session revocation (`#117`)** | `get_current_user` validates JWT `iat` against latest `PasswordResetToken.used_at`; returns `401` for tokens issued before a password reset or password change (never on merely requesting a reset email) | `test_password_reset.py` |
| **Reset email & rate-limit safety (`#117`)** | Neutral `202` response regardless of account existence; `recovery_rate_limiter` + `password_reset_rate_limiter` (3/hr/email) isolated from `auth_rate_limiter`; recipient `to_email` excluded from logs | `test_password_reset.py` |

---

## 3. Authorization & 9-Role Privacy Matrix Summary

Role guards in `backend/app/dependencies/auth.py` (`require_student`, `require_staff`, `require_admin`, `require_staff_or_admin`, `require_any_authenticated`) combined with service-layer department and S4-04 `StaffHostelAssignment` scoping (`app/services/hostel_scope_service.py`) are regression-tested in [`backend/tests/test_sprint5_privacy.py`](../../backend/tests/test_sprint5_privacy.py) (`#146`, **52 passed / 3 feature-gated skipped on `main`; 55 passed / 0 skipped when integrated with `#115` + `#144` + Patch 07**):

- **401 Fail-Closed:** Anonymous requests without valid bearer token rejected on all private student, history, staff, admin, profile, HMC, and comment endpoints.
- **403 Role Boundary:** Students/Admins blocked from `/staff/*`; Staff/Admins blocked from student-only `/complaints/{id}`; Students/Staff blocked from `/admin/*`; non-Hostel staff & students blocked from `/hmc/publication-requests*`.
- **404 Anti-Enumeration & Scope Isolation:** Out-of-department staff, other-hostel staff, and Hostel staff with 0 `StaffHostelAssignment` rows receive `404` on complaint detail/status/history routes; legacy free-text `hostel` fields never override canonical `floor_id` and fail closed on unknown or duplicate hostel names.
- **Zero Feed/Search Identity Leakage:** Seeded `ComplaintComment` and `ComplaintFeedback` rows never appear in department feeds, hostel feeds, single feed items, or duplicate suggestions; staff search `?q=` does not match student names or emails.
- **Self-only Profile Mutation:** `PATCH /api/v1/users/me` (`#139`) mutates only `current_user.name` and rejects privilege fields (`role`, `department_id`, `user_id`) with `422`.

---

## 4. Dependency Security Audit

- **Python dependencies (`pip-audit`):** Ran in GitHub Backend CI (`run 46414663285` on `origin/main` commit `d7e3f47`): **`No known vulnerabilities found`**.
- **Authorized DAST / OWASP ZAP Baseline:** Deferred / not executed in this local workspace. An automated ZAP baseline scan must only be executed against a dedicated staging/disposable instance authorized by the repository maintainer (Taksh).

---

## 5. Maintainability & Schema Hygiene Checks

- **Strict schema validation:** Request DTOs (`StaffComplaintStatusUpdate`, `UserProfileUpdate`, `DuplicateSuggestionRequest`, password-reset & feedback schemas) configure `ConfigDict(extra="forbid")` to reject unexpected/privilege parameters cleanly (`422`).
- **Layered separation of concerns:** FastAPI route handlers (`app/api/v1/endpoints/`) delegate validation/transactions to dedicated domain services (`app/services/`) and SQLAlchemy models/repositories (`app/models/`, `app/repositories/`).
- **Database migration safety:** Single linear Alembic chain verified up to `0017` on `main` (`python scripts/test_migration_flow.py` in CI run `46414663285`), consumed directly by `#117` without mutating merged migrations.
- **Frontend static type check & build:** `tsc && vite build` (`npm run build`) compiles cleanly with zero TypeScript errors in CI (`46411608316` on `main`, and PR `#117`, `#123`, `#140`).
- **CORS route completeness check:** `backend/tests/test_cors_methods.py` enforces parity between FastAPI route HTTP methods and configured CORS allowed methods.
