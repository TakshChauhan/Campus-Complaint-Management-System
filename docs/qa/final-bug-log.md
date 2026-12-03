# Final UAT Bug & Observation Log (S5-21)

**Maintainer / QA Owner:** Dev Thakkar (`202401225`, Group 22)  
**Target Environment:** Staging (`https://campus-complaint-management-system-gamma.vercel.app` & `https://ccms-staging-api.onrender.com`)  
**Last Updated:** 3 December 2026, 10:50 IST  

---

## 1. Active UAT Defects & Environment Observations

| Bug ID | GitHub Issue / PR | Component | Observed Behaviour & Reproduction | Severity | Status | Fix / Action Owner |
| :--- | :--- | :--- | :--- | :---: | :--- | :--- |
| **BUG-UAT-01** | `Deployment / Staging` | Render Backend Cold Start | Probing `GET /health` on `https://ccms-staging-api.onrender.com` after idle timed out at `30s` (`2026-12-01 13:20 IST`). Subsequent warm requests (`/health/ready`, `/health`) returned `HTTP 200 OK` (`database: operational`), re-verified `2026-12-03 10:44 IST`. | Medium *(Free-tier infra)* | **Observed / Mitigated** | Warm up `/health` **2 minutes before** live demo or viva (per Sprint 5 Plan p. 19). |
| **BUG-UAT-02** | [PR #120](https://github.com/TakshChauhan/Campus-Complaint-Management-System/pull/120) | CORS Middleware (`backend/app/main.py`) | `PUT` requests (Admin Hostel Assignment `/admin/staff/{id}/hostels`) were previously blocked by CORS preflight on cross-origin Vercel + Render. | High | **Fixed & Merged (`5594351`)** | Verified with `test_cors_methods.py` regression guard and Playwright E2E (`#121`). |
| **BUG-UAT-03** | [Issue #132](https://github.com/TakshChauhan/Campus-Complaint-Management-System/issues/132) / [PR #119](https://github.com/TakshChauhan/Campus-Complaint-Management-System/pull/119) | Feedback UI (`FeedbackForm.tsx`, `ComplaintDetailPage.tsx`) | Pre-merge review found state leak across complaint IDs, form rendering before lookup confirmation, weak ownership check, 375px rating option overflow, and UTF-16 `.length` truncating 350 emoji to 250. | Medium | **Frontend Fixed & Merged (`527049d`)** | All frontend fixes (`cefdbf0`, `4593a25`) merged into `main`. Live submission waits on backend S5-08 (`PR #163` still open). |
| **BUG-UAT-04** | [Issue #128](https://github.com/TakshChauhan/Campus-Complaint-Management-System/issues/128), [#129](https://github.com/TakshChauhan/Campus-Complaint-Management-System/issues/129) | Comments API & UI (`#115`, `#123`) | Comment pagination, emoji length limits, and draft recovery fixes under review in open PRs `#115` and `#123`. | Medium | **Open / Tracking** | Yashvi & Deep; still pending merge into `main`. |
| **BUG-UAT-05** | [Issue #133](https://github.com/TakshChauhan/Campus-Complaint-Management-System/issues/133) | Feedback Summary Metrics (`#116`) | Snapshot consistency, UTF-8 test assertions, and contract §7.18 tracking under `PR #116`. | Medium | **Open / Tracking** | Krish; still pending merge + `PR #163` dependency. |
| **BUG-UAT-06** | [Issue #135](https://github.com/TakshChauhan/Campus-Complaint-Management-System/issues/135) | Password Recovery (`#117`) | Per-address rate limiting and security review tracking under `PR #117`. | High | **Open / Tracking** | Shrey; gated on security approval before final freeze. |
| **BUG-UAT-07** | `Deployment / Staging` | Render Redeploy & Conflict in `README.md` (`#147`) | 1) Live staging (`ccms-staging-api.onrender.com`) probed on `2026-12-03 10:44 IST` returns `HTTP 404` on `/api/v1/admin/complaints`, meaning Render has not redeployed recent `main` merges (`#139`–`#173`).<br>2) `main` (`1a443d6`) contains unresolved merge conflict markers (`<<<<<<< HEAD`) inside root `README.md` from `PR #147`. | High | **Observed on `2026-12-03`** | Taksh / Dhaval to redeploy Render/Vercel from final tagged `main` commit and clean up `README.md` conflict markers before v1.0.0 tag. |

---

## 2. Documented Known Limitations (Release 1.0 Scope & Infrastructure)

1. **Deferred Requirements (Per Sprint 5 Plan & `docs/future-work.md`):** File/photo attachments, cross-department reassignment, automated time-based SLA escalation, status-change notification emails, confidential categories, dynamic admin configuration UI, and complaint priority search.
2. **Hosting Cold Starts (Free Tier):** Render free-tier web service sleeps after inactivity; initial `/health` response may exceed `30s`.
3. **Open Feature Gates as of `2026-12-03 10:50 IST`:** Live Comments (`#115`/`#123`), Student Feedback API (`#163`), Admin Rating Summary (`#116`), Reject UI (`#161`), and Password Reset (`#117`) remain open PRs awaiting final leader merge decision before `v1.0.0` tagging.
