# End-to-End GUI Tests (S5-35)

Playwright tests for CCMS in `e2e/tests/`.

## Dedicated test fixtures (never touch real users' data)

`e2e/seed_e2e.py` manages **only** E2E-scoped records:

- **Hostel hierarchy:** `E2E Hostel` (`code="E2E"`), `Wing A`, `Floor 1`.
- **Accounts** (password from `E2E_PASSWORD`, default `E2e-Only-Passw0rd!`):
  - `e2e.student@dau.ac.in` (`student`)
  - `e2e.it.staff@dau.ac.in` (`staff`, `IT Services`)
  - `e2e.warden@dau.ac.in` (`staff`, `Hostel`, assigned to `E2E Hostel`)
  - `e2e.new.warden@dau.ac.in` (`staff`, `Hostel`, unassigned before each run)
  - `e2e.admin@dau.ac.in` (`admin`)
- **Three canonical complaints** owned by `e2e.student@dau.ac.in`:
  - `Projector not working in lab 3` (`IT Services`, `submitted`)
  - `Wi-Fi drops in library reading room` (`IT Services`, `resolved`)
  - `Corridor light flickering on floor 1` (`Hostel`, `submitted`, on `E2E Hostel / Wing A / Floor 1`)

Running `seed_e2e.py` resets only those E2E accounts, `e2e.warden`/`e2e.new.warden` hostel assignments, `e2e.student`'s residence declaration, and `e2e.student`'s complaints. No other user, hostel, assignment, or complaint is modified or deleted.

The suite covers the redesigned routes (`/admin/staff`, `/staff/residences`, `/admin/complaints`, `/profile`) and includes `tests/final-features.spec.ts` for role-specific sidebars, Profile display-name editing, scoped staff/admin complaint search, and fail-closed HMC Campus Feed behaviour.

## Local runs

1. Install dependencies once:
   ```bash
   cd e2e && npm ci
   npx playwright install chromium   # or run with E2E_BROWSER_CHANNEL=chrome
   ```
2. Run the full suite (starts backend on a fresh `backend/e2e.db` and Vite on `127.0.0.1:5180`):
   ```bash
   cd e2e && E2E_BROWSER_CHANNEL=chrome npx playwright test
   ```
3. To test **consecutive runs against the same persistent SQLite database** (without deleting `e2e.db` between runs):
   ```bash
   cd e2e
   E2E_BROWSER_CHANNEL=chrome npx playwright test
   E2E_KEEP_DB=1 E2E_BROWSER_CHANNEL=chrome npx playwright test
   ```

## Staging runs

Before each staging run, reset only the E2E-scoped fixtures against the staging `DATABASE_URL` (never production):

```bash
cd backend
PYTHONPATH=. .venv/bin/python ../e2e/seed_e2e.py --allow-shared
cd ../e2e
E2E_BASE_URL="https://<your-staging-app>.vercel.app" E2E_BROWSER_CHANNEL=chrome npx playwright test
```
