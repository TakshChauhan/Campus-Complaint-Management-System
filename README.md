# Campus Complaint Management System (CCMS)

CCMS is our B.Tech Software Engineering course project (IT314) at DAU (formerly DA-IICT).

On campus, students often report issues such as Wi-Fi problems, water supply, hostel maintenance and library facilities through different channels. It becomes difficult to know whom to contact, whether someone has already reported the issue and what its current status is.

We built CCMS to bring this process into one platform where students can raise and track complaints, staff can work on issues within their department, and administrators can monitor the overall complaint resolution process.

## Current progress

<<<<<<< HEAD
**Sprint 5 is in progress (2 December 2026).** The features below reflect the integrated source code on `main` as of commit `d7e3f47`. Work that is still open in pull requests or proposed patches is listed separately below and is not claimed as shipped on `main`.

- **Student:** Register using an allowed university email (`dau.ac.in` / `daiict.ac.in`), verify the account, log in with per-tab session isolation, edit profile display name (`PATCH /api/v1/users/me`), raise complaints, get department and duplicate suggestions, track status history, reopen resolved complaints when eligible, declare hostel residence and browse permitted public feeds.
- **Staff:** View and search complaints in the assigned department (`GET /api/v1/staff/complaints`), update complaint status with remarks, view complaint details and edit own profile name. Hostel staff can handle complaints and verify residence declarations within their assigned hostels.
- **Admin:** View complaint counts and resolution metrics, search complaints across departments (`GET /api/v1/admin/complaints`), manage staff–hostel assignments and identify hostels that have open complaints but no assigned staff.
=======
**Sprint 5 (30 November 2026).** This tree is `main` (`6433c80`) plus our own final changes: the CCMS-01/02 session-isolation fix, the staff/admin redesign, profile editing, complaint search, and HMC group visibility for the hostel feed. Team members' open Sprint 5 PRs are **not** included; they are listed under "Sprint 5 work under review" and will be merged separately. How the changes are split into PRs is in [`patches/README.md`](patches/README.md).

- **Student:** Register using a university email, verify the account, log in, raise complaints, get department and duplicate suggestions, track status history, reopen resolved complaints when eligible, declare hostel residence and browse permitted public feeds.
- **HMC member (committee account):** Sees Hostel complaints of its own wing pair and floor (including private ones), updates their status, and escalates them with a reason to Hostel staff when it cannot resolve them. There is no automatic escalation.
- **Staff:** Search and filter complaints in the assigned department (reference, text, location, status, hostel, date range, sort) and update status with remarks. Hostel staff work only within their assigned hostels and verify residence declarations.
- **Admin:** Overview metrics, search every complaint (including by student), manage staff–hostel assignments and see hostels with open complaints but no assigned staff.
- **Everyone:** Edit their own name on the Profile page; email, role and department stay read-only.
>>>>>>> origin/main

### Features we have implemented

| Feature | Description |
| --- | --- |
| Authentication | Email verification, password-based login, JWT authentication, per-tab `sessionStorage` session isolation (`#138`), Gmail API delivery option (`#127`) and optional Google Sign-In |
| Complaint lifecycle | Submitted, in progress, resolved and reopened states with validated transitions and status history |
| Department suggestion | Keyword-based recommendation; the student makes the final choice |
| Duplicate detection | TF-IDF and cosine similarity to suggest similar existing complaints before submission |
| Hostel locations | Structured hostel, wing and floor information, with student residence verification |
| Privacy and access control | Role-based and hostel-scoped permissions, private complaints and controlled public feed visibility |
| Campus feed | Browse published complaints with department, status and location-related filters as permitted |
| Profile & search | Authenticated self-only name editing (`PATCH /api/v1/users/me`) and staff/admin complaint search (`#139`) |
| Admin dashboard | Complaint statistics, resolution metrics, staff–hostel assignments and coverage gaps |
| Complaint search | Server-side search and filters for staff (scoped to department and hostels) and admins (all complaints) |
| HMC group feed | A verified resident sees hostel complaints only from their own HMC group (wing pair on their floor) |
| HMC complaint handling | Hostel complaints go first to the HMC member of their wing pair (committee account); HMC resolves or escalates to Hostel staff |
| Staff sign-up | Staff and HMC members create their own account on the Staff tab of the sign-up page with a code from the admin; HMC members pick hostel, wing pair and floor |
| Profile editing | `PATCH /api/v1/users/me` changes only the user's own name |
| Session isolation | Each browser tab keeps its own account; cross-tab sign-in, sign-out and expiry are handled safely (CCMS-01/02) |

A student can still submit a complaint even if a duplicate suggestion is shown. The system does not automatically merge complaints or treat a similarity score as proof that two issues are the same.

