# CCMS Unit, White-Box & Verification Evidence (Sprint 5)

**Owner:** Shrey (S5-07, S5-25, S5-33, S5-03 backend handover)  
**Verified `origin/main` Commit:** `1a443d6` (3 December 2026)  
**Verified Open PRs:** `#117` (`a59b9ec`, S5-25 Password Reset) and `#146` (`c0f5c18`, S5-07 Privacy & Role Matrix)  
**Previously Merged on `main` (`1a443d6`):** `#144` (S5-03 Reject), `#143` (S5-16 Final Test Report, with `complaint_hmc_group_audience.py` restored), `#165`/`#169` (HMC group policy & HMC role/escalation), `#173` (Staff/HMC signup codes), `#119` (Feedback frontend)

---

## 1. Test Suite Runs (Current Post-Merge vs. Historical Pre-Merge Baselines)

### A. Current Verified Runs (`origin/main` `1a443d6` & Updated Open PRs, 3 December 2026)

| Suite / Environment | Exact Command | Branch / Commit | Observed Result |
|---|---|---|---|
| **Backend (`origin/main`)** | `pytest -q` | `origin/main` (`1a443d6`), SQLite | **1053 passed, 8 skipped** (0 failed) |
| **Frontend (`origin/main`)** | `npm test -- --run && npm run build` | `origin/main` (`1a443d6`), Node/Vitest | **24 files / 269 tests passed**; `tsc && vite build` succeeded |
| **Privacy & Role Matrix (`#146`)** | `pytest tests/test_sprint5_privacy.py -v` | `sprint-5/shrey-s5-07-privacy-tests` (`c0f5c18`, merged with `1a443d6`) | **54 passed, 2 skipped** (gated only by pending `#115` comments and `#163` feedback backend) |
| **Full Backend (`#146`)** | `pytest -q` | `sprint-5/shrey-s5-07-privacy-tests` (`c0f5c18`) | **1107 passed, 10 skipped** (8 PostgreSQL + 2 gated matrix cases, 0 failed) |
| **Password Reset Backend (`#117`)** | `pytest -q` | `sprint-5/shrey-s5-25-password-reset` (`a59b9ec`, merged with `1a443d6`) | **1080 passed, 8 skipped** (0 failed) |
| **Password Reset Frontend (`#117`)** | `npm test -- --run && npm run build` | `sprint-5/shrey-s5-25-password-reset` (`a59b9ec`) | **25 files / 280 tests passed**; `tsc && vite build` succeeded |

### B. Historical Pre-Merge CI & Integration Snapshots (Pre-HMC/Signup-Codes Baseline)

> [!NOTE]
> The runs below were executed on earlier pre-merge commits (`d7e3f47`, `70da29b`, `6496ac8`, `325ed91`, `80e84e5`) before `hmc` role escalation (`0018`), staff/HMC signup codes (`0019`), and HMC group feed visibility were merged into `origin/main`. They are preserved strictly as historical comparison points.

| Suite / Environment | Historical Ref | Scope & Conditions | Historical Result | Source |
|---|---|---|---|---|
| **Backend CI (SQLite + pip-audit)** | `d7e3f47` | Pre-merge `origin/main` | **938 passed, 8 skipped**; `pip-audit`: no known vulns | GitHub Run `46414663285` |
| **PostgreSQL Migration & Concurrency** | `d7e3f47` | PostgreSQL 16 service container | **20 passed, 0 concurrency skips** (5/5 S4-08 tests ran) | GitHub Run `46414663285` |
| **Frontend CI** | `70da29b` (`#138`) | Pre-merge `origin/main`, Node 22 | **19 files / 211 tests passed**; `tsc` & Vite build succeeded | GitHub Run `46411608316` |
| **Reject Backend (`#144`, now merged)** | `80e84e5` | `sprint-5/shrey-s5-03-reject-backend` | **21 passed** (`test_sprint5_reject.py`); full backend **959 passed, 8 skipped** | Pre-merge `#144` CI |
| **Privacy Integrated Matrix (`#146` + `#144` + `#115` + `#163`)** | Disposable pre-merge worktree | `d7e3f47` + `#144` + `#115` + PR `#163` (formerly Patch 07) | **55 passed, 0 skipped** | Local pre-merge check |
| **Combined White-Box + `trace` Run** | Disposable pre-merge worktree | 9 white-box files (`d7e3f47` + `#117` + `#144` + `#146`) | **193 passed, 2 skipped** (`#115` & `#163` gated); `hostel_scope_service.py` 57/58 (98.3%), `complaint_lifecycle_service.py` 117/133 (88.0%) | Local historical `trace` run |

