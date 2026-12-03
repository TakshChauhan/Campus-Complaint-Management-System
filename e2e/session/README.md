# CCMS-01/02 session regression tests (Playwright)

Browser tests for cross-tab session isolation. They start **their own disposable
stack**: the repo's backend on a throw-away SQLite file plus the Vite dev server.
`scripts/start-backend.sh` deletes and recreates that file, so it only accepts
`<this folder>/.e2e-data/e2e*.db` and asserts the resolved settings before
touching anything. **Never point this package at Render, Supabase or any shared
or production database.**

Suggested location: `<repo>/e2e/session/` (alongside PR #121's `e2e/`). With that
location every path default works without configuration.

## Run

```bash
cd e2e/session
npm ci                                   # exact versions from package-lock.json (public npm registry only)
npx playwright install chromium          # or use an installed browser (see E2E_BROWSER_CHANNEL)
E2E_PYTHON=../../backend/.venv/bin/python npx playwright test             # 17 tests; R-EXPIRY skipped
E2E_PYTHON=../../backend/.venv/bin/python E2E_TOKEN_MINUTES=1 npx playwright test tests/expiry.spec.ts
```

The backend virtualenv needs the backend's `requirements.txt` installed.

## Configuration (all optional)

| Variable | Default | Purpose |
| --- | --- | --- |
| `E2E_REPO_ROOT` | two folders up from this package | Repository root |
| `FRONTEND_DIR` | `<repo>/frontend` | Frontend served by Vite (e.g. a branch worktree) |
| `BACKEND_DIR` | `<repo>/backend` | Backend started by the script |
| `E2E_PYTHON` | `<backend>/.venv/bin/python` | Python with backend requirements |
| `E2E_EVIDENCE_DIR` | `<this folder>/evidence` | Screenshots, traces, JUnit XML |
| `E2E_BROWSER_CHANNEL` | unset (bundled Chromium) | e.g. `chrome` or `msedge` for an installed browser |
| `E2E_API_PORT` / `E2E_WEB_PORT` | `8020` / `5190` | Local ports |
| `E2E_DB_NAME` | `e2e_session.db` | File name only; must match `e2e*.db`, always inside `.e2e-data/` |
| `E2E_PASSWORD` | `E2e-Only-Passw0rd!` | Password of the seeded test accounts; read by both the Python seeds and the tests |
| `E2E_TOKEN_MINUTES` | `1440` | Token lifetime; `1` enables R-EXPIRY |
| `RUN_LABEL` | `run` | Suffix of the JUnit file |

## What the start script does

1. Forces `DATABASE_URL`, `ENVIRONMENT=development`, `EMAIL_PROVIDER=mock`,
   `GOOGLE_AUTH_ENABLED=false` and `CORS_ORIGINS` via environment variables
   (these override `backend/.env`), generates a **fresh random `JWT_SECRET` for
   every run** (never printed, cannot be supplied from outside), blanks every
   Google/Gmail/Resend/SMTP credential, and asserts all of it before touching the
   database. Tokens from Render/production, CI or an earlier run are therefore
   invalid on the test server, and its tokens are useless anywhere else.
2. Recreates the SQLite file, runs `alembic upgrade head`, seeds departments,
   then `seed/seed_session.py` (PR #121's `seed_base.py` + a second student, an
   inactive Hostel staff account and a located Hostel complaint) and
   `seed/seed_hmc.py` (OHM wings A–D on Floor 2, the two canonical HMC groups
   A–B and C–D, and four students: three verified, one pending). It also assigns the
   Hostel staff account to OHM and creates one HMC committee account linked to A–B.
3. Starts uvicorn with the in-process login rate limiter disabled **for this
   disposable server only** (the suite signs in many times per minute). No
   backend code is modified.

Google's side is mocked inside the browser (popup page and the four
`/auth/google/*` responses); real Google OAuth is not exercised.

## Tests

- `tests/session.spec.ts` (9 standard scenarios): R-XT1, R-XT2, R-XT3, R-XT4,
  R-REFRESH, R-401, R-GOOGLE, R-GOOGLE-SWITCH, R-RBAC.
