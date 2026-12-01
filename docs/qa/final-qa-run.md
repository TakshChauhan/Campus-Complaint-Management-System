# Final UAT & Acceptance Test Report (S5-21)

**Document Status:** DRAFT — Core Acceptance Test Matrix Prepared + Live Staging Health Pre-Check Recorded  
**Tester:** Dev Thakkar (`202401225`, Group 22)  
**Reviewer:** Taksh Chauhan (`@TakshChauhan`)  
**Prepared On:** 1 December 2026 (IST)  
**Target Environment:** Staging Release Candidate (`https://campus-complaint-management-system-gamma.vercel.app` & `https://ccms-staging-api.onrender.com`)  
**Current Live Staging Commit SHA (pre-check):** `6433c80` (checked `2026-12-01T13:20+05:30` IST)  
**Current `origin/main` Head:** `d7e3f47` (patches 01–02 integrated; patches 03–06 and pending feature PRs integrating toward tonight's staging release candidate)  
**Final Tested Release Candidate SHA:** `<TBD — populate after staging freeze deploy (1 Dec, 20:00 IST)>`  

> **Honesty & Non-Fabrication Notice:** All full-flow UAT rows below marked `PENDING RELEASE RUN` are pre-authored core acceptance test cases derived from `docs/API_CONTRACT.md`, `docs/HMC_GROUP_POLICY.md`, and `CCMS_Final_Clean`. Only results marked `PASS` or `OBSERVED` were executed against a live environment (`6433c80`). After the final staging release candidate deploys, every shipped case will be executed on the live URL with exact timestamps, screenshots in `docs/qa/screenshots/`, and the tested release SHA recorded before final sign-off. Conditional features (`Comments`, `Feedback`, `Password Recovery`, `Reject`) will be executed **only if merged**; any deferred feature will be marked `DEFERRED — NOT SHIPPED`.

---

## 1. Pre-Freeze Live Staging Health Check (`2026-12-01`, SHA `6433c80`)

Executed directly against the deployed staging endpoints before release-candidate freeze:

| Check | Endpoint | Observed Result | Timestamp (IST) | Notes |
| :--- | :--- | :--- | :--- | :--- |
| **STG-01** | `GET https://ccms-staging-api.onrender.com/health` (cold) | **Timeout (>30s)** | `2026-12-01 13:20:45` | Render free-tier instance spin-up exceeded 30s client timeout (logged in `final-bug-log.md` as `BUG-UAT-01`) |
| **STG-02** | `GET https://ccms-staging-api.onrender.com/health/ready` (warm) | **HTTP 200 OK** `{"ready":true,"database":"operational"}` | `2026-12-01 13:20:45` | Database connected cleanly once Render woke |
| **STG-03** | `GET https://ccms-staging-api.onrender.com/health` (warm) | **HTTP 200 OK** `{"status":"healthy","project":"Campus Complaint Management System (CCMS)","version":"1.0.0","environment":"staging","database":"operational"}` | `2026-12-01 13:21:11` | Confirms staging environment operational |
| **STG-04** | `GET https://campus-complaint-management-system-gamma.vercel.app` | **HTTP 200 OK** (1039 bytes SPA shell) | `2026-12-01 13:20:45` | Frontend hosted and serving over HTTPS |

---

## 2. Core Acceptance Test Cases (All Roles & Shipped Flows)

Test accounts used during staging UAT (provisioned via `backend/app/scripts/create_staff_user.py` or dedicated staging E2E accounts — **never** real student PII or committed passwords):
- Student A (`student.a@dau.ac.in`), Student B (`student.b@dau.ac.in`), Student C (`student.c@dau.ac.in`)
- IT Services Staff (`staff.it@dau.ac.in`)
- Hostel Staff 1 — assigned to OHM (`staff.hostel.ohm@dau.ac.in`)
- Hostel Staff 2 — unassigned (`staff.hostel.unassigned@dau.ac.in`)
- Administrator (`admin.uat@dau.ac.in`)

---

### A. Authentication, Verification & Per-Tab Session Isolation (`CCMS-01/02`)

| ID | Scenario | Precondition | Numbered Steps | Expected Result | Actual Result | Status | Screenshot |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **UAT-AUTH-01** | Student registration & email verification | Staging email configured; unused `@dau.ac.in` test email | 1. Open `/register`.<br>2. Fill Name, Email (`test.uat@dau.ac.in`), Password.<br>3. Submit.<br>4. Open verification link `/verify-email?token=...`. | Registration returns success; verification link activates `email_verified=true` and allows login. | `<Pending staging RC run>` | `PENDING RELEASE RUN` | `—` |
| **UAT-AUTH-02** | Unauthenticated & role-guard redirect | Signed out in browser | 1. Navigate to `/dashboard`, `/staff`, `/admin`.<br>2. Log in as Student A and try `/staff` and `/admin`. | Signed-out visits redirect to `/login`; Student visiting `/staff` or `/admin` is blocked (`403` / home redirect). | `<Pending staging RC run>` | `PENDING RELEASE RUN` | `—` |
| **UAT-AUTH-03** | Per-tab session isolation (`CCMS-01/02`) | Student A logged in on Tab 1 | 1. Open Tab 2 on `/login`.<br>2. Sign in as Staff or Student B.<br>3. Switch back to Tab 1 and reload `/complaints`. | Tab 1 handles session change deterministically without leaking Student B / Staff data across stale React state. | `<Pending staging RC run>` | `PENDING RELEASE RUN` | `—` |

---

### B. Student Profile Editing & Complaint Search (`final/02`, `final/03`)

| ID | Scenario | Precondition | Numbered Steps | Expected Result | Actual Result | Status | Screenshot |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **UAT-PROF-01** | Profile display name edit & persistence | Logged in as Student A on `/profile` | 1. Click **Edit profile**.<br>2. Update Full name to `"UAT Student Edited"`.<br>3. Click **Save changes**.<br>4. Reload `/profile`.<br>5. Restore original test name. | Alert `"Your name was updated."` shown; sidebar account block and `/profile` keep updated name after reload; email/role remain read-only. | `<Pending staging RC run>` | `PENDING RELEASE RUN` | `—` |
| **UAT-SRCH-01** | Student complaint search (`My Complaints`) | Student A owns >= 2 complaints with distinct titles | 1. Open `/complaints`.<br>2. Type keyword matching Complaint 1 in search box.<br>3. Clear search. | Filtered list shows only matching complaint(s); clearing restores full paginated list with accurate `X-Total-Count`. | `<Pending staging RC run>` | `PENDING RELEASE RUN` | `—` |

---

### C. Complaint Lifecycle, Department Suggestion & Duplicate Warning

| ID | Scenario | Precondition | Numbered Steps | Expected Result | Actual Result | Status | Screenshot |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **UAT-LIFE-01** | Department suggestion & complaint creation | Logged in as Student A on `/complaints/new` | 1. Enter title/description with IT keywords (e.g., `"Wi-Fi down in Lab 2"`).<br>2. Click **Suggest department**.<br>3. Submit complaint. | Suggests `IT Services`; submitting returns HTTP `201`, displays complaint reference `CMP-<id>`, and opens detail view. | `<Pending staging RC run>` | `PENDING RELEASE RUN` | `—` |
| **UAT-LIFE-02** | Duplicate warning shown, submission still permitted | Complaint from UAT-LIFE-01 exists in DB | 1. On `/complaints/new`, type nearly identical title/description.<br>2. Wait for duplicate suggestions alert.<br>3. Click **Submit complaint** anyway. | `"Similar complaints already reported"` banner lists existing match (no private reporter PII); student can still submit successfully. | `<Pending staging RC run>` | `PENDING RELEASE RUN` | `—` |
| **UAT-LIFE-03** | Unrelated text suppresses duplicate warning | Logged in as Student A on `/complaints/new` | 1. Enter unrelated title/description.<br>2. Wait for `POST /complaints/duplicate-suggestions`. | API returns `200` with `matches: []`; warning banner does NOT render. | `<Pending staging RC run>` | `PENDING RELEASE RUN` | `—` |
| **UAT-LIFE-04** | Staff status transition & remark enforcement | IT Staff logged in on `/staff`; Complaint from UAT-LIFE-01 in queue | 1. Open `/staff`, select complaint.<br>2. Attempt status change without remark.<br>3. Select `in_progress`, type remark, save.<br>4. Change status to `resolved` with remark, save. | Save disabled/rejected without remark (`422`); updates persist in status history timeline visible to staff and student owner. | `<Pending staging RC run>` | `PENDING RELEASE RUN` | `—` |
| **UAT-LIFE-05** | Student reopen resolved complaint | Student A views resolved complaint within 7-day window (`reopen_count < 2`) | 1. Open `/complaints/<id>`.<br>2. Click **Reopen complaint**, add optional remark, confirm. | Status updates to `reopened`; history logs reopen event; reopen box hides until next resolution (max 2 reopens enforced). | `<Pending staging RC run>` | `PENDING RELEASE RUN` | `—` |

---

### D. Student Residence Declaration, Verification Queue & Concurrency

| ID | Scenario | Precondition | Numbered Steps | Expected Result | Actual Result | Status | Screenshot |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **UAT-RES-01** | Residence declaration & Hostel staff queue scope | Student A has no residence; Staff IT & Hostel Staff OHM active | 1. Student A opens `/profile` → **Declare residence** → selects `OHM / Wing A / Floor 1` → **Save residence**.<br>2. Check IT Staff sidebar.<br>3. Log in as Hostel Staff OHM, open `/staff/residences`. | Student sees `Verification pending`. IT Staff does NOT see `Residence Verification` tab (`403` on route). Hostel Staff OHM sees Student A's pending card. | `<Pending staging RC run>` | `PENDING RELEASE RUN` | `—` |
| **UAT-RES-02** | Residence approval & double-decision 409 guard | Pending declaration from UAT-RES-01 | 1. Hostel Staff OHM clicks **Approve residence** on Student A's card.<br>2. Attempt a second decision on same request (via API/second tab).<br>3. Student A reloads `/profile`. | First approval succeeds (`verified`); duplicate/concurrent decision returns `409 Conflict` without overwriting timestamps; Student A sees `Verified`. | `<Pending staging RC run>` | `PENDING RELEASE RUN` | `—` |
| **UAT-RES-03** | Out-of-scope Hostel staff blocked | Hostel Staff 2 has NO hostel assignments | 1. Log in as Hostel Staff 2 (`staff.hostel.unassigned@dau.ac.in`).<br>2. Open `/staff` and `/staff/residences`. | Clear empty-scope state shown; OHM complaints and Student A residence card are hidden (`404` on direct ID guess). | `<Pending staging RC run>` | `PENDING RELEASE RUN` | `—` |

---

### E. HMC Group Visibility & Privacy Boundaries (`final/04`, `final/05`)

*(Assumes `init_hmc_groups.py --apply` created all 23 groups / 46 mappings on staging PostgreSQL: OHM A–B/C–D/E–F/G–H, NHM L–R/M–P, HFW J–K.)*

| ID | Scenario | Precondition | Numbered Steps | Expected Result | Actual Result | Status | Screenshot |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **UAT-HMC-01** | Fail-closed Campus Feed for unverified / pending residence | Student B has NO verified residence | 1. Student B opens `/feed`.<br>2. Select Hostel feed / check notice.<br>3. Call `GET /api/v1/feeds/hostel/group` or `/feeds/hostel`. | Feed fails closed (`403 residence_not_verified` / HMC notice shown); no hostel complaints exposed; old Sprint 4 `scope` radios are absent. | `<Pending staging RC run>` | `PENDING RELEASE RUN` | `—` |
| **UAT-HMC-02** | Same-HMC-group visibility & auto-publish | Student A verified on `OHM Wing A Floor 1`; Student B verified on `OHM Wing B Floor 1` (same group `A–B Floor 1`); Student C verified on `OHM Wing C Floor 1` (different pair `C–D`) | 1. Student A raises public complaint on `OHM Wing A Floor 1`.<br>2. Student A opens `/feed`.<br>3. Student B opens `/feed`.<br>4. Student C opens `/feed`. | Complaint auto-publishes immediately; Student A and Student B see label `My Hostel Feed — Wings A–B · Floor 1` and the item; Student C (`C–D`) does NOT see it. | `<Pending staging RC run>` | `PENDING RELEASE RUN` | `—` |
| **UAT-HMC-03** | Cross-group hostel complaint requires moderation | Student A (`OHM Wing A Floor 1`) raises public complaint located on `OHM Wing C Floor 2` | 1. Submit complaint.<br>2. Check `/feed` as Student C (`C–D`) before moderation.<br>3. Hostel Staff OHM / Admin approves publication.<br>4. Check affected group feed. | Before approval, complaint waits in review queue (`pending_review`) and stays hidden from students. After approval, it appears only to the affected Floor 2 `C–D` group. | `<Pending staging RC run>` | `PENDING RELEASE RUN` | `—` |
| **UAT-HMC-04** | Feed payload PII/privacy & IT-in-hostel scoping | Published public complaints exist (including an IT complaint located on `OHM Wing A Floor 1`) | 1. Inspect network JSON for `GET /api/v1/feeds/hostel` and `GET /api/v1/feeds/department`.<br>2. Verify IT complaint with `floor_id` location. | Feed JSON omits `description`, `created_by_id`, student email, and name. Hostel-located IT complaint stays HMC-scoped and never leaks into general IT department feed. | `<Pending staging RC run>` | `PENDING RELEASE RUN` | `—` |

---

### F. Admin Dashboard, Staff Search, Assignments & Coverage Gaps

| ID | Scenario | Precondition | Numbered Steps | Expected Result | Actual Result | Status | Screenshot |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **UAT-ADM-01** | Admin overview metrics & service status | Logged in as Admin on `/admin` | 1. Inspect Status Overview counts, Resolution Performance card, Department breakdown, Service status. | Counts match DB; Service status displays `Healthy` and `Ready`; average resolution time renders without errors. | `<Pending staging RC run>` | `PENDING RELEASE RUN` | `—` |
| **UAT-ADM-02** | Admin complaint search & staff search scoping | Admin on `/admin/complaints`; IT Staff on `/staff` | 1. Admin searches by student email `student.a@dau.ac.in`.<br>2. Staff searches by keyword and filters by status. | Admin sees cross-department matching complaints (read-only); Staff search returns only complaints in their department (and assigned hostels for Hostel staff). | `<Pending staging RC run>` | `PENDING RELEASE RUN` | `—` |
| **UAT-ADM-03** | Staff–Hostel assignment & Coverage Gaps card | Admin on `/admin/staff` and `/admin`; Hostel `NHM` has an open complaint and 0 assigned staff | 1. Check **Hostel coverage gaps** panel on `/admin`.<br>2. Open `/admin/staff`, assign `NHM` to Hostel staff member, click **Save assignments**.<br>3. Reload `/admin`. | Before assignment, `NHM` appears in Coverage Gaps with accurate open count. After saving (`PUT /api/v1/admin/staff/{id}/hostels`), `NHM` persists after reload and leaves Coverage Gaps. | `<Pending staging RC run>` | `PENDING RELEASE RUN` | `—` |

---

## 3. Conditional Sprint 5 Feature Gate Cases *(Run ONLY if Shipped on Release Candidate)*

| ID | Feature / PRs | Scenario & Steps | Expected Result | Status | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **UAT-OPT-CMT** | **Comments** (`#115` + `#123`) | 1. Student owner opens complaint, posts comment with surrounding spaces.<br>2. Assigned Staff opens same complaint, sees `Student` label, posts reply.<br>3. Student reloads; non-owner / out-of-scope staff calls comments API.<br>4. Verify 1000-char limit (incl. Unicode/emoji). | Trimmed comment stored and rendered oldest-first; reload persists; no author email/user_id leaked; unauthorized caller gets `404`. | `FEATURE GATE — PENDING MERGE` | Mark `DEFERRED` if `#115`/`#123` miss feature freeze. |
| **UAT-OPT-FBK** | **Feedback & Rating Summary** (`Patch 07` + `#119` + `#116`) | 1. Owner opens unresolved complaint -> form absent.<br>2. Owner opens resolved complaint -> 5 accessible radios + 500 Unicode-char counter -> submit `4/5` with comment.<br>3. Verify `"You rated this 4/5"` persists across reload and reopen/re-resolve; second `POST` returns `409` and refetches cleanly.<br>4. Non-owner views complaint -> hidden / `404`.<br>5. Admin views **Student ratings** card on `/admin`. | Exact rating persisted once per complaint life; 350 emoji count as `350/500`; non-owner never sees form; Admin summary updates count/average/distribution/department breakdown. | `FEATURE GATE — PENDING MERGE` | Blocked until Yash/Rushil approve Feedback API (`Patch 07`). |
| **UAT-OPT-PWD** | **Password Reset & Change** (`#117`) | 1. Request forgot password for registered & unregistered email -> neutral `202` on both; confirm <=3/hr limit.<br>2. Complete reset link (`30m` single-use token), verify old tokens revoked & re-login required.<br>3. Signed-in user changes password on `/profile`. | Neutral `202` preserves account privacy; tokens single-use hashed; password change validates current password and requires a different new password. | `FEATURE GATE — PENDING MERGE` | Mark `DEFERRED` if `#117` is held back at freeze. |
| **UAT-OPT-REJ** | **Reject Complaint** (`S5-03` + `S5-04`) | Staff rejects `submitted`/`in_progress`/`reopened` complaint with mandatory reason; student sees `Rejected` badge & reason; reopen disabled. | If unshipped (no PR in clean ZIP), verify no broken Reject controls appear and mark deferred. | `LIKELY DEFERRED` | Per `PENDING_TEAM_PRS.md`, no Reject PR exists yet. |

---

## 4. UAT Sign-Off Checklist (To Complete After Freeze Run)

- [ ] Staging release candidate deployed cleanly (`Render` + `Vercel` + `Supabase`)
- [ ] Release Candidate SHA recorded: `____________`
- [ ] `init_hmc_groups.py` verified on staging Supabase (`23 groups / 46 mappings`)
- [ ] All shipped test cases (`UAT-AUTH-*`, `UAT-PROF-*`, `UAT-SRCH-*`, `UAT-LIFE-*`, `UAT-RES-*`, `UAT-HMC-*`, `UAT-ADM-*`) executed with screenshots saved in `docs/qa/screenshots/`
- [ ] Conditional Sprint 5 features either verified live or documented as `DEFERRED`
- [ ] Every failure logged in `docs/qa/final-bug-log.md` and opened as a GitHub issue labelled `bug`
- [ ] PDF export generated from updated report and submitted alongside Markdown
