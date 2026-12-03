# GUI / End-to-End Testing Report (S5-35)

Owner: Yashvi (S5-35 handed over from Utkarsh by Taksh on 22 Nov 2026) · Reviewer: Dev

This report lists only runs that actually happened, with their commit and environment.

## 1. Approach

The tests drive a real browser through the real React app and the real FastAPI backend. Nothing is mocked: every click sends real HTTP requests to the API, which reads and writes a real database. That is the difference from the existing frontend unit tests (`frontend/src/test`), which replace the API with mocks.

- **Tool:** Playwright `1.48.2` (`e2e/`), kept apart from `frontend/` so its dependencies and CI are unchanged.
- **Data:** every run starts the backend on a new SQLite file (`backend/e2e.db`). `alembic upgrade head` creates it, `seed_departments` and `e2e/seed_e2e.py` fill it, and then the API starts. Seed accounts use a test-only password and exist nowhere else.
- **Sign-in:** each role signs in once (`auth.setup.ts`) and the session is reused, because the API allows 15 auth requests per minute per IP.
- **Run it:**
  ```bash
  cd e2e && npm install && npx playwright install chromium
  npx playwright test            # or: E2E_BROWSER_CHANNEL=chrome npx playwright test
  ```

## 2. Environment of the recorded runs

