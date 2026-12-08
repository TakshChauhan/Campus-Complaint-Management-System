<p align="center">
  <img src="docs/branding/ccms-logo.svg" alt="CCMS: Report. Resolve. Improve." width="360">
</p>

# Campus Complaint Management System (CCMS)

A full-stack campus grievance management portal developed for Dhirubhai Ambani University (DAU, formerly DA-IICT) as part of IT314 — Software Engineering, Autumn 2026.

CCMS gives students a single place to report and track campus issues, helps staff and Hostel Management Committee (HMC) members resolve complaints within their assigned scope, and gives administrators an overview of complaint resolution and hostel coverage.

[Open CCMS](https://campus-complaint-management-system-ashen.vercel.app/) · [User manual](docs/user-manual.md) · [API contract](docs/API_CONTRACT.md) · [Maintenance record](docs/maintenance/2026-12-08.md)

[![Backend CI](https://github.com/TakshChauhan/Campus-Complaint-Management-System/actions/workflows/backend-ci.yml/badge.svg?branch=main)](https://github.com/TakshChauhan/Campus-Complaint-Management-System/actions/workflows/backend-ci.yml)
[![Frontend CI](https://github.com/TakshChauhan/Campus-Complaint-Management-System/actions/workflows/frontend-ci.yml/badge.svg?branch=main)](https://github.com/TakshChauhan/Campus-Complaint-Management-System/actions/workflows/frontend-ci.yml)

**Project status:** Academic evaluation completed; post-viva maintenance integrated through PR #196 (9 December 2026, IST). The application is deployed on Vercel and Render with Supabase PostgreSQL. Final real-account, browser and deployment security verification is tracked separately from the automated tests.

## Features

| Student | Staff | HMC | Administrator |
| --- | --- | --- | --- |
| University email registration and verification | Department-scoped complaint queue | Group-scoped complaint queue | Complaint search across departments |
| Raise and track complaints | Search and filter complaints | Update eligible complaint statuses | Status and resolution-time analytics |
| Similar complaint and department suggestions | Status updates with remarks | Escalate to Hostel staff with a reason | Feedback rating summary |
| Private complaints and permitted campus feeds | Complaint comments | Group membership linked to hostel wing pair and floor | Staff–hostel assignments and HMC membership management |
| Residence declaration, eligible reopening and resolution feedback | Hostel-scoped residence verification | View assigned complaints, including private ones | Signup codes and hostel coverage gaps |

### Shared capabilities

- Password login, password-confirmed email verification, email recovery, password change and optional Google Sign-In/account linking.
- Role-based authorization enforced by the API, scoped complaint access and synchronized browser sessions (one account per browser profile).
- Validated complaint status transitions, status history and eligibility checks for deletion and reopening.
- Staff/HMC self-registration using administrator-issued signup codes.
- Route-level code splitting, stable dashboard scrolling, login startup guidance, request deadlines and retry controls.
- Frontend security headers, deployment commit visibility and PostgreSQL transaction protection for critical operations.

Hostel complaints route to the appropriate HMC group when an eligible active member is available; otherwise they go to Hostel staff. HMC can resolve or manually escalate eligible complaints. Hostel feed visibility is restricted to a verified resident's own HMC group. See the [HMC group policy](docs/HMC_GROUP_POLICY.md).

## Architecture

CCMS is a layered backend with a separately deployed single-page frontend. The business rules and authorization checks live on the server; the frontend route guards provide navigation convenience rather than an independent security boundary.

```mermaid
flowchart TD
    U["Student / Staff / HMC / Admin"] --> F["React + TypeScript · Vercel"]
    F -->|"HTTPS / JSON / JWT"| A["FastAPI routers · Render"]
    A --> D["Validation and authorization"]
    D --> S["Business services"]
    S --> R["SQLAlchemy models and repositories"]
    R --> P[("PostgreSQL · Supabase")]
    S --> M["TF-IDF / cosine similarity"]
    S --> E["Email delivery"]
    S --> G["Google OAuth"]
    C["Alembic migrations"] --> P
```

The duplicate detector runs inside the backend, not as a separate ML service. PostgreSQL is used in hosted environments; SQLite is supported for local development. See the [architecture documents](docs/architecture/) for the original academic design and UML diagrams, which may predate maintenance changes.

### Technology stack

| Layer | Technologies |
| --- | --- |
| Frontend | React, TypeScript, Vite, CSS |
| Backend | Python, FastAPI, Pydantic |
| Database | PostgreSQL, Supabase, SQLite |
| Persistence | SQLAlchemy, Alembic, Psycopg 3 |
| Authentication | JWT, bcrypt, Google OAuth 2.0 / OpenID Connect |
| Email | Resend, Gmail API or SMTP |
| Similarity | scikit-learn, TF-IDF, cosine similarity |
| Testing | pytest, Vitest, React Testing Library, Playwright |
| Hosting and CI | Vercel, Render, Supabase, GitHub Actions |

## Complaint handling and duplicate detection

The standard lifecycle is Submitted → In progress → Resolved. Eligible resolved complaints can be reopened by their owner within seven days, up to two times. Rejection is terminal. The service validates transitions and writes status history atomically.

Department suggestions use a keyword-based heuristic. Duplicate detection compares complaint titles and descriptions using TF-IDF and cosine similarity (threshold `0.375`), with candidate selection constrained by the student's access permissions. Suggestions are advisory: students may still submit a new complaint. The system does not automatically merge complaints or guarantee that different descriptions of the same issue will match.

See [ML evaluation and limitations](ml/README.md).

## Screenshots

The following are reference screenshots from the academic project. They may not reflect every maintenance UI change.

| Sign in | Student dashboard |
| --- | --- |
| ![Sign-in page](docs/user-manual/images/01-sign-in.jpg) | ![Student dashboard](docs/user-manual/images/02-student-dashboard.jpg) |
| **Staff dashboard** | **Admin dashboard** |
| ![Staff dashboard](docs/user-manual/images/09-staff-dashboard.jpg) | ![Admin dashboard](docs/user-manual/images/14-admin-dashboard.jpg) |

More workflows are documented in the [user manual](docs/user-manual.md).

## Repository structure

```text
Campus-Complaint-Management-System/
├── backend/          FastAPI, services, models, Alembic and pytest
├── frontend/         React pages, layouts, API clients and Vitest
├── ml/               Datasets, similarity evaluation and scripts
├── e2e/              Playwright browser and session tests
├── perf/             Load-test tooling
├── docs/             API contract, architecture, QA and maintenance
├── Documents/        Requirements, user stories and course deliverables
├── .github/workflows/ GitHub Actions and deployment recording
└── CONTRIBUTING.md
```

## Getting started

### Prerequisites

Python 3.12, Node.js 20.19+ (Node 22 in CI), npm and Git. PostgreSQL is optional for local development.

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

On Windows PowerShell use `py -3.12 -m venv .venv`, `.\.venv\Scripts\Activate.ps1` and `Copy-Item .env.example .env`.

Review the local `.env` before starting. The default database is SQLite. Set up an actual email sender for verification/recovery testing (Resend with a verified sender, Gmail API, or SMTP such as local Mailpit). Keep Google sign-in disabled unless OAuth credentials and callback URLs are configured. See [backend configuration](backend/.env.example).

```bash
python -m alembic upgrade head
python -m app.scripts.seed_departments
python -m uvicorn app.main:app --reload --port 8000
```

To initialize the local hostel hierarchy and HMC groups:

```bash
python scripts/import_hostel_structure.py app/scripts/data/dau_hostels.csv --apply
python scripts/init_hmc_groups.py --apply
```

Both commands default to a dry run without `--apply`. Confirm the hostel import when prompted. The HMC initializer does not overwrite existing mappings or verify student residences.

For authorized local account provisioning, run `python -m app.scripts.create_staff_user --help`. Optional demo seeding (`python -m app.scripts.seed_dev_users`) requires `ALLOW_DEMO_SEEDING=true` and must never be enabled in production.

### 2. Frontend

In another terminal from the repository root:

```bash
cd frontend
npm ci
cp .env.example .env
npm run dev
```

Example local frontend environment:

```dotenv
VITE_API_BASE_URL=http://localhost:8000
VITE_GOOGLE_AUTH_ENABLED=false
VITE_ALLOWED_EMAIL_DOMAINS=dau.ac.in,daiict.ac.in
```

Ensure the frontend origin is included in the backend's `CORS_ORIGINS`.

| Service | URL |
| --- | --- |
| Frontend | http://localhost:5173 |
| Backend | http://localhost:8000 |
| API documentation | http://localhost:8000/docs |
| Liveness | http://localhost:8000/health |
| Database readiness | http://localhost:8000/health/ready |

Never commit real environment files, credentials, access tokens or personal data.

## Testing and quality

The final maintenance PR [#196](../../pull/196), head `7695deb`, passed the following automated checks:

| Check | Result |
| --- | --- |
| [Backend test suite and dependency audit](../../actions/runs/48163049424) | 1,280 passed, 26 skipped; no known vulnerabilities reported by pip-audit |
| [PostgreSQL migration and race-condition suite](../../actions/runs/48163049424) | Migration flow passed; 38 selected tests passed |
| [Frontend tests and production build](../../actions/runs/48163049457) | 362 tests in 32 files passed; TypeScript and Vite build passed |

The backend skips include tests that need PostgreSQL; the separate PostgreSQL job uses a disposable database. These are results of the specified CI runs, not live application test results. See [Actions](../../actions) for current status.

Run the local suites:

```bash
# From the repository root
cd backend
source .venv/bin/activate
python -m pytest -q

# In another terminal from the repository root
cd frontend
npm ci
npm test -- --run
npm run build
```

For browser tests and load testing, follow [GUI tests](e2e/README.md), [session tests](e2e/session/README.md) and [performance tests](perf/README.md). Use a disposable database or authorized staging instance, never production accounts or production data.

## Deployment

| Component | Service |
| --- | --- |
| Frontend | [Vercel application](https://campus-complaint-management-system-ashen.vercel.app/) |
| Backend | [Render health](https://ccms-staging-api.onrender.com/health) · [Readiness](https://ccms-staging-api.onrender.com/health/ready) |
| Database | Supabase PostgreSQL |

The backend applies Alembic migrations at startup. `/health` reports database status and the deployed Git commit when Render supplies it. Keep the frontend and backend API versions compatible. The frontend Content Security Policy allows requests to the recorded API origin; update it if the API host changes.

Post-viva changes include security and concurrency fixes, signup-query optimization, route splitting and request deduplication. The initial JavaScript bundle decreased from 340.10 kB to 191.83 kB in the build comparison reported by [#191](../../pull/191). See the [maintenance record](docs/maintenance/2026-12-08.md) for measurement scope and release checks.

## Limitations and future scope

- Render cold starts and external email/OAuth availability depend on hosting and provider configuration. The 75-second request deadline is a failure bound, not a latency guarantee.
- Duplicate and department suggestions are advisory; they do not replace human judgment.
- Rate limiting is process-local. The deployed proxy boundary, headers, real-account workflows and Safari/mobile behaviour require environment-specific verification.
- Historical accounts potentially affected before the email-verification security fix require owner-led review and recovery; see the [remediation guide](docs/security/CCMS-09-preregistration-takeover.md).
- Potential extensions include moderation tooling, expanded residence administration, hostel-wise analytics, related-complaint grouping and proactive notifications. These are not claimed as implemented.

## Documentation

| Resource | Link |
| --- | --- |
| Requirements, stakeholders and user stories | [Documents](Documents/) |
| Sprint development records | [Sprint planning](docs/sprint-planning/) |
| System design, package design and UML | [Architecture](docs/architecture/) |
| REST API specification | [API contract](docs/API_CONTRACT.md) |
| Hostel/HMC policy | [HMC group policy](docs/HMC_GROUP_POLICY.md) |
| Application walkthrough | [User manual](docs/user-manual.md) |
| Similarity evaluation | [ML documentation](ml/README.md) |
| Post-viva changes and release verification | [Maintenance record](docs/maintenance/2026-12-08.md) |
| Git workflow and contribution guidelines | [Contributing](CONTRIBUTING.md) |

## Team and contributions

Developed collaboratively as a B.Tech Software Engineering project at DAU. The team divided work across backend, frontend, database, machine learning, testing and documentation. Contributions and reviews are recorded in the [GitHub pull request history](../../pulls?q=is%3Apr) and original [sprint records](docs/sprint-planning/), rather than inferred from the current file ownership.

---

IT314 — Software Engineering · DAU · Autumn 2026
