# Final UAT & Acceptance Test Report (S5-21)

**Document Status:** Live Pre-Redeploy Staging Probes + Acceptance Matrix (`2026-12-03`)  
**Tester:** Dev Thakkar (`202401225`, Group 22)  
**Reviewer:** Taksh Chauhan (`@TakshChauhan`), Nishtha (`@202401233-prog`)  
**Updated On:** 3 December 2026, 15:45 IST  
**Target Live URLs:** `https://campus-complaint-management-system-gamma.vercel.app` (Vercel) & `https://ccms-staging-api.onrender.com` (Render)  
**Repository `origin/main` Audited SHA:** `1a443d6` *(includes `#138–#140`, `#170–#173`, `#144`, `#119`, `#143`, `#121`, `#118`, `#150`, `#147`)*  

> **Deployed SHA & Environment Verification Gap (Honesty Notice):**  
> - **Vercel Frontend (`https://campus-complaint-management-system-gamma.vercel.app`):** Verified live in Chromium on `2026-12-03` serving bundle `/assets/index-BhbIqSNM.js` & `/assets/index-BlYLiJ-E.css`, which **does** include the `#173` `Staff` registration tab UI.  
> - **Render Backend (`https://ccms-staging-api.onrender.com`):** `/health` returns `{"status":"healthy","version":"1.0.0","environment":"staging","database":"operational"}` with **no commit SHA field**, and `/openapi.json` returns `HTTP 404` (`ENABLE_API_DOCS=false`). Live endpoint probes on `2026-12-03` return `HTTP 404 Not Found` on `/api/v1/admin/complaints` (`#139`) and `/api/v1/auth/staff-signup/options` (`#173`). Therefore, **`origin/main` (`1a443d6`) is NOT deployed end-to-end on staging yet (`BUG-UAT-07`)**.  
> - **Consequence:** Authenticated interactive UAT flows and post-redeploy screenshots remain **`PENDING POST-REDEPLOY STAGING RUN`**. This report records **both** actual live staging observations (`2026-12-01` & `2026-12-03`) **and** prior merged local baselines (`#121`, `#143`) in **separate columns**, without mislabeling local tests as live staging results.

---

## 1. Live Staging Infrastructure, Browser & Endpoint Checks (`2026-12-01` & `2026-12-03`)

Executed directly against `https://ccms-staging-api.onrender.com` and `https://campus-complaint-management-system-gamma.vercel.app`:

| Check ID | Target / Method | Observed Result | Timestamp (IST) | Staging Status |
| :--- | :--- | :--- | :--- | :---: |
| **STG-01** | `GET /health` (cold instance) | Timeout (`>30s`) during Render free-tier spin-up | `2026-12-01 13:20:45` | **OBSERVED** *(see `BUG-UAT-01`)* |
| **STG-02** | `GET /health/ready` | `HTTP 200 OK` — `{"ready":true,"database":"operational"}` | `2026-12-01 13:20:45` & `2026-12-03 10:44:00` | **PASS** |
| **STG-03** | `GET /health` (warm, browser + API) | `HTTP 200 OK` — `{"status":"healthy","project":"Campus Complaint Management System (CCMS)","version":"1.0.0","environment":"staging","database":"operational"}` | `2026-12-03 13:41 IST` | **PASS** *(`01-staging-health.png`)* |
| **STG-04** | Vercel SPA deep links & auth routes (`/`, `/login`, `/register`, `/complaints/12`) | `HTTP 200 OK`; `/login` & `/register` (`Student` tab) render cleanly in Chromium (`index-BhbIqSNM.js`) with zero console errors | `2026-12-03 13:39 IST` | **PASS** *(`02-staging-login.png`, `03-staging-register-student.png`)* |
| **STG-05** | `GET /openapi.json` (docs security check) | `HTTP 404 Not Found` (`ENABLE_API_DOCS=false` enforced on staging) | `2026-12-03 10:44:00` | **PASS** |
| **STG-06** | Unauthenticated API & SPA role guards | API `/api/v1/departments` & `/api/v1/locations/hostels` return `HTTP 401`; browser `/staff` & `/admin` redirect immediately to `/login` | `2026-12-03 13:37 IST` | **PASS** |
| **STG-07** | Vercel `/register` (`Staff` tab) -> `GET /api/v1/auth/staff-signup/options` | Browser network call receives **`HTTP 404 Not Found`** from Render staging; UI shows red **`Not Found`** error banner with no signup form | `2026-12-03 13:39 IST` | **FAIL** *(`BUG-UAT-07`, `04-staging-register-staff-404.png`)* |
| **STG-08** | Merged/open backend route probes (`/api/v1/admin/complaints`, `/complaints/1/feedback`, `/complaints/1/comments`) & `/forgot-password` | Render returns `HTTP 404 Not Found` on all three routes; Vercel `/forgot-password` renders `"Page not found"` (confirming `#117` not shipped) | `2026-12-03 13:37 IST` | **OBSERVED** *(`BUG-UAT-07`, `05-staging-forgot-password-404.png`)* |

