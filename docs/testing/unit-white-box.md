# CCMS Unit, White-Box & Coverage Evidence (Sprint 5)

**Owners:** Deep & Shrey (Shared Testing — S5-07, S5-16, S5-25, S5-33, S5-03 handover)  
**Baseline `main` Commit:** `d7e3f47` (`origin/main`, 2 December 2026)  
**Supporting Feature/Test PRs:** `#117` (S5-25 Password Reset), `#144` (S5-03 Reject Backend), `#146` (S5-07 Privacy & Role Matrix), `#143` (Deep Final Test Report, review requested changes), `#145` (Deep Mutation Testing, review requested changes)

---

## 1. Integrated CI & Test Suite Runs (Verified Baseline)

| Suite / Environment | Exact Command | Scope & Conditions | Observed Result | Source |
|---|---|---|---|---|
| **Backend CI (SQLite)** | `pytest -q` | `origin/main` (`d7e3f47`) | **938 passed, 8 skipped** | GitHub Run `46414663285` |
| **Backend Dependency Audit** | `pip-audit` | `origin/main` (`d7e3f47`) | **No known vulnerabilities found** | GitHub Run `46414663285` |
| **PostgreSQL Migration & Concurrency** | `python scripts/test_migration_flow.py` + `pytest -v -rs ... -k postgresql` | PostgreSQL 16 service container on `origin/main` (`d7e3f47`) | **20 passed, 0 concurrency skips** (5/5 S4-08 tests ran) | GitHub Run `46414663285` |
| **Frontend CI** | `npm test -- --run` & `npm run build` | `origin/main` (`70da29b`), Node 22 | **19 files / 211 tests passed**; `tsc` & Vite build succeeded | GitHub Run `46411608316` |
| **Privacy & 9-Role Matrix (`#146`)** | `pytest tests/test_sprint5_privacy.py -v` | Branch `sprint-5/shrey-s5-07-privacy-tests` (`6496ac8`) on `origin/main` | **52 passed, 3 skipped** (pending `#115`, `#144`, Patch 07) | Local + PR `#146` CI |
| **Privacy Matrix Integrated Check** | `pytest tests/test_sprint5_privacy.py -v` | Disposable worktree: `origin/main` + `#144` + `#115` + Patch 07 | **55 passed, 0 skipped** (all 3 pending feature matrices green) | Local verification |
| **Password Reset Backend (`#117`)** | `pytest tests/test_password_reset.py tests/test_auth.py tests/test_gmail_api_email.py tests/test_final_search_profile.py -v` | Branch `sprint-5/shrey-s5-25-password-reset` (`325ed91`) | **64 passed**; full backend `pytest -q` **965 passed, 8 skipped** | Local + PR `#117` CI |
| **Password Reset Frontend (`#117`)** | `npm test -- --run` & `npm run build` | `sprint-5/shrey-s5-25-password-reset` (`325ed91`) | **20 files / 222 tests passed**; `tsc` & `vite build` clean | Local + PR `#117` CI |
| **Reject Backend (`#144`)** | `pytest tests/test_sprint5_reject.py -v` | Branch `sprint-5/shrey-s5-03-reject-backend` (`80e84e5`) | **21 passed**; full backend `pytest -q` **959 passed, 8 skipped** | Local + PR `#144` CI |
| **Combined White-Box Suite** | `pytest -q tests/test_password_reset.py tests/test_auth.py tests/test_authorization.py tests/test_sprint5_privacy.py tests/test_sprint5_reject.py tests/test_hostel_scope_service.py tests/test_hostel_scoped_staff_access.py tests/test_complaint_lifecycle_service.py tests/test_duplicate_service.py` | Disposable worktree combining `origin/main` + `#117` + `#144` + `#146` | **193 passed, 2 skipped** (Comments `#115` & Feedback Patch 07 pending) | Local `trace` verification |

