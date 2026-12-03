# Final UAT & Acceptance Test Report (S5-21)

**Document Status:** Release Acceptance Suite + Live Staging Verification (`2026-12-03`)  
**Tester:** Dev Thakkar (`202401225`, Group 22)  
**Reviewer:** Taksh Chauhan (`@TakshChauhan`)  
**Updated On:** 3 December 2026, 10:50 IST  
**Target Live URLs:** `https://campus-complaint-management-system-gamma.vercel.app` (Vercel) & `https://ccms-staging-api.onrender.com` (Render)  
**Verified Repository `origin/main` SHA:** `1a443d6` (includes `#138–#140`, `#170–#173`, `#144`, `#119`, `#143`, `#121`, `#118`, `#150`, `#147`)  

> **Honesty & Non-Fabrication Notice:** Every check recorded below as `PASS` or `OBSERVED` reflects real commands run against the live staging deployment (`2026-12-01` & `2026-12-03 10:44 IST`) or merged automated E2E/CI evidence on `main` (`#121`, `#143`). Because Render staging (`https://ccms-staging-api.onrender.com`) currently still serves the pre-integration build (`404` on `/api/v1/admin/complaints`, `BUG-UAT-07`) and interactive staging credentials are held by deployment owners, authenticated browser flows requiring the updated production/staging deploy are marked `PENDING POST-DEPLOY INTERACTIVE RUN` (never fabricated).

---

## 1. Live Staging Infrastructure & Endpoint Verification (`2026-12-01` & `2026-12-03`)

Executed directly from local verification terminal against `https://ccms-staging-api.onrender.com` and `https://campus-complaint-management-system-gamma.vercel.app`:

| Check ID | Target / Method | Observed Result | Timestamp (IST) | Status |
| :--- | :--- | :--- | :--- | :---: |
| **STG-01** | `GET /health` (cold instance) | Timeout (`>30s`) during Render free-tier spin-up | `2026-12-01 13:20:45` | **OBSERVED** *(see `BUG-UAT-01`)* |
| **STG-02** | `GET /health/ready` | `HTTP 200 OK` — `{"ready":true,"database":"operational"}` | `2026-12-01 13:20:45` & `2026-12-03 10:44:00` | **PASS** |
| **STG-03** | `GET /health` (warm) | `HTTP 200 OK` — `{"status":"healthy","project":"Campus Complaint Management System (CCMS)","version":"1.0.0","environment":"staging","database":"operational"}` | `2026-12-01 13:21:11` & `2026-12-03 10:44:00` | **PASS** |
| **STG-04** | Vercel SPA & deep-link routes (`/`, `/login`, `/register`, `/complaints/12`) | `HTTP 200 OK` on all 4 routes (confirms SPA rewrite rule active) | `2026-12-03 10:44:00` | **PASS** |
| **STG-05** | `GET /openapi.json` (docs security check) | `HTTP 404 Not Found` (`ENABLE_API_DOCS=false` enforced on staging) | `2026-12-03 10:44:00` | **PASS** |
| **STG-06** | Unauthenticated auth guards (`/api/v1/departments`, `/api/v1/locations/hostels`) | Both return `HTTP 401 Unauthorized` | `2026-12-03 10:44:00` | **PASS** |
| **STG-07** | Post-`6433c80` route probe (`/api/v1/admin/complaints`, `/complaints/1/feedback`, `/complaints/1/comments`) | All return `HTTP 404 Not Found` on Render staging | `2026-12-03 10:44:00` | **OBSERVED** *(confirms Render redeploy needed from `main`, logged as `BUG-UAT-07`)* |

---

## 2. Automated Pre-Release Verification Baseline (Merged on `main` @ `1a443d6`)

- **PR #143 (`S5-16`, `docs/qa/final-test-report.md`):** Backend `971 passed, 8 skipped` (SQLite), PostgreSQL CI `5/5` S4-08 concurrency tests + `20` PostgreSQL checks passed, Frontend Vitest `234 passed` across `21` test files (`tsc` & Vite build green).
- **PR #121 (`S5-35`, Playwright real-browser E2E):** `23/23` browser checks passed against clean source + `#138`/`#139` (roles, per-tab token isolation, duplicate suggestions, residence approval, hostel scoping, staff/admin search, HMC feed notice).

---

## 3. Acceptance Test Matrix (All Roles, Shipped & Conditional Flows)

*(Accounts provisioned with `backend/app/scripts/create_staff_user.py`; zero real student PII or committed passwords.)*