---

## 2. Live Staging Screenshots (`docs/qa/screenshots/`)

These screenshots were captured directly from the live Vercel and Render staging URLs on `2026-12-03` (`13:37–13:41 IST`). Unlike `docs/testing/gui/` (`PR #121`, earlier local SQLite Playwright runs), these show actual deployed staging behavior — including the frontend/backend deployment mismatch defect:

- [`screenshots/01-staging-health.png`](screenshots/01-staging-health.png) — Render `/health` `HTTP 200 OK` JSON response (`version: 1.0.0`, `environment: staging`, `database: operational`; no git SHA exposed).
- [`screenshots/02-staging-login.png`](screenshots/02-staging-login.png) — Vercel `/login` (`Sign in | DAU CCMS`), confirming `#117` `"Forgot password?"` link is absent.
- [`screenshots/03-staging-register-student.png`](screenshots/03-staging-register-student.png) — Vercel `/register` (`Student` tab) with `@dau.ac.in` form and `Staff` selector tab.
- [`screenshots/04-staging-register-staff-404.png`](screenshots/04-staging-register-staff-404.png) — Vercel `/register` (`Staff` tab) showing **`Not Found`** red alert box because Render returns `HTTP 404` on `/api/v1/auth/staff-signup/options` (`BUG-UAT-07`).
- [`screenshots/05-staging-forgot-password-404.png`](screenshots/05-staging-forgot-password-404.png) — Vercel `/forgot-password` rendering `"Page not found"` (`#117` unmerged).
- **Authenticated post-redeploy screenshots (`Student`, `HMC Member`, `Staff`, `Admin`):** **Pending** Render redeploy from final `main` and provisioning of staging demo credentials.

---

## 3. Acceptance Test Matrix (Local Baseline vs Live Staging Status)

*(Only live staging results observed on `ccms-staging-api.onrender.com` / `campus-complaint-management-system-gamma.vercel.app` appear in the **Live Staging Status** column; `PR #121` / `#143` columns explicitly reference prior merged local baselines.)*

| ID | Scenario | Expected Result | Merged Local Baseline (`#121` / `#143` on `main @ 1a443d6`) | Live Staging Status (`2026-12-03`) |
| :--- | :--- | :--- | :--- | :--- |
| **UAT-AUTH-01** | Student registration & email verification | `@dau.ac.in` registration succeeds; email verification enables sign-in | Local Playwright PASS (`#121`) | **PENDING POST-REDEPLOY STAGING RUN** *(Student form renders cleanly in `03-staging-register-student.png`; requires verification email / SMTP check on staging)* |
| **UAT-AUTH-02** | Staff & HMC sign-up with admin code (`#173`) | Invalid code rejected; valid code creates staff/HMC account | CI unit/E2E PASS (`#173` on `main`) | **FAIL ON CURRENT STAGING (`BUG-UAT-07`)** — Vercel UI loads `Staff` tab, hits Render `GET /api/v1/auth/staff-signup/options -> 404`, displays `Not Found` (`04-staging-register-staff-404.png`) |
| **UAT-AUTH-03** | Role guards & per-tab session isolation (`CCMS-01/02`, `#138`) | Unauth redirects to `/login` + `401`; Tab 1 vs Tab 2 sessions stay isolated | Local Playwright PASS (`#121`) | **PARTIAL PASS (Logged-Out Guards)** — Browser `/staff` & `/admin` redirect to `/login`; API `/departments` & `/locations/hostels` return `401` (`STG-06`). Logged-in cross-tab test **PENDING** |
| **UAT-PROF-01** | Profile display name edit (`PATCH /users/me`, `#139`) | Updated name persists across reload; email/role read-only | Local Playwright PASS (`#121`) | **PENDING POST-REDEPLOY STAGING RUN** *(needs Render `#139` deploy + staging login)* |
| **UAT-SRCH-01** | Student / Staff / Admin scoped complaint search (`#139`, `#140`) | Student sees own; Staff stays dept/hostel scoped; Admin searches all read-only | Local Playwright PASS (`#121`) | **PENDING POST-REDEPLOY STAGING RUN** *(Render returns `404` on `/api/v1/admin/complaints`, `STG-08`)* |
| **UAT-LIFE-01** | Department suggestion & complaint creation | Suggests `IT Services`; `201 Created` returns `CMP-<id>` | Local Playwright PASS (`#121`) | **PENDING POST-REDEPLOY STAGING RUN** *(needs staging login)* |
| **UAT-LIFE-02** | Duplicate warning shown & non-blocking submit | Shows `"Similar complaints already reported"` without PII; submit still works | Local Playwright PASS (`#121`) | **PENDING POST-REDEPLOY STAGING RUN** *(needs staging login)* |
| **UAT-LIFE-03** | Staff status transitions & Reject backend (`#144`) | Blank remark blocked; `submitted -> in_progress -> resolved` works; Reject UI if `#161` merged | Transition PASS (`#121`); Reject backend CI PASS (`#144`) / UI `#161` open | **PENDING POST-REDEPLOY STAGING RUN** |
| **UAT-LIFE-04** | Student reopen resolved complaint | Updates to `reopened` within 7d (`<2` reopens); button hides | Local Playwright PASS (`#121`) | **PENDING POST-REDEPLOY STAGING RUN** |
| **UAT-HMC-01** | Residence declaration, approval & double-decision `409` | Student declares -> Pending; IT staff blocked (`403`); Hostel staff approves; duplicate -> `409` | Local Playwright PASS (`#121`) | **PENDING POST-REDEPLOY STAGING RUN** |
| **UAT-HMC-02** | HMC wing-pair group visibility & fail-closed feed (`#170`) | Unverified sees `403` notice; same wing-pair (`A-B`) auto-publishes; other pairs isolated | Local Playwright (`#121`) & CI (`#170`) PASS | **PENDING POST-REDEPLOY STAGING RUN** |
| **UAT-HMC-03** | HMC member handling & escalation (`#171`, `#172`) | HMC resolves own pair or escalates with reason to Hostel staff | CI PASS (`#171`) | **PENDING POST-REDEPLOY STAGING RUN** *(needs `#171`/`#173` Render deploy + HMC account)* |
| **UAT-ADM-01** | Admin metrics, staff–hostel assignment & Coverage Gaps (`#120`) | `PUT /admin/staff/{id}/hostels` persists; Coverage Gaps clears | Local Playwright PASS (`#121`) | **PENDING POST-REDEPLOY STAGING RUN** *(needs Render deploy + admin account)* |

