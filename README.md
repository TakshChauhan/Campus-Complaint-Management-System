# Campus Complaint Management System (CCMS)

CCMS is our B.Tech Software Engineering course project (IT314) at DAU (formerly DA-IICT).

On campus, students often report issues such as Wi-Fi problems, water supply, hostel maintenance and library facilities through different channels. It becomes difficult to know whom to contact, whether someone has already reported the issue and what its current status is.

We built CCMS to bring this process into one platform where students can raise and track complaints, staff can work on issues within their department, and administrators can monitor the overall complaint resolution process.

## Current progress

**Academic evaluation completed; post-viva stabilization (8 December 2026).** The features below reflect the integrated source code at `faf9f6b`. Maintenance PRs #182–194 are merged. The application is awaiting final deployed-environment verification, not a certified production release. See the [maintenance changelog and release checklist](docs/maintenance/2026-12-08.md).

- **Student:** Register using an allowed university email (`dau.ac.in` / `daiict.ac.in`), verify the account, log in with synchronized browser sessions, edit profile display name (`PATCH /api/v1/users/me`), raise complaints, get department and duplicate suggestions, track status history, reopen resolved complaints when eligible, declare hostel residence and browse permitted public feeds.
- **Staff:** View and search complaints in the assigned department (`GET /api/v1/staff/complaints`), update complaint status with remarks, view complaint details and edit own profile name. Hostel staff can handle complaints and verify residence declarations within their assigned hostels.
- **HMC:** View complaints assigned to the member's HMC groups, update eligible complaint statuses and manually escalate to Hostel staff with a reason.
- **Admin:** View complaint counts and resolution metrics, search complaints across departments (`GET /api/v1/admin/complaints`), manage staff–hostel assignments and identify hostels that have open complaints but no assigned staff.

### Features we have implemented

| Feature | Description |
| --- | --- |
| Authentication | Password-confirmed email verification, password login and recovery, JWT authentication, synchronized cross-tab sessions, configurable email delivery and optional Google Sign-In |
| Complaint lifecycle | Submitted, in progress, resolved, reopened and rejected states with validated transitions and status history |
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
| Session isolation | One current account per browser profile; each tab binds requests to its adopted token and synchronizes sign-in, sign-out and expiry (CCMS-01/02) |
| Comments and feedback | Private student/staff complaint comments, owner feedback on resolved complaints and admin rating metrics |
| Password recovery | Single-use email reset links, password change and per-account concurrency protection |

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

### Final integration and maintenance

Sprint 5 features include complaint comments, resolution feedback, password recovery, HMC routing, Staff/HMC self-signup and the updated dashboard layouts. Academic sprint records remain in the repository as historical evidence.

Post-viva maintenance addressed complaint integrity, account takeover, IP-based rate limiting, password and verification concurrency, login startup handling, sticky headers, signup loading, route-based code splitting, duplicate dashboard requests and read deadlines.

The student hostel feed shows only the student's own **HMC group** (wing pair on their floor) instead of the whole hostel. See [HMC group policy](docs/HMC_GROUP_POLICY.md).

For per-PR evidence and remaining checks, see the [maintenance record](docs/maintenance/2026-12-08.md).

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
Student / Staff / HMC / Admin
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

### Latest maintenance verification

PR #193 Backend CI and PR #194 Frontend CI passed. Frontend CI also passed on the integrated commit `faf9f6b`. The backend push workflow for `de14bd6` was still running at the documentation checkpoint; consult [GitHub Actions](../../actions) for the final result.

The earlier security and performance PRs contain reported test totals and measurements; see the [maintenance record](docs/maintenance/2026-12-08.md). These historical counts are not a new full-suite run on the integrated revision.

Automated checks cover authentication, complaint lifecycle, role and hostel access, public feed privacy, comments, feedback, password and verification races, and frontend loading behaviour. PostgreSQL concurrency tests require a disposable PostgreSQL database; never point them at Supabase production.

## Screenshots

Reference UI screenshots for the integrated Sprint 4 baseline are documented in the [user manual](docs/user-manual.md) (`docs/user-manual/images/`), including [sign-in](docs/user-manual/images/01-sign-in.jpg), [student dashboard](docs/user-manual/images/02-student-dashboard.jpg), [staff dashboard](docs/user-manual/images/09-staff-dashboard.jpg) and [admin dashboard](docs/user-manual/images/14-admin-dashboard.jpg). Screenshots are historical references and may not reflect every post-viva UI change.

Browser tests (Playwright, on a disposable local SQLite stack that never touches Render or Supabase):