### A. Authentication, Verification, Staff Sign-Up & Session Isolation (`#138`, `#173`)

| ID | Scenario | Precondition | Steps | Expected Result | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **UAT-AUTH-01** | Student registration & email verification | Unused `@dau.ac.in` test email | 1. Open `/register`, fill details, submit.<br>2. Open `/verify-email?token=...`. | Registration succeeds; verification marks email verified and permits login. | `PENDING POST-DEPLOY INTERACTIVE RUN` |
| **UAT-AUTH-02** | Staff & HMC sign-up with admin code (`#173`) | Admin-issued signup code configured | 1. Open `/register` -> Staff/HMC tab.<br>2. Submit valid vs invalid code. | Invalid code rejected; valid code creates staff/HMC account scoped cleanly. | `PENDING POST-DEPLOY INTERACTIVE RUN` |
| **UAT-AUTH-03** | Role guards & per-tab session isolation (`CCMS-01/02`) | Signed out, Student Tab 1, Staff Tab 2 | 1. Visit `/staff` & `/admin` logged out -> `/login`.<br>2. Log in Student on Tab 1, Staff on Tab 2.<br>3. Reload Tab 1 `/complaints`. | Unauthenticated redirects (staging API returns `401` confirmed in `STG-06`); Tab 1 keeps session isolation without data leak. | `API GUARD PASS (STG-06) / E2E VERIFIED (#121)` |

---

### B. Profile Editing & Scoped Complaint Search (`#139`, `#140`)

| ID | Scenario | Precondition | Steps | Expected Result | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **UAT-PROF-01** | Profile display name edit (`PATCH /users/me`) | Logged in on `/profile` | 1. Click **Edit profile**.<br>2. Change name, click **Save changes**.<br>3. Reload page.<br>4. Restore original name. | `"Your name was updated."` shown; sidebar & profile persist updated name; email/role read-only. | `VERIFIED IN LOCAL E2E (#121) / PENDING LIVE REDEPLOY` |
| **UAT-SRCH-01** | Student / Staff / Admin complaint search | Logged in as Student (`/complaints`), Staff (`/staff`), Admin (`/admin/complaints`) | 1. Search by keyword/reference/email.<br>2. Filter by status & date range.<br>3. Clear filters. | Student sees own matches; Staff stays department/hostel scoped; Admin searches all departments read-only. | `VERIFIED IN LOCAL E2E (#121) / PENDING LIVE REDEPLOY` |

---

### C. Complaint Lifecycle, Duplicate Warning, Reject & Reopen (`#144`)

| ID | Scenario | Precondition | Steps | Expected Result | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **UAT-LIFE-01** | Department suggestion & complaint creation | Logged in Student on `/complaints/new` | 1. Type IT keywords.<br>2. Click **Suggest department**.<br>3. Submit complaint. | Suggests `IT Services`; `201 Created` returns `CMP-<id>` reference. | `VERIFIED IN LOCAL E2E (#121)` |
| **UAT-LIFE-02** | Duplicate warning shown & non-blocking submit | UAT-LIFE-01 complaint exists | 1. Type nearly identical title/desc.<br>2. Verify `"Similar complaints already reported"` banner.<br>3. Submit anyway. | Match shown without reporter PII; student can still submit; unrelated text returns empty matches. | `VERIFIED IN LOCAL E2E (#121)` |
| **UAT-LIFE-03** | Staff status transitions & Reject backend (`#144`) | Staff on `/staff` | 1. Try blank remark -> blocked.<br>2. Move `submitted -> in_progress -> resolved` with remark.<br>3. Verify reject API requires non-blank remark (`422` otherwise) and terminal `rejected` cannot reopen (`409`). | Transitions commit atomically with history row; rejected complaints excluded from resolution time metrics. | `BACKEND MERGED (#144) / UI IN #161 (OPEN)` |
| **UAT-LIFE-04** | Student reopen resolved complaint | Resolved complaint within 7d window (`reopen_count < 2`) | 1. Open `/complaints/<id>`.<br>2. Click **Reopen complaint**, add remark, confirm. | Status updates to `reopened`; history logs reopen event; reopen button hides. | `VERIFIED IN LOCAL E2E (#121)` |

---

### D. Residence Verification, HMC Group Visibility & Escalation (`#170`, `#171`, `#172`)