### Exact Explanation of the 8 Pre-Existing SQLite Skips
In standard SQLite runs (`pytest -q`), 8 tests are skipped because they target PostgreSQL-only concurrency and migration guards (`CCMS_DISPOSABLE_TEST_POSTGRES_URL` unset locally):
1. `backend/tests/test_google_auth.py` (PostgreSQL transaction/concurrency check)
2. `backend/tests/test_migration_0007_complaint_lifecycle.py` (PostgreSQL schema/trigger migration check)
3. `backend/tests/test_migration_0011_0012_public_feed.py` (PostgreSQL public feed migration check)
4. `backend/tests/test_postgresql_concurrency.py` (5 S4-08 concurrent status/residence/atomic checks — verified 5/5 under PostgreSQL 16 in CI run `46414663285`)

---

## 2. Targeted White-Box Branch & Path Cases (Shrey)

### A. S5-25 Authentication & Password Recovery (`backend/tests/test_password_reset.py`, `frontend/src/test/passwordReset.test.tsx`)
White-box paths exercised in `app/services/password_reset_service.py`, `app/api/v1/endpoints/auth.py`, `app/api/v1/endpoints/users.py`, `app/core/rate_limit.py`, and `app/dependencies/auth.py`:
- **Neutral 202 responses:** Known active email, unknown email, unverified email, inactive user, and OAuth-only account without prior password all return HTTP `202` with identical message body.
- **Separate recovery vs. login rate limiting:** `recovery_rate_limiter` (IP bucket) and `password_reset_rate_limiter` (`EmailRateLimiter`, **3 recovery requests/hour per normalized email address**) operate separately from `auth_rate_limiter` so forgot-password traffic never exhausts login rate limits.
- **Token properties:** CSPRNG opaque token, stored strictly as SHA-256 hex digest (`hash_token`), 30-minute expiry (`PASSWORD_RESET_TOKEN_TTL_MINUTES`), single-use enforcement (`used_at`), invalidation of prior active reset tokens on reissue.
- **Session revocation boundaries:**
  - Simply calling `POST /auth/forgot-password` expires prior unused reset tokens (`expires_at = now`) while keeping `used_at = None`, so it does **not** revoke active login sessions.
  - Completing `POST /auth/reset-password` or `POST /users/me/change-password` sets `PasswordResetToken.used_at`, and `get_current_user` rejects JWTs whose `iat` precedes that timestamp with HTTP `401`.
- **Email delivery & PII-safe logging:** Background email task (`RecoveryEmailQueue`) handles exceptions with retries without crashing API responses; recipient addresses (`to_email`) are omitted from logs (`password_reset_service.py`, `email_service.py`).
- **Merge preservation (`#117` against `1a443d6`):** Resolved `models/__init__.py`, `API_CONTRACT.md`, `frontend/src/api/auth.ts`, and `frontend/src/pages/ProfilePage.tsx`, preserving `PATCH /api/v1/users/me` name edits, student residence management, staff/HMC signup options (`#173`), HMC escalation/member panels, and password reset/change flows together.

