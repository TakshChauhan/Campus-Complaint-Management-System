# CCMS v1.0 Final 10-Minute Live Demo & Walkthrough Script (S5-22)

**Document Status:** DRAFT — Structured for Production v1.0 Walkthrough (Update Live URL & Shipped Gate Tags after Production Deploy, 2 Dec 18:00 IST)  
**Owner:** Dev Thakkar (`202401225`, Group 22)  
**Reviewer:** Krish Rathod (`@kri-2006`)  
**Target Live URL:** `<Production URL — e.g. https://<your-app>.vercel.app; staging rehearsal: https://campus-complaint-management-system-gamma.vercel.app>`  
**Target Backend Health Check:** `<Backend URL>/health`  
**YouTube Submission Link:** `<TBD — upload recorded video and paste unlisted/public link before 3 Dec>`  

---

## 0. Pre-Demo Preparation Checklist (5 Minutes Before Recording)

1. **Warm up Render backend (IMPORTANT):** Open `<Backend URL>/health` in a browser tab **2 minutes before recording** so Render's free-tier container wakes up and returns `{"status": "healthy", "database": "operational"}`.
2. **Use verified test/demo accounts only:** Never show personal student roll numbers, private emails, or real passwords in screen captures. Provision demo accounts beforehand with `backend/app/scripts/create_staff_user.py` using `CCMS_NEW_USER_PASSWORD` in the server environment:

| Role | Demo Email | Assigned Scope / Location | Purpose in Demo |
| :--- | :--- | :--- | :--- |
| **Student 1** | `demo.student1@dau.ac.in` | Verified on `OHM / Wing A / Floor 1` (HMC `A–B Floor 1`) *(starts unverified or declares fresh for Residence flow)* | Raise located complaint, duplicate check, HMC group feed, tracking, profile edit |
| **Student 2** | `demo.student2@dau.ac.in` | Verified on `OHM / Wing B / Floor 1` (same HMC group `A–B Floor 1`) | Prove same-group feed auto-publish + privacy isolation |
| **Hostel Staff** | `demo.staff.hostel@dau.ac.in` | `Hostel` department, assigned to `OHM` | Residence verification queue (`/staff/residences`), hostel-scoped complaints |
| **IT Staff** | `demo.staff.it@dau.ac.in` | `IT Services` department | Department-scoped queue, status transitions with remarks |
| **Admin** | `demo.admin@dau.ac.in` | System Administrator | Metrics dashboard (`/admin`), cross-dept search (`/admin/complaints`), staff–hostel assignment (`/admin/staff`), coverage gaps |

*(Pass passwords from local password manager or clipboard off-screen; never hardcode or display plaintext credentials in slides/docs.)*

3. **Keep separate browser windows / profiles** (thanks to per-tab `CCMS-01/02` session isolation, keep clean tabs or two separate browser windows side-by-side for Student and Staff/Admin).

---

## 1. 10-Minute Time-Boxed Walkthrough (`0:00 – 10:00`)

### Part 1: Project Description & Objectives (`0:00 – 1:30`)
- **Visual:** Open landing/login screen on the live HTTPS URL (or slide/title frame + live app).
- **Narration:**
  - *"Hello, we are Group 22 (IT314 Software Engineering at DAU), presenting the Campus Complaint Management System — CCMS v1.0."*
  - **Problem:** Campus maintenance issues (Hostel utilities, IT/Wi-Fi, Library) previously went through scattered informal channels without visibility, duplicate tracking, or accountability.
  - **Objectives:**
    1. Provide a unified, role-based web portal (`React + FastAPI + PostgreSQL`) for **Students**, **Department & Hostel Staff**, and **Administrators**.
    2. Prevent duplicate tickets via ML-assisted TF-IDF cosine similarity warnings.
    3. Enforce strict privacy and campus hierarchy boundaries (**HMC wing-pair group scoping** — 23 canonical groups across 46 DAU hostel floors).
    4. Guarantee complete auditability via immutable status history, concurrency locks, and real-time analytics.

---

### Part 2: Authentication, Profile & Residence Declaration (`1:30 – 3:00`)
- **Student Tab (`demo.student1@dau.ac.in`):**
  1. Show `@dau.ac.in` login screen (mention email verification / registration policy & `@dau.ac.in` / `@daiict.ac.in` domain guard).
  2. Sign in as **Student 1** → lands on `/dashboard`. Point out the clean role-specific sidebar (`Dashboard`, `Campus Feed`, `Raise Complaint`, `My Complaints`).
  3. Click account badge → opens **`/profile`**. Demonstrate **Profile Display Name Edit** (`Edit profile` → update name → `Save changes` → quick refresh confirming persistence while email/role stay read-only).
  4. Click **Declare residence**, select `Old Hostel for Men → Wing A → Floor 1`, and save → badge shows **`Verification pending`**.
  5. Open **`Campus Feed` (`/feed`)**: demonstrate **fail-closed HMC privacy** — unverified students see the verification notice and zero hostel complaints.

---

