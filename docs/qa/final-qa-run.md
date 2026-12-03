# Final UAT & Acceptance Test Report (S5-21)

**Document Status:** Pre-Redeploy Live Staging Probes + Complete Acceptance Matrix (`2026-12-03`)  
**Tester:** Dev Thakkar (`202401225`, Group 22)  
**Reviewers:** Taksh Chauhan (`@TakshChauhan`), Nishtha (`@202401233-prog`)  
**Updated On:** 3 December 2026, 15:58 IST  
**Target Live URLs:** `https://campus-complaint-management-system-gamma.vercel.app` (Vercel) & `https://ccms-staging-api.onrender.com` (Render)  
**Repository `origin/main` Audited SHA:** `1a443d6` *(includes `#138–#140`, `#170–#173`, `#144`, `#119`, `#143`, `#121`, `#118`, `#150`, `#147`)*  

> **Deployed SHA & Environment Verification Gap (Honesty Notice):**  
> - **Vercel Frontend (`https://campus-complaint-management-system-gamma.vercel.app`):** Verified live in Chromium on `2026-12-03` serving bundle `/assets/index-BhbIqSNM.js` & `/assets/index-BlYLiJ-E.css`, which **does** include the `#173` `Staff` registration tab UI.  
> - **Render Backend (`https://ccms-staging-api.onrender.com`):** `/health` returns `{"status":"healthy","version":"1.0.0","environment":"staging","database":"operational"}` with **no commit SHA field**, and `/openapi.json` returns `HTTP 404` (`ENABLE_API_DOCS=false`). Live endpoint probes on `2026-12-03` return `HTTP 404 Not Found` on `/api/v1/admin/complaints` (`#139`) and `/api/v1/auth/staff-signup/options` (`#173`). Therefore, **`origin/main` (`1a443d6`) is NOT deployed end-to-end on staging yet (`BUG-UAT-07`)**.  
> - **Consequence:** Authenticated interactive UAT flows and post-redeploy screenshots remain **`PENDING POST-REDEPLOY STAGING RUN`**. This report records live unauthenticated staging checks (`2026-12-01` & `2026-12-03`) separately from prior merged local baselines (`#121`, `#143`), narrowed strictly to the assertions actually executed by those tests.

---

## 1. Live Staging Infrastructure, Browser & Endpoint Verification (`2026-12-01` & `2026-12-03`)

Executed directly against `https://ccms-staging-api.onrender.com` and `https://campus-complaint-management-system-gamma.vercel.app`:

| Check ID | Target / Method | Observed Result | Timestamp (IST) | Status |
| :--- | :--- | :--- | :--- | :---: |
| **STG-01** | `GET /health` (cold instance) | Timeout (`>30s`) during Render free-tier spin-up | `2026-12-01 13:20:45` | **OBSERVED** *(`BUG-UAT-01`)* |
| **STG-02** | `GET /health/ready` | `HTTP 200 OK` — `{"ready":true,"database":"operational"}` | `2026-12-01 13:20:45` & `2026-12-03 10:44:00` | **PASS** |
| **STG-03** | `GET /health` (warm, browser + API) | `HTTP 200 OK` — `{"status":"healthy","project":"Campus Complaint Management System (CCMS)","version":"1.0.0","environment":"staging","database":"operational"}` | `2026-12-03 13:41 IST` | **PASS** |
| **STG-04** | Vercel SPA routes & UI (`/`, `/login`, `/register`, `/complaints/12`) | `HTTP 200 OK`; `/login` & `/register` (`Student` tab) render cleanly in Chromium (`/assets/index-BhbIqSNM.js`) with zero console errors | `2026-12-03 13:39 IST` | **PASS** |
| **STG-05** | `GET /openapi.json` (docs security check) | `HTTP 404 Not Found` (`ENABLE_API_DOCS=false` enforced on staging) | `2026-12-03 10:44:00` | **PASS** |
| **STG-06** | Unauthenticated API & SPA role guards | API `/api/v1/departments` & `/api/v1/locations/hostels` return `HTTP 401`; browser `/staff` & `/admin` redirect immediately to `/login` | `2026-12-03 13:37 IST` | **PASS** |
| **STG-07** | Vercel `/register` (`Staff` tab) -> `GET /api/v1/auth/staff-signup/options` | Browser network request receives **`HTTP 404 Not Found`** from Render staging; UI shows red **`Not Found`** banner with no form fields | `2026-12-03 13:39 IST` | **FAIL** *(`BUG-UAT-07`)* |
| **STG-08** | Route probes (`/api/v1/admin/complaints`, `/complaints/1/feedback`, `/complaints/1/comments`) & `/forgot-password` | Render returns `HTTP 404 Not Found` on all three routes; Vercel `/forgot-password` renders `"Page not found"` (confirming `#117` not shipped) | `2026-12-03 13:37 IST` | **OBSERVED** *(`BUG-UAT-07`)* |