### B. S5-07 Privacy, 9-Role Matrix & HMC/Signup-Code Isolation (`backend/tests/test_sprint5_privacy.py`)
Nine-role baseline plus HMC member (`role="hmc"`) verification in [`backend/tests/test_sprint5_privacy.py`](../../backend/tests/test_sprint5_privacy.py):
- **Baseline 9 roles:** `anonymous`, `owner`, `other_student` (Hostel Beta / Alpha verified across distinct HMC groups), `same_dept_staff` (IT), `other_dept_staff` (Library), `hostel_staff_in` (assigned Hostel Alpha), `hostel_staff_out` (assigned Hostel Beta), `hostel_staff_none` (Hostel dept, 0 assignments), `admin`.
- **HMC group & role isolation (`#165`, `#169`, `#173`):**
  - Hostel feed queries and item GETs require an active mapped `HMCGroup` (`HMCGroupFloor`) and isolate verified students to their own group even inside the same hostel (`404` across `hmc_group_alpha` vs `hmc_group_alpha_other`).
  - `test_hmc_role_escalation_and_signup_codes_privacy` verifies `hmc` role denial (`403`) on student/staff/admin/`hmc-groups`/`admin/signup-codes` routes, group-scoped `/hmc-member/complaints` visibility (`404` otherwise), hiding `handling_level="hmc"` items from `hostel_staff_in` (`404`) until escalation, read-only retention (`200` `GET`, `409` `PATCH /status`) for `hmc` post-escalation while `hostel_staff_in` gains access (`200`), and admin-only enforcement on `/admin/signup-codes*` (`401`/`403` for non-admins).
- **Anti-leakage & search guards:** Seeded `ComplaintComment` and `ComplaintFeedback` rows never leak into feeds or duplicate suggestions; staff search `?q=` does not match student names/emails; `PATCH /users/me` rejects privilege fields (`422`).
- **Hostel-scope fail-closed guards:** Canonical `floor_id` governs access even when legacy `hostel`/`wing`/`floor` text conflicts (`hostel_staff_out` receives `404`); unmapped (`floor_id=None`) unknown or duplicate hostel strings fail closed (`404`).
- **Sprint 5 matrices:** `test_reject_action_hostel_9_role_matrix` now runs cleanly against merged S5-03 (`#144`); `test_comments_student_and_staff_9_role_matrix` (gated on PR `#115`) and `test_feedback_get_and_post_9_role_matrix` (gated on PR `#163`) remain cleanly `skipif`-guarded on `main`.

### C. S5-03 Reject Lifecycle Handover (`backend/tests/test_sprint5_reject.py`, Merged on `main`)
21 white-box cases merged into `origin/main` covering `complaint_lifecycle_service.py`, `admin_metrics_service.py`, `schemas/staff.py`, and `feeds.py`:
- Valid transitions (`submitted`, `in_progress`, `reopened` → `rejected`) requiring non-blank `remark`.
- Terminal guarantee: subsequent transitions or student `reopen` on a `rejected` complaint fail (`409` / schema validation).
- Atomic status + history row persistence, out-of-scope `404` / non-staff `403`, and metric exclusion from resolution durations (`resolved_at` remains `None`).

---

## 3. Notes on Related QA Artifacts (`#143` & `#145`)

- **PR `#143` (`docs/qa/final-test-report.md`):** Merged onto `origin/main` after restoring `backend/app/models/complaint_hmc_group_audience.py`. Its checked-in summary reflects an earlier commit (`d7e3f47`, `971 passed, 8 skipped` backend; `234 tests` frontend) prior to the `1a443d6` HMC/signup-code additions (`1053 passed, 8 skipped` backend; `269 tests` frontend).
- **PR `#145` (`docs/testing/mutmut-run3.log`):** Execution log attached in `#145` records **1095/1095 mutants executed — 797 killed (`🎉`), 298 survived (`🙁`), 0 skipped (`🔇`), 0 errors** (**72.8% kill rate**) across `complaint_lifecycle_service.py`, `hostel_scope_service.py`, and `duplicate_service.py`.
