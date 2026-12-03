# Final UAT Bug & Observation Log (S5-21)

**Maintainer / QA Owner:** Dev Thakkar (`202401225`, Group 22)  
**Target Environment:** Staging (`https://campus-complaint-management-system-gamma.vercel.app` & `https://ccms-staging-api.onrender.com`)  
**Last Updated:** 3 December 2026, 15:45 IST  

---

## 1. Active UAT Defects & Environment Observations

| Bug ID | GitHub Issue / PR | Component | Observed Behaviour & Reproduction | Severity | Status | Fix / Action Owner |
| :--- | :--- | :--- | :--- | :---: | :--- | :--- |
| **BUG-UAT-01** | `Deployment / Staging` | Render Backend Cold Start | Probing `GET /health` on `https://ccms-staging-api.onrender.com` after idle timed out at `30s` (`2026-12-01 13:20 IST`). Subsequent warm requests (`/health/ready`, `/health`) returned `HTTP 200 OK` (`database: operational`), re-verified in browser on `2026-12-03 13:41 IST` (`01-staging-health.png`). | Medium *(Free-tier infra)* | **Observed / Mitigated** | Warm up `/health` **2 minutes before** live demo or viva. |
| **BUG-UAT-02** | [PR #120](https://github.com/TakshChauhan/Campus-Complaint-Management-System/pull/120) | CORS Middleware (`backend/app/main.py`) | `PUT` requests (Admin Hostel Assignment `/admin/staff/{id}/hostels`) were blocked by CORS preflight on cross-origin Vercel + Render. | High | **Fixed on `main` (`5594351`)** | Verified locally via `test_cors_methods.py` & `#121`; live staging verification pending post-redeploy credentials. |
| **BUG-UAT-03** | [Issue #132](https://github.com/TakshChauhan/Campus-Complaint-Management-System/issues/132) / [PR #119](https://github.com/TakshChauhan/Campus-Complaint-Management-System/pull/119) | Feedback UI (`FeedbackForm.tsx`, `ComplaintDetailPage.tsx`) | Pre-merge review found state leak across complaint IDs, form rendering before lookup confirmation, weak ownership check, 375px rating option overflow, and UTF-16 `.length` truncating 350 emoji to 250. | Medium | **Frontend Fixed & Merged (`527049d`)** | Fixes (`cefdbf0`, `4593a25`) merged into `main`; live staging feedback lookup returns `404` because `S5-08` (`PR #163`) is still open. |
| **BUG-UAT-04** | [Issue #128](https://github.com/TakshChauhan/Campus-Complaint-Management-System/issues/128), [#129](https://github.com/TakshChauhan/Campus-Complaint-Management-System/issues/129) | Comments API & UI (`#115`, `#123`) | Comment pagination, emoji limits, and draft recovery tracked in open PRs `#115` and `#123`. Live staging `/api/v1/complaints/1/comments` returns `404`. | Medium | **Open / Tracking** | Yashvi & Deep; not merged on `main` (`1a443d6`). |
| **BUG-UAT-05** | [Issue #133](https://github.com/TakshChauhan/Campus-Complaint-Management-System/issues/133) | Feedback Summary Metrics (`#116`) | Admin feedback summary metrics tracked in open `PR #116`, blocked on `PR #163`. | Medium | **Open / Tracking** | Krish; not merged on `main` (`1a443d6`). |
| **BUG-UAT-06** | [Issue #135](https://github.com/TakshChauhan/Campus-Complaint-Management-System/issues/135) | Password Recovery (`#117`) | Rate limiting & security review open in `PR #117`. Confirmed unshipped on live Vercel staging (`2026-12-03`): no link on `/login` (`02-staging-login.png`) and `/forgot-password` shows `"Page not found"` (`05-staging-forgot-password-404.png`). | High | **Open / Deferred Pending Review** | Shrey; not shipped on staging. |
| **BUG-UAT-07** | `Deployment / Staging` | **Render Stale Build + Vercel/Render Deploy Skew + `README.md` (`#147`)** | **1) Live Staging Break (`2026-12-03 13:39 IST`):** Vercel (`index-BhbIqSNM.js`) serves `#173` `/register` -> **`Staff`** tab, which sends `GET https://ccms-staging-api.onrender.com/api/v1/auth/staff-signup/options`. Render returns **`HTTP 404 Not Found`**, displaying a red **`Not Found`** error banner with no form (`04-staging-register-staff-404.png`).<br>**2) Stale Backend Build:** Render also returns `404` on `/api/v1/admin/complaints` (`#139`) and exposes no commit SHA on `/health`.<br>**3) Main Branch Hygiene:** `main` (`1a443d6`) contains unresolved conflict markers (`<<<<<<< HEAD`) in root `README.md` from `#147`. | **High (Release Blocker)** | **Open — Verified Live on `2026-12-03`** | Taksh / Dhaval to resolve `README.md`, redeploy Render backend from final tagged `main`, and provide staging demo credentials for post-deploy UAT. |

---

## 2. Documented Known Limitations & Pending Post-Deploy Outcome

1. **Interactive Staging UAT Pending Render Redeploy:** Because Render staging currently runs a pre-`1a443d6` build (`BUG-UAT-07`) and interactive staging credentials are held by deployment owners, all authenticated multi-role UAT cases (`Student`, `HMC Member`, `Staff`, `Admin`) remain **Pending Post-Redeploy Verification**.
2. **Deferred Features (Per Sprint 5 Plan & `docs/future-work.md`):** File/photo attachments, cross-department reassignment, automated SLA escalation, email status notifications, confidential categories, dynamic admin configuration UI, and priority search.
3. **Open Feature PRs as of `2026-12-03 15:45 IST`:** `#163` (Feedback API), `#116` (Admin rating summary), `#115`/`#123` (Comments), `#161` (Reject UI), and `#117` (Password Reset) remain unmerged.