## Sprint-wise development

| Sprint | Main work |
| --- | --- |
| Sprint 1 | Project requirements, user stories, initial UML diagrams, database setup, authentication and student complaint submission |
| Sprint 2 | Email verification, staff complaint handling, status history, reopening rules and the foundation for duplicate detection and analytics |
| Sprint 3 | Hostel location hierarchy, residence verification, hostel-aware public feeds and duplicate matching; remaining Sprint 2 work was also integrated |
| Sprint 4 | Hostel-scoped staff access, staff assignment, admin coverage gaps, feed improvements, duplicate detector evaluation and user documentation |
| Sprint 5 | Database migrations for comments, feedback and password resets, deployment preparation, integration, testing and final documentation |

Some planned tasks were completed in later sprints. See the [sprint planning documents](docs/sprint-planning/) for detailed backlogs, delivered work and review notes.

### Sprint 5 work under review

<<<<<<< HEAD
The following features and deliverables are currently in open pull requests or proposed patches and are **not yet merged into `main`**:

- Complaint comments: backend [#115](../../pull/115) and frontend [#123](../../pull/123).
- Resolution feedback: student UI [#119](../../pull/119) and admin rating summary [#116](../../pull/116); the student feedback API (proposed Patch 07) still needs to be integrated.
=======
The following team PRs are open and are **not** part of this tree. Each will be reviewed and merged on its own; [`docs/integration/PENDING_TEAM_PRS.md`](docs/integration/PENDING_TEAM_PRS.md) explains how each one fits with the changes here.

- Complaint comments: backend [#115](../../pull/115) and frontend [#123](../../pull/123).
- Resolution feedback: student UI [#119](../../pull/119) and admin rating summary [#116](../../pull/116). The student feedback API they need is proposed separately as `patches/07-proposed-feedback-backend.diff` for review.
>>>>>>> origin/main
- Forgot, reset and change password: [#117](../../pull/117).
- Complaint rejection backend (`S5-03` handover): [#144](../../pull/144) (frontend UI tracked separately).
- Frontend workspace layout, profile editing and search integration (`Patch 03`): [#140](../../pull/140).
- Privacy & 9-role regression tests (`S5-07`): [#146](../../pull/146).
- System and object design diagrams: [#109](../../pull/109).
- User manual updates: [#118](../../pull/118) and [#125](../../pull/125).
<<<<<<< HEAD
- Playwright GUI tests, final coverage/mutation/UAT reports and demo script: [#121](../../pull/121), [#124](../../pull/124), [#122](../../pull/122), [#141](../../pull/141), [#142](../../pull/142), [#143](../../pull/143) and [#145](../../pull/145).
=======
- Playwright GUI tests: [#121](../../pull/121) and [#124](../../pull/124).
- Locust performance tests and reliability report: [#122](../../pull/122).
- Staff **Reject** action (S5-03/S5-04): not started in any PR yet.
>>>>>>> origin/main

The database schema for comments, feedback and password reset tokens was added in [#110](../../pull/110). Having these tables does not mean the complete user-facing features are available yet.

Final release change: the student hostel feed now shows only the student's own **HMC group** (wing pair on their floor) instead of the whole hostel. See [`docs/HMC_GROUP_POLICY.md`](docs/HMC_GROUP_POLICY.md).

## Technology stack

| Part | Technology |
| --- | --- |
| Frontend | React, TypeScript, Vite, CSS |
| Backend | Python, FastAPI, Pydantic |
| Database | PostgreSQL (Supabase), SQLite for local development |
| ORM and migrations | SQLAlchemy, Alembic, Psycopg 3 |
| Authentication | JWT, bcrypt, Google OAuth 2.0 / OpenID Connect |
| Email | Resend, Gmail API, or SMTP |
| Text similarity | scikit-learn, TF-IDF, cosine similarity |
| Testing | pytest, Vitest, React Testing Library |
| Deployment | Vercel (frontend), Render (backend), Supabase (database) |
| Version control and CI | GitHub, GitHub Actions |

## How the system works

```text
Student / Staff / Admin
          |
          v
    React frontend
          | HTTP / JSON
          v
     FastAPI backend
          |
    Services and access checks
          |
    SQLAlchemy / PostgreSQL
```

The frontend communicates with the backend through REST APIs. The backend handles validation, authentication, permissions, complaint processing and database access. Email delivery and Google authentication are handled through their respective services.

## Duplicate detection

We use TF-IDF to represent complaint titles and descriptions as vectors and cosine similarity to find related complaints. The current threshold is `0.375`. The candidate complaints are filtered according to the student's access permissions before matching.

We evaluated the approach on labelled complaint pairs and a separate hold-out dataset. The method has limitations, especially when the same issue is described using very different words. Our department suggestion is keyword-based, not a trained classification model.

See the [ML documentation](ml/README.md) for the dataset, evaluation method, results and limitations.

## Repository structure

```text
Campus-Complaint-Management-System/
├── backend/           API, services, database models, migrations and tests
├── frontend/          React application, API clients and tests
├── ml/                Complaint datasets and evaluation scripts
├── docs/              API contract, sprint details, UML and user manual
├── Documents/         Requirements, stakeholder analysis and user stories
├── .github/workflows/ CI and deployment recording
├── CONTRIBUTING.md
└── README.md
```

## Running locally

### Prerequisites

- Python 3.12
- Node.js 20.19+ (`Node.js 22` in GitHub Frontend CI) and npm
- Git
- PostgreSQL is optional for local development; the example backend configuration uses SQLite.

Clone the repository:

```bash
git clone https://github.com/TakshChauhan/Campus-Complaint-Management-System.git
cd Campus-Complaint-Management-System
```

### 1. Backend

```bash
cd backend
python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
cp .env.example .env
```

On Windows PowerShell, use `py -3.12 -m venv .venv`, `.\.venv\Scripts\Activate.ps1` and `Copy-Item .env.example .env` instead.

Review `backend/.env` before starting. The default email provider requires configuration. For real email verification, configure Resend (`RESEND_API_KEY`) with a verified sending domain, Gmail API (`GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN`), or SMTP. For local email testing, SMTP with Mailpit is an option. Keep Google Sign-In disabled unless the OAuth credentials and callback URL are configured.

```bash
python -m alembic upgrade head
python -m app.scripts.seed_departments
python -m uvicorn app.main:app --reload --port 8000
```

To provision staff, administrator, or verified student accounts without manual DB edits, use the idempotent provisioning CLI (merged in [#114](../../pull/114), reading `CCMS_NEW_USER_PASSWORD` or prompting interactively). For local development only, the optional `python -m app.scripts.seed_dev_users` command creates demo accounts when `ALLOW_DEMO_SEEDING=true`. Never enable demo seeding in production.

```bash
python -m app.scripts.create_staff_user --help
```

Hostel structure and HMC groups (needed for residences and the hostel feed). Both commands are dry runs unless you add `--apply`:

```bash
python scripts/import_hostel_structure.py app/scripts/data/dau_hostels.csv --apply   # type APPLY when asked
python scripts/init_hmc_groups.py --apply                                            # 23 groups, 46 wing-floor mappings
```

`init_hmc_groups.py` never overwrites an existing mapping and never verifies residences. Staff and HMC members can sign up themselves: the admin generates a code on **Staff & Hostel Management → Staff sign-up codes** and shares it; people choose the **Staff** tab on the sign-up page. HMC members pick hostel, wing pair and floor and are linked to that wing pair at once; Hostel staff get their hostels from the admin. Accounts can still be created with `python -m app.scripts.create_staff_user` (see `docs/HMC_GROUP_POLICY.md` §7 and `docs/API_CONTRACT.md` §7.24). See [`docs/HMC_GROUP_POLICY.md`](docs/HMC_GROUP_POLICY.md) for the visibility rule and the deployment steps.

### 2. Frontend

Open another terminal from the repository root:

```bash
cd frontend
npm ci
cp .env.example .env
npm run dev
```

Check that `frontend/.env` contains:

```dotenv
VITE_API_BASE_URL=http://localhost:8000
VITE_GOOGLE_AUTH_ENABLED=false
VITE_ALLOWED_EMAIL_DOMAINS=dau.ac.in,daiict.ac.in
```

Make sure the frontend origin is included in the backend's `CORS_ORIGINS`.

| Service | Local URL |
| --- | --- |
| Frontend | http://localhost:5173 |
| Backend | http://localhost:8000 |
| API documentation | http://localhost:8000/docs |
| Health check | http://localhost:8000/health |
| Database readiness | http://localhost:8000/health/ready |

Never commit real `.env` files, API keys, OAuth secrets or database credentials.

## Testing

Backend tests:

```bash
cd backend
source .venv/bin/activate
python -m pytest -q
```

Frontend tests and build:

```bash
cd frontend
npm ci
npm test -- --run
npm run build
```

Verified CI results on `main` (`d7e3f47` / `70da29b`):
- **Backend (`pytest -q`, SQLite):** 938 passed, 8 skipped (the 8 skips are PostgreSQL-only migration and concurrency checks), plus `pip-audit` with zero known vulnerabilities.
- **Backend PostgreSQL (`python scripts/test_migration_flow.py` + `pytest -k postgresql`):** 20 passed, including all 5 S4-08 concurrency tests (0 skipped).
- **Frontend (`npm test -- --run` & `npm run build`):** 19 test files / 211 tests passed, with TypeScript check (`tsc`) and Vite production build succeeding.

<<<<<<< HEAD
Our integrated tests cover authentication, complaint lifecycle, access control, public feed privacy, hostel assignments, profile name updates and complaint search. Sprint 5 privacy, GUI, coverage, mutation, load and feature PR suites are tracked under review in their respective pull requests.

## Screenshots

Reference UI screenshots for the integrated Sprint 4 baseline are documented in the [user manual](docs/user-manual.md) (`docs/user-manual/images/`), including [sign-in](docs/user-manual/images/01-sign-in.jpg), [student dashboard](docs/user-manual/images/02-student-dashboard.jpg), [staff dashboard](docs/user-manual/images/09-staff-dashboard.jpg) and [admin dashboard](docs/user-manual/images/14-admin-dashboard.jpg). Updated Sprint 5 screenshots are tracked alongside the manual updates in [#118](../../pull/118) and [#125](../../pull/125).
=======
Browser tests (Playwright, on a disposable local SQLite stack that never touches Render or Supabase):

```bash
cd e2e/session && npm ci && npx playwright test                                         # session isolation, search, profile, sidebar, HMC feed, responsive
E2E_TOKEN_MINUTES=1 npx playwright test tests/expiry.spec.ts                             # token expiry (about 1.5 min)
```

The GUI suite from #121 and the load tests from #122 arrive with those PRs. The results of our run on this tree are in [`verification/`](verification/).
>>>>>>> origin/main

## Deployment

We are using Vercel for the frontend, Render for the backend and Supabase for PostgreSQL.

- [Frontend deployment](https://campus-complaint-management-system-gamma.vercel.app/login) (verified HTTP `200` on 2 December 2026)
- [Staging API health](https://ccms-staging-api.onrender.com/health) & [readiness check](https://ccms-staging-api.onrender.com/health/ready) (verified HTTP `200`, `"database": "operational"` on 2 December 2026 after Render wake-up)

These are staging deployment links; the live instance may lag behind open Sprint 5 pull requests until final integration and release tagging.

## Known limitations

- **Staging cold starts:** Render's free-tier staging service may take 30–60 seconds to respond to the first request after idle periods.
- **Unmerged Sprint 5 features:** Comments, resolution feedback, password recovery, complaint rejection and updated UI layouts remain under review in open pull requests and are not enabled on `main` until merged.
- **ML and recommendation bounds:** Department suggestion uses deterministic keyword matching (not a trained classifier), and TF-IDF duplicate detection (`0.375` threshold) is strictly advisory and may miss lexically dissimilar duplicates.
- **External delivery providers:** Real verification emails and Google Sign-In require valid runtime environment credentials (`RESEND_API_KEY` or Gmail OAuth tokens, and Google OAuth client secrets).

## Project documents

- [Requirements, epics, stakeholder analysis and user stories](Documents/)
- [UML diagrams](docs/architecture/uml/)
- [Sprint 2](docs/sprint-planning/sprint2.md), [Sprint 3](docs/sprint-planning/sprint3.md) and [Sprint 4](docs/sprint-planning/sprint4.md)
- [API contract](docs/API_CONTRACT.md)
- [HMC group visibility policy](docs/HMC_GROUP_POLICY.md)
- [User manual](docs/user-manual.md)
- [ML evaluation](ml/README.md)
- [Contribution and Git workflow](CONTRIBUTING.md)

## Team and contributions

We divided work across backend, frontend, database, ML, testing and documentation. Team members develop on separate branches and submit pull requests for review and integration.

Our initial Sprint 1 contributions are recorded in PRs [#9](../../pull/9), [#11](../../pull/11), [#12](../../pull/12), [#14](../../pull/14), [#15](../../pull/15), [#16](../../pull/16), [#17](../../pull/17), [#18](../../pull/18) and [#20](../../pull/20). The integration PRs are [#19](../../pull/19), [#21](../../pull/21), [#23](../../pull/23) and [#24](../../pull/24). Later contributions and task handovers are recorded in the sprint documents and the [pull request history](../../pulls?q=is%3Apr).

We use GitHub for version control and code reviews, and Slack for team communication. Individual contributions for the final evaluation will be based on the actual work delivered and supporting evidence, not just the original task assignments.

## Pending work and future scope

Our immediate focus is to complete Sprint 5 integration, testing, final design documents and deployment verification.

Possible future improvements include linking related complaints into common incidents, prioritising issues based on impact and waiting time, recurring-problem detection and proactive notifications. These are proposed features, not part of the currently integrated application.

---

Developed as part of IT314 – Software Engineering, DAU, Autumn 2026.
