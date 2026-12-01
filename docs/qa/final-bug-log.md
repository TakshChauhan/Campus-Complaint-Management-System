# Final UAT Bug & Observation Log (S5-21)

**Maintainer / QA Owner:** Dev Thakkar (`202401225`, Group 22)  
**Target Environment:** Staging (`https://campus-complaint-management-system-gamma.vercel.app` & `https://ccms-staging-api.onrender.com`)  
**Last Updated:** 1 December 2026 (IST)  

---

## 1. Active UAT Defects & Environment Observations

| Bug ID | GitHub Issue / PR | Component | Observed Behaviour & Reproduction | Severity | Status | Fix / Action Owner |
| :--- | :--- | :--- | :--- | :---: | :--- | :--- |
| **BUG-UAT-01** | `Deployment / Staging` | Render Backend Cold Start | Probing `GET /health` on `https://ccms-staging-api.onrender.com` after idle timed out at `30s` on first request (`2026-12-01 13:20 IST`). Subsequent warm requests (`/health/ready` and `/health`) returned `200 OK` (`database: operational`). | Medium *(Free-tier infra)* | **Observed / Mitigated** | Warm up `/health` **2 minutes before** live demo or UAT session (per Sprint 5 Plan p. 19). |
| **BUG-UAT-02** | [PR #120](https://github.com/TakshChauhan/Campus-Complaint-Management-System/pull/120) | CORS Middleware (`backend/app/main.py`) | Previously discovered during browser E2E: `PUT` requests (used by Admin Hostel Assignment `/admin/staff/{id}/hostels`) were blocked by browser CORS preflight when frontend and API ran on separate origins (Vercel + Render). | High | **Fixed & Verified** | Merged in #120 (`5594351`); regression check `test_cors_methods.py` prevents recurrence. |
| **BUG-UAT-03** | [Issue #132](https://github.com/TakshChauhan/Campus-Complaint-Management-System/issues/132) / [PR #119](https://github.com/TakshChauhan/Campus-Complaint-Management-System/pull/119) | Feedback UI (`FeedbackForm.tsx`, `ComplaintDetailPage.tsx`) | Pre-integration review found: complaint state not reset cleanly across IDs, form shown during failed lookup/before confirmation, weak ownership check, 375px horizontal overflow, and UTF-16 `.length` truncating 350 emoji to 250. | Medium | **Fix Pushed (`cefdbf0`)** | Fixed on PR #119; waiting on S5-08 backend merge (`Patch 07`) and Deep re-review before final staging verification. |
| **BUG-UAT-04** | [Issue #128](https://github.com/TakshChauhan/Campus-Complaint-Management-System/issues/128), [#129](https://github.com/TakshChauhan/Campus-Complaint-Management-System/issues/129) | Comments API & UI (`#115`, `#123`) | Pending validation edge cases (pagination, emoji Unicode length limit, draft retention on failed post) prior to release integration. | Medium | **Open / Tracking** | Yashvi (#128) & Deep (#129) fixing before freeze merge. |
| **BUG-UAT-05** | [Issue #133](https://github.com/TakshChauhan/Campus-Complaint-Management-System/issues/133) | Feedback Summary Metrics (`#116`) | Cross-query snapshot inconsistency on concurrent inserts, broken UTF-8 symbols in `adminMetrics.test.tsx`, missing §7.18 contract. | Medium | **Open / Tracking** | Krish (#133) fixing before freeze merge. |
| **BUG-UAT-06** | [Issue #135](https://github.com/TakshChauhan/Campus-Complaint-Management-System/issues/135) | Password Recovery (`#117`) | Per-address hourly limits, privacy/log leak checks, conflict resolution with `users.py` / `ProfilePage.tsx`. | High | **Open / Tracking** | Shrey (#135) fixing before freeze merge; gated by security review. |

---

## 2. Post-Freeze UAT Run Failures *(Template for Staging Release Candidate)*

*Any new defect encountered during post-freeze execution on the staging release candidate SHA must be logged below AND opened immediately as a GitHub issue labelled `bug` before 2 Dec, 22:00 IST:*

| Bug ID | Test Case ID | GitHub Issue (`bug`) | Title / Repro Summary | Severity | SHA Tested | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `BUG-RC-01` | `—` | `<Issue #>` | `<None logged yet — post-freeze UAT pending deploy>` | `—` | `<Release SHA>` | `—` |

---

## 3. Documented Known Limitations (Scope & Infrastructure)

1. **Deferred Features (Out of v1.0 Scope per Sprint 5 Plan):** File/photo attachments, cross-department complaint reassignment, SLA escalation timers, status-change notification emails, confidential categories, dynamic admin configuration UI, priority field, and Reject status (`S5-03/04`, unless approved before freeze).
2. **Hosting Cold Starts (Free Tier):** Render free-tier web service sleeps after inactivity; the initial `/health` request can take 30–50 seconds.
3. **Optional Sprint 5 Features Pending Feature Freeze:** Live verification of Comments, Feedback, and Password Reset on staging depends on their backend/frontend PRs merging before the freeze gate (`1 Dec, 20:00 IST`).