---

## 2. Merged Automated Pre-Release Baselines (`origin/main` @ `1a443d6`)

*(Local/CI evidence on merged source — **not** live staging execution.)*

- **PR #143 (`S5-16`, `docs/qa/final-test-report.md`, `d7e3f47`):** Backend pytest `971 passed, 8 skipped` on SQLite (PostgreSQL-gated tests skipped locally without `CCMS_DISPOSABLE_TEST_POSTGRES_URL`); PostgreSQL CI passed `5/5` S4-08 concurrency tests + `20` PostgreSQL checks; Frontend Vitest `234 passed` across `21` files (`91.31%` line / `80.46%` branch).
- **PR #121 (`S5-35`, `docs/testing/gui.md` + `e2e/tests/`):** `docs/testing/gui.md` records `16/16 passed` (`12` core test cases + `4` sign-in setup steps on local Chrome + SQLite `backend/e2e.db`). The merged `e2e/tests/` suite on `main` contains **`17` test cases + `4` sign-in setup steps** (`auth.spec.ts` `3`, `raise-complaint.spec.ts` `2`, `track-and-reopen.spec.ts` `2`, `staff-status.spec.ts` `2`, `residence.spec.ts` `1`, `admin-assignment.spec.ts` `2`, and `final-features.spec.ts` `5`), plus separate session isolation specs in `e2e/session/`.

---

## 3. Acceptance Test Matrix (Complete Specification, Narrow Baselines & Live Staging Outcomes)

*(Every row keeps local `#121`/`#143` coverage strictly scoped to what those specs actually assert; **Actual Staging Result (`2026-12-03`)** records only verified live staging observations.)*