| Item | Value |
| --- | --- |
| Date | 22 Nov 2026 |
| Branch / commit | Runs 1–2: `sprint-5/yashvi-s5-35-gui-tests` @ `2d14350` (based on `main` @ `7f64a8b`). Run 3: @ `e8aa0b5`, after merging `main` @ `5594351` (includes #120) |
| Backend | FastAPI via uvicorn on `127.0.0.1:8010`, SQLite `e2e.db`, `EMAIL_PROVIDER=mock` |
| Frontend | Vite dev server on `127.0.0.1:5180` |
| Browser | Google Chrome 157 (Playwright `channel: chrome`), 1280×720, macOS |
| Not run on | staging. See section 6 |

## 3. Results

| # | Flow | Test | Run 1: before fix | Run 2: fix applied locally | Run 3: after #120 merged |
| --- | --- | --- | --- | --- | --- |
| 1 | Login and register | New student registers and is sent to sign in with the "Account created" message | ✅ Pass | ✅ Pass | ✅ Pass |
| 2 | Login and register | Wrong password shows an error and stays on `/login` | ✅ Pass | ✅ Pass | ✅ Pass |
| 3 | Login and register | Signed-in student lands on `/dashboard` | ✅ Pass | ✅ Pass | ✅ Pass |
| 4 | Raise complaint | Text similar to an existing complaint shows **"Similar complaints already reported"** with that complaint; submitting still works and shows a reference | ✅ Pass | ✅ Pass | ✅ Pass |
| 5 | Raise complaint | Unrelated text shows no duplicate warning | ✅ Pass | ✅ Pass | ✅ Pass |
| 6 | Student tracking | My complaints lists both seeded complaints; search "projector" narrows to one | ✅ Pass | ✅ Pass | ✅ Pass |
| 7 | Reopen | Resolved complaint reopened with a reason; status shows Reopened and the button disappears | ✅ Pass | ✅ Pass | ✅ Pass |
| 8 | Staff status update | IT staff open a complaint; Save is disabled until a remark is typed; In progress is saved | ✅ Pass | ✅ Pass | ✅ Pass |
| 9 | Staff scope | Hostel staff do not see an IT Services complaint | ✅ Pass | ✅ Pass | ✅ Pass |
| 10 | Residence | Student declares hostel, wing and floor → Pending; assigned Hostel staff approve → student sees Verified | ✅ Pass | ✅ Pass | ✅ Pass |
| 11 | Admin assignment | Admin ticks a hostel for a Hostel staff member and saves; the assignment persists after reload | ❌ **Fail** | ✅ Pass | ✅ Pass |
| 12 | Admin | Hostel coverage gaps panel is shown | ✅ Pass | ✅ Pass | ✅ Pass |
| | **Total** (plus 4 sign-in setup steps, all passed) | | **15 / 16 passed** | **16 / 16 passed** | **16 / 16 passed** |

Run 2 is the same commit with `backend/app/main.py` taken from the fix branch, to confirm the fix in a real browser. Run 3 is after #120 was merged into `main` and `main` was merged into this branch. In Run 3, test 11 also checks that the card shows "Currently assigned: E2E Hostel" after the reload. Run 3 was repeated on 28 Nov 2026 with this branch plus the latest `main` (`326ba75`, a README-only change since): 16 / 16 passed.

On 29 Nov 2026 (#130), tests 5, 9 and 10 and `e2e/seed_e2e.py` were tightened (duplicate-check HTTP 200 assertion, Hostel complaint visibility + prefix-safe IT complaint absence check, student-card-scoped residence approval, and idempotent E2E-scoped seeding documented in `e2e/README.md`). Two consecutive local runs (fresh DB and `E2E_KEEP_DB=1` against the same DB, Chrome via `E2E_BROWSER_CHANNEL=chrome`) both passed: **16 / 16 passed** in each run.

Following the session-isolation, backend profile/search (#138, #139), redesigned navigation (`/admin/staff`, `/staff/residences`), and HMC visibility updates, `auth.setup.ts`, `admin-assignment.spec.ts`, `residence.spec.ts`, and `staff-status.spec.ts` were adapted directly in `e2e/tests/`, and `e2e/tests/final-features.spec.ts` was added to cover role sidebars, Profile editing, staff/admin search, and the HMC Campus Feed notice.

### 3.1 Comments (S5-05 + S5-06), Run 4

Run 4 checks the Comments feature before it is merged. It used a local branch that combined this branch's tests (`e5634d2` + `e2e/tests/comments.spec.ts`), the comments backend #115 (`9f1d85a`) and the comments UI #123 (`fb458ca`). That combined branch was used only for this run and is not pushed. Same environment as above, 22 Nov 2026.

| # | Flow | Test | Run 4 |
| --- | --- | --- | --- |
| 13 | Comments | Student creates a fresh complaint, posts a message (typed with extra spaces, stored trimmed, shown as "You"); IT staff see it as "Student · E2E Student" and reply; after a reload the student verifies the exact trimmed bodies from the API and in the UI | ✅ Pass |
| 14 | Comments | Whitespace-only text cannot be posted (Post comment stays disabled) | ✅ Pass |
| | **Total in Run 4** | Tests 1–14 plus 4 sign-in setup steps | **18 / 18 passed** |

This is the first check of the comments UI against the real comments API. #123's own tests mock the API, and #115's tests call it without a browser. After #115 and #123 are merged, `comments.spec.ts` runs with the rest of the suite.

On 29 Nov 2026 (#131), `e2e/tests/comments.spec.ts` was updated to create a fresh complaint per run (by `POST /api/v1/complaints` ID) and verify the exact trimmed comment bodies from the reloaded `GET /comments` API response and UI `.comment__body` text. Combining #115 (`7575410`), #123 (`fb458ca`), #121 (`ebf4e4b`) and #124 in a temporary test worktree, two consecutive local runs (fresh DB and `E2E_KEEP_DB=1` against the same DB, Chrome via `E2E_BROWSER_CHANNEL=chrome`) both passed: **18 / 18 passed** in each run.

Selenium IDE v2.0 `.side` suites for all flows (`01-login-register.side` through `08-comments.side`) are also provided under `docs/testing/selenium/` for extension replay.

On 30 Nov 2026, after committing the adapted routes/selectors (`/admin/staff`, `/staff/residences`, `Complaints` heading, `ccms_auth_token` wait) and `e2e/tests/final-features.spec.ts` directly on #121, a disposable local integration worktree combining `origin/main` (`d7e3f47`, including #138 and #139) + final UI/HMC changes + #115 + #123 + #121 + #124 passed the full Playwright suite in Chrome: **23 / 23 passed** in 41.3 s (tests 1–14, 5 `final-features.spec.ts` checks, and 4 auth setup steps).

## 4. Defect found

**Admin "Save assignments" never reaches the API: CORS rejects PUT** (test 11). **Status: fixed, #120 merged 22 Nov 2026 (`5594351`).**

- **What happens:** the admin ticks a hostel and chooses **Save assignments**. No success message appears, and after a reload the staff member still has "No hostels" (screenshot 6).
- **Cause:** the frontend saves with `PUT /api/v1/admin/staff/{id}/hostels`, but `main.py` allowed only `GET, POST, PATCH, OPTIONS, HEAD` in CORS. The browser's preflight for PUT got **HTTP 400**, so it never sent the request. A preflight for PATCH on the same URL got 200.
- **Where it applies:** whenever the SPA and the API are on different origins, which means local development (two ports) and staging/production (Vercel + Render). Backend tests call the API directly and frontend tests mock it, so neither could catch this.
- **Fix:** PR #120 (`sprint-5/yashvi-fix-cors-put`) adds `PUT` to `allow_methods`. It also adds `backend/tests/test_cors_methods.py`, which preflights every method the API serves, so a new method cannot be forgotten again. Full backend suite on that branch: 901 passed, 8 skipped, 0 failed. With the fix, test 11 passes (Runs 2 and 3, screenshot 7).

## 5. Screenshots (1–6 from Run 1, 7 from Run 3, 8–9 from Run 4)

| | |
| --- | --- |
| ![Complaint submitted after duplicate warning](gui/01-raise-complaint-submitted.png) 1. Complaint submitted (test 4) | ![Complaint reopened](gui/02-complaint-reopened.png) 2. Complaint reopened (test 7) |
| ![Staff status updated](gui/03-staff-status-updated.png) 3. Status updated with remark and history (test 8) | ![Student sees Verified residence](gui/04-residence-verified-student.png) 4. Student sees Verified (test 10) |
| ![Hostel staff approved the residence](gui/05-residence-approved-staff.png) 5. Hostel staff decision submitted (test 10) | ![Admin assignment not saved](gui/06-admin-assignment-cors-failure.png) 6. Defect: assignment not saved (test 11, Run 1) |
| ![Admin assignment saved after the fix](gui/07-admin-assignment-saved.png) 7. After the fix: "Currently assigned: E2E Hostel" (test 11, Run 3) | ![Comment thread, student view](gui/08-comments-student-view.png) 8. Comments, student view (test 13, Run 4) |
| ![Comment thread, staff view](gui/09-comments-staff-view.png) 9. Comments, staff view (test 13, Run 4) | |

## 6. Not covered yet

| Item | Why | Plan |
| --- | --- | --- |
| Reject (S5-03/04), Feedback (S5-08/09) | Not merged yet, so there are no screens to test | Add a spec per feature once merged; final run by Tue 1 Dec |
| Comments on `main` | #115 and #123 not merged yet | Tested before merging in Run 4 (section 3.1); runs with the suite once both are merged |
| Run on staging | Needs the seed accounts on the staging database (Rushil, S5-18), and `E2E_BASE_URL` set to the Vercel URL | Final run against staging by Tue 1 Dec, recorded here with its commit |
| Selenium IDE `.side` recordings | Automated runs were executed via Playwright in Chrome | Matching Selenium IDE v2.0 `.side` project files added in `docs/testing/selenium/` for extension replay (automated execution remains Playwright) |
| Other browsers | Only Chrome was run | Optional: add Firefox/WebKit projects to `playwright.config.ts` |