---

## 4. Conditional Sprint 5 Features Status (Verified on `origin/main` @ `1a443d6` & Staging)

| ID | Feature / PRs | Integration State on `main` (`1a443d6`) | Live Staging Observation (`2026-12-03`) | Status |
| :--- | :--- | :--- | :--- | :---: |
| **UAT-OPT-FBK** | **Feedback UI** (`#119` merged `527049d`) + **S5-08 API** (`#163` open) + **Summary** (`#116` open) | `#119` UI merged; `#163` & `#116` still **open PRs** | `GET /api/v1/complaints/1/feedback` returns `HTTP 404` on staging (`STG-08`); `#119` UI stays gated on `#163`. | **FRONTEND MERGED / BACKEND GATE (`#163 OPEN`)** |
| **UAT-OPT-CMT** | **Comments** (`#115`, `#123` open) | **Not merged** on `main` | `GET /api/v1/complaints/1/comments` returns `HTTP 404` on staging (`STG-08`). | **DEFERRED / PENDING MERGE (`#115, #123 OPEN`)** |
| **UAT-OPT-PWD** | **Password Reset** (`#117` open) | **Not merged** on `main` | Confirmed live in Chromium: `/login` has no reset link (`02-staging-login.png`) and `/forgot-password` renders `"Page not found"` (`05-staging-forgot-password-404.png`). | **NOT SHIPPED (`#117 OPEN`)** |
| **UAT-OPT-REJ-UI** | **Reject UI** (`#161` open) | Backend `#144` merged; UI `#161` **open** | Backend rules merged (`#144`); UI controls absent unless `#161` merges. | **BACKEND MERGED / UI PENDING (`#161 OPEN`)** |

---

## 5. Pre-Release Baseline & Sign-Off Checklist

- **Merged Automated Baseline (`main @ 1a443d6`):** `#143` (`docs/qa/final-test-report.md` — Backend `971 passed, 8 skipped` on SQLite, PostgreSQL CI `5/5` S4-08 + `20` PG checks, Frontend Vitest `234 passed` across `21` files); `#121` (`docs/testing/gui.md` — `23/23` local Playwright checks on SQLite `e2e.db`). *(Local baseline only — **not** counted as live staging UAT.)*

- [x] Unauthenticated health, DB readiness, SPA routes, `/openapi.json` `404`, and `/staff` + `/admin` logged-out guards verified live on staging (`2026-12-03`)
- [x] Real live staging screenshots captured under `docs/qa/screenshots/` (`01`–`05`), explicitly proving Render/Vercel deploy skew (`BUG-UAT-07`) and non-shipped `#117` state
- [x] Acceptance matrix strictly separates local `#121`/`#143` baselines from live staging outcomes (`PENDING POST-REDEPLOY STAGING RUN` / `FAIL` / `PASS`)
- [ ] **Remaining Release Gate (Blocked on Deployment Owners):** Redeploy Render backend from final tagged `main`, fix `README.md` conflict (`#147`), provision staging demo accounts, run full interactive staging UAT, and append post-redeploy screenshots under `docs/qa/screenshots/`.