| ID | Scenario | Precondition | Steps | Expected Result | Merged Local / CI Baseline (Narrow Verified Scope) | Actual Staging Result (`2026-12-03`) | Screenshot |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **UAT-AUTH-01** | Student registration & email verification | Unused `@dau.ac.in` test email | 1. Open `/register`, fill details, submit.<br>2. Open `/verify-email?token=...`.<br>3. Sign in on `/login`. | Registration succeeds; verification marks email verified and permits login. | `#121` `auth.spec.ts` verifies registration form redirects to `/login` with `"Account created! Check your inbox"` (`mock` email in SQLite `e2e.db`); verify-email flow covered in `#143` Vitest/pytest. | **PENDING POST-REDEPLOY STAGING RUN** — Live `/register` `Student` tab renders cleanly (`03`); verification email / sign-in untested on live staging. | [`03-staging-register-student.png`](screenshots/03-staging-register-student.png) |
| **UAT-AUTH-02** | Staff & HMC sign-up with admin code (`#173`) | Admin-issued signup code configured | 1. Open `/register` -> `Staff` tab.<br>2. Inspect options load & submit valid vs invalid code. | Invalid code rejected; valid code creates department staff or HMC account. | `#173` backend/frontend CI tests + `e2e/session/tests/staff-signup.spec.ts` on `main`. | **FAIL ON CURRENT STAGING (`BUG-UAT-07`)** — Vercel loads `Staff` tab (`#173`), calls Render `GET /api/v1/auth/staff-signup/options` -> **`HTTP 404 Not Found`**, displays red `Not Found` alert with no form. | [`04-staging-register-staff-404.png`](screenshots/04-staging-register-staff-404.png) |
| **UAT-AUTH-03** | Role guards & per-tab session isolation (`CCMS-01/02`, `#138`) | Signed out browser; Student Tab 1 & Staff Tab 2 | 1. Visit `/staff` & `/admin` logged out -> redirect `/login`.<br>2. Sign in Student on Tab 1, Staff on Tab 2.<br>3. Reload Tab 1 `/complaints`. | Unauth requests blocked (`401`/redirect); per-tab sessions never overwrite each other. | `#121` `final-features.spec.ts` checks role sidebars across separate browser contexts; `e2e/session/tests/session.spec.ts` covers multi-tab session isolation; `#143` `crossTabSession.test.tsx`. | **PARTIAL PASS (Logged-Out Guards)** — Live Chromium `/staff` & `/admin` redirect to `/login`; Render `/departments` & `/locations/hostels` return `401` (`STG-06`). Logged-in cross-tab test **PENDING**. | *Pending post-login capture* |
| **UAT-PROF-01** | Profile display name edit (`PATCH /users/me`, `#139`) | Signed-in user on `/profile` | 1. Click **Edit profile**, update Full name.<br>2. Click **Save changes**.<br>3. Reload `/profile`.<br>4. Restore original name. | `"Your name was updated."` shown; sidebar & profile persist updated name; email/role read-only. | `#121` `final-features.spec.ts` updates display name, reloads to confirm sidebar persists it, and restores original name. | **PENDING POST-REDEPLOY STAGING RUN** — Needs `#139` Render redeploy + staging login credentials. | *Pending post-redeploy* |
| **UAT-SRCH-01** | Student / Staff / Admin scoped search (`#139`, `#140`) | Signed in as Student (`/complaints`), Staff (`/staff`), Admin (`/admin/complaints`) | 1. Search by keyword / email.<br>2. Verify scoping across roles.<br>3. Clear search. | Student sees own; Staff stays dept/hostel scoped; Admin searches cross-department read-only. | `#121` `track-and-reopen.spec.ts` (student search) + `final-features.spec.ts` (IT staff dept-scoped search & `/admin/complaints` cross-dept search). | **PENDING POST-REDEPLOY STAGING RUN** — Render currently returns `HTTP 404` on `/api/v1/admin/complaints` (`STG-08`). | *Pending post-redeploy* |
| **UAT-LIFE-01** | Department selection / suggestion & complaint creation | Signed-in Student on `/complaints/new` | 1. Fill title & description.<br>2. Test **Suggest department** / select `IT Services`.<br>3. Submit complaint. | Suggests dept; `201 Created` displays `Complaint reference` (`CMP-<id>`). | `#121` `raise-complaint.spec.ts` selects `IT Services`, submits, and verifies `Complaint reference` & `View my complaints`; **Suggest department** tested in `#143` backend/Vitest. | **PENDING POST-REDEPLOY STAGING RUN** — Requires staging student credentials. | *Pending post-redeploy* |
| **UAT-LIFE-02** | Duplicate warning shown & non-blocking submit | Seeded open complaint exists (`UAT-LIFE-01`) | 1. Enter similar text -> check warning.<br>2. Submit anyway.<br>3. Enter unrelated text -> confirm empty matches (`200`). | Match banner shown without PII; submit allowed; unrelated text shows no warning. | `#121` `raise-complaint.spec.ts` verifies both `"Similar complaints already reported"` + non-blocking submit AND `matches: []` HTTP `200` on unrelated text. | **PENDING POST-REDEPLOY STAGING RUN** — Requires staging student credentials. | *Pending post-redeploy* |
| **UAT-LIFE-03** | Staff status transitions & Reject backend (`#144`) | Signed-in Staff on `/staff` | 1. Select complaint, confirm blank remark keeps Save disabled.<br>2. Transition `submitted -> in_progress -> resolved` with remark.<br>3. Reject API check (`#144`) if `#161` ships. | Blank remark blocked; transitions commit with history; rejected excluded from resolution metrics. | `#121` `staff-status.spec.ts` verifies blank-remark disabled button, `in_progress` save (`"Complaint status updated successfully."`), & Hostel vs IT queue isolation (`resolved` & Reject `#144` covered in `#143` pytest; `#161` UI open). | **PENDING POST-REDEPLOY STAGING RUN** — Requires Render redeploy + staff credentials. | *Pending post-redeploy* |
| **UAT-LIFE-04** | Student reopen resolved complaint | Resolved complaint within 7d window (`reopen_count < 2`) | 1. Open `/complaints/<id>`.<br>2. Click **Reopen complaint**, add reason, confirm. | Status updates to `Reopened` and `Reopen complaint` button hides. | `#121` `track-and-reopen.spec.ts` reopens a seeded resolved complaint and checks `Reopened` badge + button hidden (7d window & max-2 cap verified in `#143` pytest). | **PENDING POST-REDEPLOY STAGING RUN** — Requires staging student credentials. | *Pending post-redeploy* |
| **UAT-HMC-01** | Residence declaration, approval & `409` conflict guard | Student unverified; Hostel Staff assigned to `OHM` on `/staff/residences` | 1. Student declares hostel/wing/floor on `/profile` -> `Verification pending`.<br>2. Verify IT staff blocked (`403` / tab hidden).<br>3. Hostel staff clicks **Approve residence**; duplicate decision returns `409`. | Student becomes `Verified`; IT staff blocked; double decision returns `409`. | `#121` `residence.spec.ts` verifies student declare -> Hostel staff approve on `/staff/residences` -> student reload shows `Verified`; IT staff sidebar absence in `final-features.spec.ts`; double-decision `409` lock in `#143` / `S3-15` (`test_sprint3_residence_concurrency.py`). | **PENDING POST-REDEPLOY STAGING RUN** — Requires Render redeploy + staging accounts. | *Pending post-redeploy* |
| **UAT-HMC-02** | HMC wing-pair group visibility & fail-closed feed (`#170`) | 23 groups / 46 mappings seeded; unverified Student & verified Students (`OHM-A F1`, `OHM-B F1`, `OHM-C F1`) | 1. Unverified student opens `/feed` -> fail-closed (`0` radios / notice).<br>2. `OHM-A F1` posts public hostel complaint.<br>3. Compare `OHM-B F1` (`A-B`) vs `OHM-C F1` (`C-D`) feeds. | Same HMC pair sees feed item without PII/description; other pairs isolated. | `#121` `final-features.spec.ts` verifies ONLY unverified student `/feed` (`toHaveCount(0)` scope radios); wing-pair auto-publish & cross-pair isolation (`A-B` vs `C-D`) verified in `#170` backend CI (`test_hmc_final_policy.py`), **not** `#121`. | **PENDING POST-REDEPLOY STAGING RUN** — Requires Render redeploy + `init_hmc_groups.py` verification on staging DB. | *Pending post-redeploy* |
| **UAT-HMC-03** | HMC member handling & escalation (`#171`, `#172`) | HMC member account for `OHM A-B Floor 1` | 1. HMC member views wing-pair queue.<br>2. Resolves OR clicks **Escalate to Hostel staff** with reason.<br>3. Hostel staff views escalation banner. | Staff sees escalation reason/timestamp; non-assigned HMC pairs blocked. | `#171` CI unit/integration tests (`test_hmc_escalation.py` & `hmcEscalation.test.tsx`); not part of `#121` Playwright. | **PENDING POST-REDEPLOY STAGING RUN** — Needs `#171`/`#173` Render deploy + HMC account. | *Pending post-redeploy* |
| **UAT-ADM-01** | Admin metrics, staff–hostel assignment & Coverage Gaps (`#120`) | Signed-in Admin on `/admin` & `/admin/staff` | 1. Check `/admin` coverage gaps panel.<br>2. On `/admin/staff`, assign hostel to staff, click **Save assignments**, reload.<br>3. Re-check `/admin` gaps. | `PUT /admin/staff/{id}/hostels` persists across reload; assigned hostel clears from Coverage Gaps. | `#121` `admin-assignment.spec.ts` verifies `PUT` save persistence across reload & confirms `Hostel coverage gaps` renders on `/admin`; coverage-gap clearing verified in `#143` (`#75`/`#103`/`#107`), **not** `#121`. | **PENDING POST-REDEPLOY STAGING RUN** — Requires staging admin credentials. | *Pending post-redeploy* |