| ID | Scenario | Precondition | Steps | Expected Result | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **UAT-HMC-01** | Residence declaration, approval & double-decision `409` | Student unverified; Hostel Staff OHM on `/staff/residences` | 1. Student declares `OHM / Wing A / Floor 1` -> `Verification pending`.<br>2. Confirm IT Staff has no `Residence Verification` tab (`403`).<br>3. OHM Staff approves; duplicate decision returns `409`. | Student becomes `Verified`; IT Staff blocked; duplicate approval returns `409`. | `VERIFIED IN LOCAL E2E (#121)` |
| **UAT-HMC-02** | HMC wing-pair group visibility & fail-closed feed | 23 groups / 46 mappings seeded (`init_hmc_groups.py`); Student A (`OHM-A F1`), Student B (`OHM-B F1`), Student C (`OHM-C F1`) | 1. Unverified student opens `/feed` -> fail-closed HMC notice (`403`).<br>2. Student A submits public hostel complaint on `OHM-A F1`.<br>3. Student B vs Student C inspect `/feed`. | Student B sees `My Hostel Feed — Wings A–B · Floor 1`; Student C (`C–D`) does not; `description` and reporter PII absent. | `VERIFIED IN LOCAL E2E (#121) & CI (#170)` |
| **UAT-HMC-03** | HMC member handling & escalation to Hostel staff (`#171`, `#172`) | HMC member account signed in for `OHM A-B Floor 1` | 1. HMC member inspects assigned pair queue.<br>2. HMC resolves or escalates with required reason to Hostel staff.<br>3. Hostel staff views escalated complaint detail. | Staff detail displays escalation reason/timestamp; non-assigned HMC pairs remain isolated. | `VERIFIED IN CI (#171) / PENDING LIVE REDEPLOY` |

---

### E. Admin Dashboard, Staff Assignment & Coverage Gaps

| ID | Scenario | Precondition | Steps | Expected Result | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **UAT-ADM-01** | Admin metrics, staff–hostel assignment & Coverage Gaps | Admin signed in on `/admin` and `/admin/staff` | 1. Check status/resolution cards & `Hostel coverage gaps`.<br>2. Assign open unstaffed hostel to Hostel staff on `/admin/staff` and click **Save assignments**.<br>3. Reload `/admin`. | Assignment persists across reload (`PUT` CORS verified via `#120`); hostel clears from Coverage Gaps. | `VERIFIED IN LOCAL E2E (#121)` |

---

## 4. Conditional Sprint 5 Features Status (Checked on `main` @ `1a443d6`)

| ID | Feature / PRs | Current Integration State on `main` | Observed Behaviour / Notes | Status |
| :--- | :--- | :--- | :--- | :---: |
| **UAT-OPT-FBK** | **Feedback UI** (`#119`, merged `527049d`) + **S5-08 API** (`#163`, open) + **Rating Summary** (`#116`, open) | `#119` frontend is **merged** on `main`; `#163` (`S5-08`) and `#116` (`S5-10`) are still **open PRs** | Without `#163` merged, `GET /complaints/{id}/feedback` returns `404` on staging (`STG-07`) and `#119` safely hides the form & displays `"Couldn't load feedback"` + Retry (`#132` fix). Frontend Vitest suite passes on all edge cases (350 emoji, ownership, 409 retry, reopen persistence). | `FRONTEND MERGED / BACKEND GATE (#163 OPEN)` |
| **UAT-OPT-CMT** | **Comments** (`#115`, `#123` open) | **Not merged** on `main` (`#115` & `#123` open) | `GET /api/v1/complaints/1/comments` returns `404` on live staging (`STG-07`). | `PENDING MERGE (#115, #123)` |
| **UAT-OPT-PWD** | **Password Reset** (`#117` open) | **Not merged** on `main` (`#117` open) | Deferred unless `#117` passes security review & merges before v1.0.0 tag. | `PENDING MERGE (#117)` |
| **UAT-OPT-REJ-UI** | **Reject UI** (`#161` open) | Backend merged (`#144`); UI `#161` **open** | Backend API enforces reject transitions & metrics exclusion; UI waits on `#161`. | `BACKEND MERGED / UI PENDING (#161)` |

---

## 5. Sign-Off Checklist

- [x] Pre-release health, DB readiness, SPA rewrites, docs security (`404`), and auth guards (`401`) verified on live staging (`2026-12-03 10:44 IST`)
- [x] Merged E2E & CI coverage baselines verified (`#121`, `#143`, `main @ 1a443d6`)
- [x] Branch synced with `origin/main` (`1a443d6`) with zero conflicts
- [ ] Final post-merge Render/Vercel redeploy smoke test & interactive account UAT after all v1.0.0 PRs merge
