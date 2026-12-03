# Live Staging UAT Screenshots (`docs/qa/screenshots/`)

Captured live on **3 December 2026** (`13:37–13:41 IST`) against the deployed staging URLs:
- Frontend (Vercel): `https://campus-complaint-management-system-gamma.vercel.app` (bundle `/assets/index-BhbIqSNM.js`)
- Backend (Render): `https://ccms-staging-api.onrender.com`

> **Important Scope Note:** These screenshots record **unauthenticated live staging verification and defect reproduction on the current pre-redeploy Render build** (which still serves a pre-`#139`/`#173` backend image). They are separate from `docs/testing/gui/` (`PR #121`), which captured earlier local Playwright runs. Authenticated post-redeploy UAT screenshots (`Student`, `HMC Member`, `Staff`, `Admin`) remain **pending** Render backend redeploy from final `main` and provisioning of staging demo credentials.

| File | URL / Route | Observed Live Outcome |
| :--- | :--- | :--- |
| `01-staging-health.png` | `https://ccms-staging-api.onrender.com/health` | HTTP `200 OK` JSON (`status: healthy`, `version: 1.0.0`, `environment: staging`, `database: operational`; omits commit SHA). |
| `02-staging-login.png` | `https://campus-complaint-management-system-gamma.vercel.app/login` | Sign-in form renders cleanly; confirms `#117` `"Forgot password?"` link is not shipped. |
| `03-staging-register-student.png` | `https://campus-complaint-management-system-gamma.vercel.app/register` (`Student` tab) | Student account form renders cleanly with `@dau.ac.in` validation guidance and `Staff` tab selector. |
| `04-staging-register-staff-404.png` | `https://campus-complaint-management-system-gamma.vercel.app/register` (`Staff` tab) | **FAIL (`BUG-UAT-07`):** Vercel renders `#173` `"Create a staff account"` UI, fetches `GET /api/v1/auth/staff-signup/options` from Render, receives `HTTP 404 Not Found`, and displays red `Not Found` error alert. |
| `05-staging-forgot-password-404.png` | `https://campus-complaint-management-system-gamma.vercel.app/forgot-password` | Renders `"Page not found"`, confirming `#117` password recovery is not deployed. |