---

## 4. Conditional Sprint 5 Features Status (Checked on `main` @ `1a443d6` & Staging)

| ID | Feature / PRs | Integration State on `main` (`1a443d6`) | Observed Staging & Baseline Behaviour | Status |
| :--- | :--- | :--- | :--- | :---: |
| **UAT-OPT-FBK** | **Feedback UI** (`#119`, merged `527049d`) + **S5-08 API** (`#163`, open) + **Rating Summary** (`#116`, open) | `#119` UI merged on `main`; `#163` (`S5-08`) & `#116` (`S5-10`) remain **open PRs** | Without `#163`, `GET /api/v1/complaints/1/feedback` returns `404` on staging (`STG-08`). `#119` UI form stays fail-closed on lookup failure; Vitest unit suite covers rating/ownership/350-emoji edge cases (`#132`). | **FRONTEND MERGED / API GATE (`#163 OPEN`)** |
| **UAT-OPT-CMT** | **Comments** (`#115`, `#123` open) | **Not merged** on `main` (`#115` & `#123` open) | `GET /api/v1/complaints/1/comments` returns `HTTP 404` on staging (`STG-08`). | **DEFERRED / PENDING MERGE (`#115, #123 OPEN`)** |
| **UAT-OPT-PWD** | **Password Reset** (`#117` open) | **Not merged** on `main` (`#117` open) | Confirmed live in Chromium: `/login` has no `"Forgot password?"` link (`02-staging-login.png`) and `/forgot-password` renders `"Page not found"` (`05-staging-forgot-password-404.png`). | **NOT SHIPPED (`#117 OPEN`)** |
| **UAT-OPT-REJ-UI** | **Reject UI** (`#161` open) | Backend rules `#144` merged; UI `#161` **open** | Backend lifecycle/metrics exclusion verified in `#144` pytest; Staff Reject UI waits on `#161`. | **BACKEND MERGED / UI PENDING (`#161 OPEN`)** |