- `tests/session-extra.spec.ts`: R-XT1-UI (staff → admin through the real
  sign-out/sign-in UI), R-STALE-200 (late successful responses), R-SUBMIT-SWITCH
  (POST in flight during the switch), R-SUBMIT-RACE (Submit and switch in the same
  instant, 5 rounds), R-ISOLATION (random JWT secret, no external services).
- `tests/round5.spec.ts`: R-NOLOCKS (twice: `navigator.locks` removed, and every
  lock request rejected, both injected before any app code) covering sign-in sync,
  sign-out sync and a stale tab's late 401 not deleting the newer token; and
  R-401-SAME (the same account signs in again in another tab, and the old token's
  401 arrives while the replacement token is still being verified).
- `tests/final.spec.ts`: profile editing, staff/admin search, cross-tab profile
  and search, responsive layouts (final integration).
- `tests/hmc-sidebar.spec.ts`: F-SIDEBAR for student, IT staff, Hostel staff and
  admin (labels, no Profile item, account block opens Profile by keyboard);
  F-HMC-FEED (own group only, cross-group review, affected group, ignored
  `scope`/group ids, IT complaint kept out of the IT feed); F-HMC-PENDING (notice
  and Profile link); F-MOBILE-SIDEBAR (390 px drawer, no sideways scroll).
- `tests/hmc-escalation.spec.ts`: F-HMC-ESCALATE. A private Hostel complaint on
  B2 goes to the A–B HMC account (not to Hostel staff); a C2 complaint with no HMC
  account goes straight to Hostel staff. The HMC account updates the status and
  escalates with a reason, is refused on staff routes and on another group's
  complaint, and Hostel staff then see "Escalated by HMC" with the reason and the
  HMC Members page.
  F-HMC-RESPONSIVE (mobile 390 px and tablet 820 px): the HMC Complaints page, the
  HMC Members page and the admin Staff & hostels page never scroll sideways.
- `tests/staff-signup.spec.ts`: F-STAFF-SIGNUP. The admin generates the staff and
  HMC codes on Staff & hostels. A department staff member signs up on the Staff tab
  (a wrong code and the HMC code are refused first) and signs in. An HMC member
  picks Old Hostel for Men / Wings C-D / Floor 2, signs in and lands on HMC
  Complaints for that wing pair. The login page has no tabs.
  F-STAFF-SIGNUP-RESPONSIVE checks the form on mobile and tablet.
- `tests/expiry.spec.ts`: R-EXPIRY, only with `E2E_TOKEN_MINUTES=1`.

Several tests simulate "another tab finished signing in" by writing the shared
token from that tab (exactly what a completed login does). In one browser profile,
a different account can otherwise only sign in after signing out, which
R-XT1-UI and R-GOOGLE-SWITCH exercise through the real UI.

Every tab is watched for uncaught exceptions and auth-related console errors; a
test fails on any it does not expect. Each run writes `evidence/junit-<label>.xml`,
`evidence/html-report-<label>/`, per-test screenshots under
`evidence/test-results-<label>/` and `evidence/isolation-check.json` (no secrets).

## Web Locks: what the fallback does and does not guarantee

Every token write and conditional removal goes through one exclusive Web Lock
(`ccms-auth-token`). When the API is missing, or a lock request fails before the
operation ran, the operation runs directly, once (R-NOLOCKS and the unit tests).
Remaining limitations:

- Without the lock, a tab's check-then-remove ("remove the stored token only if it
  is still mine") is not atomic across tabs. Another tab's sign-in that lands
  between the check and the removal (a few microseconds, both synchronous in one
  task) could be deleted. That tab then shows the sign-in page again; no request
  is ever sent with the wrong account's token, because every tab binds its own
  token and verifies storage changes before adopting them.
- Web Locks requires a secure context: `https://`, `localhost` or `127.0.0.1`.
  A plain `http://` LAN address (e.g. `http://192.168.x.x:5173`) always uses the
  fallback. Vercel (https) and local development use the lock.
- Browser support: Chrome/Edge 69+/79+, Firefox 96+, Safari 15.4+. Older browsers
  use the fallback.
- Chrome always provides Web Locks in these tests, so the fallback is exercised by
  removing or breaking the API with an init script, not with a real older browser.