### Exact Explanation of the 8 Pre-Existing SQLite Skips
In standard SQLite test runs (`pytest -q`), the 8 skipped tests are PostgreSQL-specific migration and concurrency cases guarded by `pytest.mark.skipif` / `pytest.skip`:
1. `backend/tests/test_google_auth.py` (PostgreSQL transaction/concurrency check)
2. `backend/tests/test_migration_0007_complaint_lifecycle.py` (PostgreSQL schema/trigger migration check)
3. `backend/tests/test_migration_0011_0012_public_feed.py` (PostgreSQL public feed migration check)
4. `backend/tests/test_postgresql_concurrency.py` (5 S4-08 concurrent status/residence/atomic checks — all **5/5 ran and passed** under PostgreSQL 16 in CI run `46414663285`)

---

## 2. Targeted White-Box Branch & Path Test Cases (Shrey)

### A. S5-25 Authentication & Password Recovery (`backend/tests/test_password_reset.py`, `frontend/src/test/passwordReset.test.tsx`)
White-box paths exercised in `app/services/password_reset_service.py`, `app/api/v1/endpoints/auth.py`, `app/api/v1/endpoints/users.py`, `app/core/rate_limit.py`, and `app/dependencies/auth.py`:
- **Neutral 202 responses:** Known active email, unknown email, unverified email, inactive user, and OAuth-only account without prior password all return HTTP `202` with identical message body.
- **Separate recovery vs. login rate limiting:** `recovery_rate_limiter` (IP bucket) and `password_reset_rate_limiter` (`EmailRateLimiter`, **3 recovery requests/hour per normalized email address**) operate separately from `auth_rate_limiter` so forgot-password traffic never exhausts login rate limits.
- **Token properties:** CSPRNG opaque token, stored strictly as SHA-256 hex digest (`hash_token`), 30-minute expiry (`PASSWORD_RESET_TOKEN_TTL_MINUTES`), single-use enforcement (`used_at`), invalidation of prior active reset tokens on reissue.
- **Session revocation boundaries:**
  - Simply calling `POST /auth/forgot-password` does **not** revoke active sessions or log out active tabs.
  - Completing `POST /auth/reset-password` or `POST /auth/change-password` records a used revocation timestamp (`PasswordResetToken.used_at`), and `get_current_user` rejects JWTs whose `iat` precedes that revocation timestamp with HTTP `401`.
- **Email delivery & PII-safe logging:** Background email task handles exceptions without crashing API responses; recipient addresses (`to_email`) are omitted from logs (`password_reset_service.py`, `email_service.py`); no empty background tasks remain.
- **Profile & residence preservation:** Conflicts between `#117` and `#139` resolved in `users.py` / `schemas/user.py` / `ProfilePage.tsx`, preserving `PATCH /api/v1/users/me` name updates, password change UI, and student residence verification state.

### B. S5-07 Privacy & 9-Role Authorization Matrix (`backend/tests/test_sprint5_privacy.py`)
Nine-role matrix tested across student, history, staff, admin, profile, HMC, and pending Sprint 5 routes:
- **Roles covered:** `anonymous`, `owner`, `other_student`, `same_dept_staff` (IT), `other_dept_staff` (Library), `hostel_staff_in` (assigned Hostel Alpha), `hostel_staff_out` (assigned Hostel Beta), `hostel_staff_none` (Hostel dept, 0 assignments), `admin`.
- **Anti-leakage & search guards:**
  - `ComplaintComment` and `ComplaintFeedback` rows seeded directly in DB; verified `GET /feeds/departments/{id}`, `GET /feeds/hostel`, `GET /feeds/items/{id}`, and `POST /complaints/duplicate-suggestions` expose zero comment, feedback, description, or reporter identity keys.
  - `GET /staff/complaints?q=...` verified to return `[]` on student name/email queries and exclude out-of-scope hostels/departments.
  - `PATCH /users/me` verified self-only (`422` on `role`, `department_id`, `user_id` escalation attempts).