---

## 5. Live Staging Screenshots (`docs/qa/screenshots/`)

Captured live on `2026-12-03` (`13:37–13:41 IST`) from deployed staging URLs (separate from `PR #121`'s local `docs/testing/gui/` screenshots):

- [`screenshots/01-staging-health.png`](screenshots/01-staging-health.png) — Render `/health` `HTTP 200 OK` JSON response (`version: 1.0.0`, `environment: staging`, `database: operational`; omits commit SHA).
- [`screenshots/02-staging-login.png`](screenshots/02-staging-login.png) — Vercel `/login` (`Sign in | DAU CCMS`), confirming `#117` reset link is absent.
- [`screenshots/03-staging-register-student.png`](screenshots/03-staging-register-student.png) — Vercel `/register` (`Student` tab) with `@dau.ac.in` form and `Staff` tab selector.
- [`screenshots/04-staging-register-staff-404.png`](screenshots/04-staging-register-staff-404.png) — Vercel `/register` (`Staff` tab) showing red **`Not Found`** alert because Render returns `HTTP 404` on `/api/v1/auth/staff-signup/options` (`BUG-UAT-07`).
- [`screenshots/05-staging-forgot-password-404.png`](screenshots/05-staging-forgot-password-404.png) — Vercel `/forgot-password` rendering `"Page not found"` (`#117` unmerged).

---

## 6. Sign-Off Checklist

- [x] Unauthenticated health, DB readiness, SPA rewrites, `/openapi.json` (`404`), and logged-out `/staff` + `/admin` guards verified live on staging (`2026-12-03`)
- [x] Pre-redeploy live staging screenshots captured under `docs/qa/screenshots/` (`01`–`05`), exposing live Vercel/Render deploy skew (`BUG-UAT-07`)
- [x] All `#121` Playwright & `#143` CI references narrowed strictly to exact executed assertions (`16/16` recorded / `17 + 4` suite specs) and separated from live staging results
- [x] Complete PDF exported and every rendered page inspected visually (`docs/qa/final-qa-run.pdf`)
- [ ] **Remaining Release Gate (Blocked on Deployment Owners):** Redeploy Render backend from final tagged `main`, fix `README.md` conflict (`#147`), share staging demo credentials, run interactive multi-role staging UAT, and add post-redeploy screenshots under `docs/qa/screenshots/`.