```bash
cd e2e/session && npm ci && npx playwright test                                         # session isolation, search, profile, sidebar, HMC feed, responsive
E2E_TOKEN_MINUTES=1 npx playwright test tests/expiry.spec.ts                             # token expiry (about 1.5 min)
```

The repository also contains Playwright GUI tests in `e2e/` and load-test tooling in `perf/`. Run these only against disposable local or authorized staging environments. Prior evidence in [`verification/`](verification/) is historical; it does not establish the results of the latest deployed revision.

## Deployment

We are using Vercel for the frontend, Render for the backend and Supabase for PostgreSQL.

- [Reported live frontend](https://campus-complaint-management-system-ashen.vercel.app/login)
- [Earlier staging frontend](https://campus-complaint-management-system-gamma.vercel.app/login)
- [Staging API health](https://ccms-staging-api.onrender.com/health) and [readiness](https://ccms-staging-api.onrender.com/health/ready)

These URLs are recorded deployment references, not a fresh availability or commit verification. Check the Render and Vercel deployment dashboards against the intended release revision. Coordinate the frontend and backend deployment because email verification now requires both token and password. The backend health response reports the Render Git commit when available. Vercel's CSP permits the recorded staging API origin; update the policy if the API origin changes and verify Google OAuth after deploying.

Do not treat a green CI run as confirmation that the correct version is deployed.

## Known limitations

- **Staging cold starts:** Render's free-tier staging service may take 30–60 seconds to respond to the first request after idle periods.
- **Deployment and browser verification:** Real-account workflows, Safari/mobile compatibility, production latency and the trusted proxy boundary still require environment-specific verification.
- **Historical account security:** Accounts potentially affected before CCMS-09 need review and owner-led recovery; see the [remediation guide](docs/security/CCMS-09-preregistration-takeover.md).
- **Rate limiting and request deadlines:** Rate limits are process-local. Default GET deadlines and authentication deadlines are 75 seconds; this is a failure bound, not a latency target. Mutation requests are not automatically replayed.
- **ML and recommendation bounds:** Department suggestion uses deterministic keyword matching (not a trained classifier), and TF-IDF duplicate detection (`0.375` threshold) is strictly advisory and may miss lexically dissimilar duplicates.
- **External delivery providers:** Real verification emails and Google Sign-In require valid runtime environment credentials (`RESEND_API_KEY` or Gmail OAuth tokens, and Google OAuth client secrets).

## Project documents

- [Requirements, epics, stakeholder analysis and user stories](Documents/)
- [UML diagrams](docs/architecture/uml/)
- [Sprint 2](docs/sprint-planning/sprint2.md), [Sprint 3](docs/sprint-planning/sprint3.md) and [Sprint 4](docs/sprint-planning/sprint4.md)
- [API contract](docs/API_CONTRACT.md)
- [HMC group visibility policy](docs/HMC_GROUP_POLICY.md)
- [User manual](docs/user-manual.md)
- [Post-viva maintenance and release checklist](docs/maintenance/2026-12-08.md)
- [CCMS-09 security remediation](docs/security/CCMS-09-preregistration-takeover.md)
- [ML evaluation](ml/README.md)
- [Contribution and Git workflow](CONTRIBUTING.md)

## Team and contributions

We divided work across backend, frontend, database, ML, testing and documentation. Team members develop on separate branches and submit pull requests for review and integration.

Our initial Sprint 1 contributions are recorded in PRs [#9](../../pull/9), [#11](../../pull/11), [#12](../../pull/12), [#14](../../pull/14), [#15](../../pull/15), [#16](../../pull/16), [#17](../../pull/17), [#18](../../pull/18) and [#20](../../pull/20). The integration PRs are [#19](../../pull/19), [#21](../../pull/21), [#23](../../pull/23) and [#24](../../pull/24). Later contributions and task handovers are recorded in the sprint documents and the [pull request history](../../pulls?q=is%3Apr).

We use GitHub for version control and code reviews, and Slack for team communication. Individual contributions for the academic evaluation are documented in the original sprint records and supporting evidence.

## Pending work and future scope

Our immediate focus is final deployment verification, authorized end-to-end testing and closing the maintenance release checklist. Further changes should address demonstrated defects rather than speculative optimizations.

Possible future improvements include linking related complaints into common incidents, prioritising issues based on impact and waiting time, recurring-problem detection and proactive notifications. These are proposed features, not part of the currently integrated application.

---

Developed as part of IT314 – Software Engineering, DAU, Autumn 2026.
