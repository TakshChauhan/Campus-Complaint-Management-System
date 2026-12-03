# CCMS v1.0 Final 10-Minute Live Demo & Walkthrough Script (S5-22)

**Document Status:** Updated for `origin/main` @ `1a443d6` *(Verified against `main` code & `#121`/`#143` baselines; live staging Render backend redeploy & interactive post-deploy verification currently pending — see PR #141 / `BUG-UAT-07`)*  
**Owner:** Dev Thakkar (`202401225`, Group 22)  
**Reviewer:** Krish Rathod (`@kri-2006`)  
**Live Frontend URL:** `https://campus-complaint-management-system-gamma.vercel.app` *(update if custom production alias is published at release)*  
**Live Backend URL & Health Check:** `https://ccms-staging-api.onrender.com/health`  
**YouTube Video Submission Link:** `<Add recorded YouTube URL here after recording final 10-minute walkthrough on live deployment>`  

---

## 0. Pre-Demo Preparation Checklist (5 Minutes Before Recording)

1. **Warm up Render backend (IMPORTANT):** Open `https://ccms-staging-api.onrender.com/health` in a browser tab **2 minutes before recording** so Render's free-tier container wakes up and returns `{"status": "healthy", "database": "operational"}` (`BUG-UAT-01`).
2. **Use verified test/demo accounts only:** Never display personal student roll numbers, private emails, or plaintext passwords on screen or in commits. Provision demo accounts on the live database using `backend/app/scripts/create_staff_user.py` (with `CCMS_NEW_USER_PASSWORD` in server env):

| Role | Demo Email | Initial Residence / Scope State | Purpose in Demo |
| :--- | :--- | :--- | :--- |
| **Student 1** | `demo.student1@dau.ac.in` | **Unverified initially** *(used to demonstrate Residence Declaration in Part 2 before approval in Part 3)* | Profile display name edit, Residence Declaration, fail-closed Campus Feed check, Complaint Creation & Tracking |
| **Student 2** | `demo.student2@dau.ac.in` | **Verified** on `OHM / Wing B / Floor 1` (`HMC A–B Floor 1`) | Prove same-HMC-pair auto-publish + privacy isolation |
| **HMC Member** | `demo.hmc.ohm.ab1@dau.ac.in` | **Active HMC Committee Account** for `OHM Wings A–B Floor 1` (`#171`, `#173`) | Tier-1 hostel complaint handling & escalation to Hostel Staff |
| **Hostel Staff** | `demo.staff.hostel@dau.ac.in` | `Hostel` department, assigned to `OHM` | Residence verification queue (`/staff/residences`), escalated hostel complaint handling |
| **IT Staff** | `demo.staff.it@dau.ac.in` | `IT Services` department | Department-scoped queue, status transitions with remarks |
| **Admin** | `demo.admin@dau.ac.in` | System Administrator | Metrics dashboard (`/admin`), cross-dept search (`/admin/complaints`), staff–hostel assignment (`/admin/staff`), coverage gaps |

*(Pass demo passwords from a local password manager off-screen; never hardcode or show credentials in video/docs.)*

3. **Separate windows cleanly:** Because CCMS enforces per-tab session isolation (`CCMS-01/02`, `#138`), run Student, HMC/Staff, and Admin sessions cleanly across separate tabs or side-by-side windows without leaking tokens.

---

## 1. 10-Minute Time-Boxed Walkthrough (`0:00 – 10:00`)

### Part 1: Project Description & Objectives (`0:00 – 1:15`)
- **Visual:** Open `https://campus-complaint-management-system-gamma.vercel.app` (Login screen).
- **Narration:**
  - *"Hello, we are Group 22 (IT314 Software Engineering at DAU), presenting the Campus Complaint Management System — CCMS v1.0."*
  - **Problem:** Campus issues across Hostel maintenance, IT/Wi-Fi, and Library facilities previously lacked structured routing, duplicate detection, and privacy boundaries.
  - **Objectives & Stack:** React + TypeScript + FastAPI + PostgreSQL (`Vercel` + `Render` + `Supabase`) delivering role-scoped queues (`Student`, `HMC Member`, `Department/Hostel Staff`, `Admin`), TF-IDF cosine-similarity duplicate warnings, 23 canonical HMC wing-pair groups across 46 floors, and full audit trails.

---

### Part 2: Authentication, Staff Sign-Up Overview, Profile & Residence Declaration (`1:15 – 2:45`)
- **Login / Sign-up overview:**
  1. Show `/register` tabs (`Student` `@dau.ac.in` / `@daiict.ac.in` verification flow and **`Staff / HMC`** tab requiring an admin-issued signup code from `#173`).
  2. **[CONDITIONAL — ONLY IF `#117` MERGED]:** Point out the `"Forgot password?"` link on `/login` and `"Change password"` panel on `/profile`. *(If `#117` is deferred, skip and note it under documented future enhancements.)*
- **Student 1 Tab (`demo.student1@dau.ac.in`, starts Unverified):**
  1. Sign in → lands on `/dashboard` showing Student sidebar (`Dashboard`, `Campus Feed`, `Raise Complaint`, `My Complaints`).
  2. Open **`/profile`**, click **Edit profile**, update name, click **Save changes**, and reload to prove `PATCH /users/me` persistence (email/role stay read-only).
  3. Click **Declare residence**, select `Old Hostel for Men → Wing A → Floor 1`, and save → badge shows **`Verification pending`**.
  4. Open **`/feed` (`Campus Feed`)**: show **fail-closed HMC privacy** — Student 1 sees the unverified residence notice and zero hostel complaints.

---

### Part 3: Hostel Staff Verification & Sidebar Scoping (`2:45 – 3:45`)
- **IT Staff Tab (`demo.staff.it@dau.ac.in`):**
  1. Point out sidebar: **`Residence Verification` is hidden** (verified via `GET /staff/me/hostels` & 403 guard).
- **Hostel Staff Tab (`demo.staff.hostel@dau.ac.in`):**
  1. Open **`/staff/residences`** (`Residence Verification`).
  2. Locate **Student 1's** pending request and click **Approve residence** → status updates to **`Verified`** (mention 409 double-decision lock verified in `S3-15`).

---

### Part 4: Raising Located Complaints, ML Suggestion & Duplicate Check (`3:45 – 5:15`)
- **Student 1 Tab (`/complaints/new`):**
  1. Enter IT complaint text similar to a seeded issue (e.g., *"Projector not working in lab 3"*).
  2. Click **Suggest department** → recommends **`IT Services`**.
  3. Show **"Similar complaints already reported"** ML warning (`0.375` threshold) — zero reporter PII/description leaked, and student can still submit if distinct.
  4. Raise a **public Hostel complaint** on `OHM / Wing A / Floor 1` (e.g., *"Water cooler leaking on Floor 1"*) → submit → displays `CMP-<id>`.

---

### Part 5: HMC Wing-Pair Feed, Handling & Escalation (`5:15 – 6:30`)
- **Student 2 Tab (`demo.student2@dau.ac.in`, verified on `OHM Wing B Floor 1`):**
  1. Refresh **`/feed`** → shows **`My Hostel Feed — Wings A–B · Floor 1`** and Student 1's Wing A complaint (auto-published within their `A–B` HMC pair, isolated from `C–D` and unverified students).
- **HMC Member Tab (`demo.hmc.ohm.ab1@dau.ac.in`, `#171`):**
  1. Show the complaint in the HMC member's wing-pair queue.
  2. Demonstrate HMC resolution OR click **Escalate to Hostel staff** with an escalation reason (`handling_level` escalates cleanly to OHM Hostel staff).

---

### Part 6: Staff Queue, Search, Status Transitions, Reject & Reopen (`6:30 – 7:45`)
- **Staff Tab (`/staff`):**
  1. Demonstrate server-side **Complaint Search & Filters** (`q`, status, date range), proving strict department/hostel scoping.
  2. Open complaint (showing escalation banner if escalated by HMC), transition `submitted` → `in_progress` → `resolved` with mandatory remark (`Save` disabled while blank).
  3. **[CONDITIONAL — Reject (`#144` backend / `#161` UI)]:** If `#161` merged, demonstrate rejecting an invalid complaint with required reason (shows `Rejected` badge and hides `Reopen`). If `#161` remained deferred on UI, note that the backend lifecycle/metrics rule (`#144`) is merged while UI controls are deferred safely.
- **Student 1 Tab (`/complaints/<id>`):**
  1. Show **Status History Timeline** and **Reopen complaint** action (eligible within 7 days, max 2 reopens).
  2. **[CONDITIONAL — Comments (`#115`+`#123`) & Feedback (`#119`+`#163`)]:**
     - Only demo **Comments** if both `#115` and `#123` are merged & verified live.
     - Only demo **Student Feedback** rating submission (`1–5` accessible radios, `"You rated this 4/5"`) if **`#163` (S5-08)** is merged alongside `#119`; if `#163` is not merged, explicitly state Feedback UI (`#119`) is integrated with fail-closed lookup handling while S5-08 backend API (`#163`) awaits final release sign-off.

---

### Part 7: Admin Overview, Staff Assignments & Coverage Gaps (`7:45 – 8:45`)
- **Admin Tab (`demo.admin@dau.ac.in`):**
  1. Open **`/admin`** Dashboard: show Status counts, Rolling 30-day Resolution metrics, Service Status (`Healthy` / `Ready`), and **`Hostel coverage gaps`** (`+ Student ratings` card ONLY if `#116`+`#163` merged).
  2. Open **`/admin/complaints`**: search across all departments by student email (`read-only` oversight).
  3. Open **`/admin/staff`**: assign/update a hostel for a Hostel staff member, click **Save assignments**, and reload to prove `PUT` persistence.

---

### Part 8: GitHub Project Management & CI Walkthrough (`8:45 – 10:00`)
- **Visual:** Switch browser to `https://github.com/TakshChauhan/Campus-Complaint-Management-System`.
- **Walkthrough Points:**
  1. **Issues & Backlog Hygiene:** Show defect/review issues (`#128`–`#137`) and assignment tracking.
  2. **Branches, PRs & Cross-Reviews:** Highlight clean feature branches (`sprint-5/*`, `final/*`), mandatory non-author peer reviews (`#119`, `#121`, `#140`, `#144`, `#170–#173`), and merge commits preserving contributor authorship.
  3. **Automated CI & Verification Evidence:** Open **Actions** tab → show passing **Backend CI + Security (`pytest` + `pip-audit`)**, **PostgreSQL 16 Migration & Concurrency Suite** (`S3-15` & `S4-08`, 0 skips), and **Frontend CI** (`vitest`, `tsc --noEmit`, `vite build`), alongside `docs/qa/final-test-report.md` (`#143`), `docs/testing/gui.md` (`#121`), and `docs/qa/final-qa-run.md` (`#141`).
- **Closing:** *"Thank you! Our tagged v1.0.0 release, live deployment, and complete verification documentation are ready for review."*