### Part 3: Hostel Staff Verification & Sidebar Scoping (`3:00 – 4:15`)
- **IT Staff Window (`demo.staff.it@dau.ac.in`):**
  1. Quickly show IT Staff's sidebar: notice **`Residence Verification` is hidden** (enforced via `GET /staff/me/hostels` and backend 403 route guard).
- **Hostel Staff Window (`demo.staff.hostel@dau.ac.in`):**
  1. Show Hostel Staff sidebar includes **`Residence Verification` (`/staff/residences`)**.
  2. Locate **Student 1's** pending card and click **Approve residence** → status becomes **`Verified`**.
  3. Briefly note concurrency protection: a simultaneous double-click or race decision returns `409 Conflict` without overwriting audit fields (`S3-15` PostgreSQL test).

---

### Part 4: Raising Located Complaints, ML Suggestion & Duplicate Check (`4:15 – 5:45`)
- **Student 1 Window (`/complaints/new`):**
  1. Enter an IT complaint title/description similar to an existing seeded complaint (e.g., *"Projector not working in lab 3"*).
  2. Click **Suggest department** → recommends **`IT Services`**.
  3. Show the **"Similar complaints already reported"** warning triggered by the ML cosine similarity detector (tuned threshold `0.375`), pointing out that **reporter PII and private descriptions are never leaked** and students can still submit anyway if distinct.
  4. Now create a **public Hostel complaint** located on `OHM / Wing A / Floor 1` (e.g., *"Water cooler leaking on Floor 1"*), choosing visibility `Public`, and submit → shows complaint reference `CMP-<id>`.

---

### Part 5: HMC Wing-Pair Feed & Privacy Proof (`5:45 – 6:45`)
- **Student 2 Window (`demo.student2@dau.ac.in`, Wing B Floor 1):**
  1. Refresh **`/feed`**.
  2. Point out header label: **`My Hostel Feed — Wings A–B · Floor 1`**.
  3. Explain why **Student 2** sees Student 1's Wing A complaint immediately (auto-published within their shared `A–B` HMC pair on Floor 1), while students in `C–D` or unverified students cannot see it, and feed JSON strips raw descriptions and reporter identity.

---

### Part 6: Staff Queue, Search, Status Transitions & Reopen (`6:45 – 7:45`)
- **Hostel / IT Staff Window (`/staff`):**
  1. Show **Staff Complaint Search & Status Filters** (prove department/hostel scoping).
  2. Open complaint, transition **`submitted` → `in_progress` → `resolved`** with a mandatory remark (`Save` stays disabled if blank).
- **Student 1 Window (`/complaints/<id>`):**
  1. Reload complaint detail → show full **Status History Timeline** and the **Reopen complaint** option (available within 7 days, max 2 reopens).
- **Conditional Sprint 5 Showcase *(Include ONLY if merged & live on v1.0; otherwise state clearly below)*:**
  - **[IF SHIPPED: Comments]** Post a student comment with extra spaces → show trimmed `"You"` label, then reply from Staff (`"Staff"`) and reload.
  - **[IF SHIPPED: Feedback]** On resolved complaint, select a `4/5` rating + optional comment → confirm `"You rated this 4/5"` persists even if reopened.
  - **[IF DEFERRED]** State honestly: *"Comments/Feedback/Password Reset/Reject follow-ups that did not clear pre-freeze integration are documented cleanly under Future Work in our release report rather than showing incomplete placeholders."*

---

### Part 7: Admin Overview, Coverage Gaps & Search (`7:45 – 8:45`)
- **Admin Window (`demo.admin@dau.ac.in`):**
  1. Open **`/admin`** Dashboard: highlight live counts, rolling 30-day resolution performance, Service Status (**`Healthy` / `Ready`**), and **Hostel coverage gaps**.
  2. Open **`/admin/complaints`**: search by student email or reference to inspect cross-department issues (read-only oversight).
  3. Open **`/admin/staff`**: demonstrate toggling a hostel assignment, clicking **Save assignments**, and reloading to prove persistence (and updated coverage gaps).

---

### Part 8: GitHub Project Management & CI Walkthrough (`8:45 – 10:00`)
- **Visual:** Switch browser to `https://github.com/TakshChauhan/Campus-Complaint-Management-System`.
- **Walkthrough points:**
  1. **Issues & Milestones:** Show tracked user stories and Sprint 5 defect/review issues (`#128`–`#137`) with explicit owners and checklists.
  2. **Branch & PR Hygiene:** Show feature branches (`sprint-5/*`, `final/*`), cross-author code reviews (nobody merges their own unreviewed PR), and documented merge order.
  3. **Automated CI & Quality Gates:** Open **Actions** tab → show passing **Backend Test Suite & Security Audit** (`pytest` + `pip-audit`), **PostgreSQL Migration & Concurrency Suite** (live PostgreSQL 16 service checking `S3-15` & `S4-08` race tests with 0 skips), and **Frontend CI** (`vitest`, `tsc --noEmit`, `vite build`), plus Playwright E2E and Locust load testing reports under `docs/testing/`.
- **Closing:** *"Thank you! All code, documentation, test reports, and deployment verification artifacts are available in our tagged v1.0.0 release repository."*