- **Hostel-scope fail-closed guards:**
  - Canonical `floor_id` governs access even when legacy `hostel`/`wing`/`floor` text conflicts (`hostel_staff_out` receives `404`).
  - Unmapped (`floor_id=None`) unknown or ambiguous duplicate-name hostel strings fail closed (`404`) for all hostel staff (`hostel_staff_in`, `hostel_staff_out`, `hostel_staff_none`).
  - Verified cross-hostel feed item/filter access and unverified student residence access rejected (`403`/`404`).
- **Gated Sprint 5 matrix (`55 passed` when integrated with `#115` + `#144` + Patch 07):**
  - Comments GET/POST (`/complaints/{id}/comments`, `/staff/complaints/{id}/comments`): owner/in-scope staff `200`/`201`, anonymous `401`, all other signed-in roles including admin `404`.
  - Reject transition (`PATCH /staff/complaints/{id}/status`): in-scope staff `200`, out-of-scope/unassigned staff `404`, students/admin `403`, anonymous `401`.
  - Feedback GET/POST (`/complaints/{id}/feedback`): owner `200`/`201`, other student `404`, staff/admin `403`, anonymous `401`.

### C. S5-03 Reject Lifecycle Handover (`backend/tests/test_sprint5_reject.py`)
21 targeted white-box cases covering `complaint_lifecycle_service.py`, `admin_metrics_service.py`, `schemas/staff.py`, `feeds.py`:
- Valid transitions (`submitted`, `in_progress`, `reopened` → `rejected`) requiring non-blank rejection `remark`.
- Terminal guarantee: attempting subsequent `in_progress`, `resolved`, or student `reopen` on a `rejected` complaint fails (`409` / schema rejection).
- Atomic status + history row persistence (rollback verification on history failure) and staff hostel/department authorization parity (`404` out-of-scope, `403` students/admin).
- Metrics verification (`admin_metrics_service.py`): rejected complaints increment counts without polluting average/percentile resolution-time calculations (`resolved_at` remains `None`).

---

## 3. Statement Execution Snapshot & Mutation Review Reconciliation

### A. Python `trace` Statement Execution on Core Privacy & Lifecycle Modules
Running the 9 combined white-box files (`193 passed, 2 skipped` in the disposable worktree via Python stdlib `trace.Trace(count=1, trace=0)` against AST non-docstring statements):
- `app/services/hostel_scope_service.py`: **57 / 58 statements executed (98.3%)**
- `app/services/complaint_lifecycle_service.py`: **117 / 133 statements executed (88.0%)**
*(Modules whose non-auth/non-privacy endpoints belong to unrelated flows—such as Google OAuth, residence review queues, and metrics—require the full pytest-cov run after all PRs merge onto `main`.)*

### B. Audit of Deep's Coverage & Mutation PRs (`#143`, `#145`)
During joint QA review on 2 December 2026:
- **PR `#145` (`docs/testing/mutmut-run3.log`):** Attached execution log records **1095/1095 mutants executed — 797 killed (`🎉`), 298 survived (`🙁`), 0 skipped (`🔇`), 0 errors**, which is a **72.8% kill rate** across `complaint_lifecycle_service.py`, `hostel_scope_service.py`, and `duplicate_service.py`. Changes were requested on `#145` to align `docs/testing/mutation.md` (which mistakenly wrote `68 killed / 331 survived / 296 skipped = 68%`) with the actual `mutmut-run3.log` figures and add `setup.cfg` + survivor tests.
- **PR `#143` (`docs/qa/final-test-report.md`):** Changes were requested to restore the unintended deletion of `backend/app/models/complaint_hmc_group_audience.py`, correct the stale "CI unavailable" / skipped-test table entries against `origin/main` CI run `46414663285`, and rerun unified `pytest-cov` / `@vitest/coverage-v8` metrics on the post-merge release candidate commit.
