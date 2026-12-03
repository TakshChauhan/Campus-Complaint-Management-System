# Selenium IDE Project Suites (`docs/testing/selenium/`)

Selenium IDE v2.0 `.side` project files covering the CCMS GUI test flows defined in Sprint 5 (`S5-35`).

| File | Flow Covered |
| --- | --- |
| `01-login-register.side` | Student registration, invalid password rejection, sign-in redirect |
| `02-raise-complaint.side` | Duplicate complaint warning, complaint submission, non-duplicate check |
| `03-student-tracking-reopen.side` | Complaint list search filtering and reopening a resolved complaint |
| `04-staff-status-scope.side` | Staff status update (`In progress` with remark) and Hostel/IT scope isolation |
| `05-residence-verification.side` | Student residence declaration (`Profile`) and Hostel staff approval (`/staff/residences`) |
| `06-admin-hostel-assignment.side` | Admin hostel assignment (`/admin/staff`) and Hostel coverage gaps (`/admin`) |
| `07-final-features-profile-search-hmc.side` | Profile display-name editing, scoped staff/admin search, HMC Campus Feed check |
| `08-comments.side` | Student and staff complaint comments flow and blank-comment validation |

## Usage & Execution Status

1. Install the **Selenium IDE** browser extension and choose **Open an existing project** on any `.side` file above.
2. Set the Base URL to `http://127.0.0.1:5180` (with `e2e/seed_e2e.py` seeded) or an authorized staging deployment URL, and define `E2E_PASSWORD`.
3. **Honesty note:** Automated execution logs in [`docs/testing/gui.md`](../gui.md) were run with **Playwright** in Chrome; these `.side` files are authored to match the exact verified DOM routes and selectors for interactive replay in Selenium IDE.
