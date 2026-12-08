# Contributing to CCMS

CCMS was developed as a B.Tech Software Engineering project (IT314) at DAU, Autumn 2026. The academic evaluation is complete. New contributions should focus on confirmed defects, security, reliability, documentation and agreed improvements.

Keep changes small, reviewable, tested and attributable to their authors. Historical sprint branches and reports remain part of the academic record.

## 1. Getting started

Read the [README](README.md) for local setup and the [documentation index](docs/README.md) for the system design and API. Use your own GitHub account and Git identity.

```bash
git clone https://github.com/TakshChauhan/Campus-Complaint-Management-System.git
cd Campus-Complaint-Management-System
git config user.name "Your Name"
git config user.email "your-github-email@example.com"
```

If you already have a clone, use that directory instead. Collaborators can create branches directly in the repository; external contributors can fork it.

## 2. Branch from the latest main

Use the current integrated `main`, not an old sprint or feature branch. Make sure your working tree is clean before starting.

```bash
git fetch origin
git switch main
git pull --ff-only origin main
git switch -c fix/short-description
```

Use a descriptive name such as `fix/complaint-status-validation`, `feat/approved-feature`, `perf/measured-bottleneck`, `test/session-regression` or `docs/update-user-manual`.

Coordinate overlapping work with the maintainers. If a change depends on an unmerged PR, record that dependency instead of assuming it is already on main. Discuss larger changes before implementing them.

## 3. Follow the architecture and API contract

- Backend: FastAPI routers, Pydantic schemas, services, SQLAlchemy models and repositories. Keep business rules and access control on the server; frontend guards do not replace authorization.
- Frontend: React and TypeScript. Reuse existing UI components and typed API functions in `frontend/src/api/`. Preserve account-switch isolation, cancellation and loading/error states.
- API: use the [current contract](docs/API_CONTRACT.md), [routes](backend/app/api/v1/endpoints/) and [schemas](backend/app/schemas/). The API prefix is `/api/v1`. Update backend, frontend types and documentation together when a contract changes.
- Data: use Alembic for schema changes and maintain compatibility with existing records. Review the [HMC group policy](docs/HMC_GROUP_POLICY.md) before changing hostel routing, feeds or scope.
- Performance: establish a reproducible baseline before optimizing. Report the workload, environment and before/after measurements; do not equate a smaller bundle with faster backend startup.

## 4. Test the change

Install dependencies and use the local setup from the README.

Backend, from `backend/` with the virtual environment activated:

```bash
python -m pytest -q
```

Frontend, from `frontend/`:

```bash
npm ci
npm test -- --run
npm run build
```

The production build includes TypeScript checking; passing Vitest alone is not sufficient.

For database and transaction changes, also run the relevant PostgreSQL checks with a disposable database. See the [backend CI workflow](.github/workflows/backend-ci.yml) for the migration flow and PostgreSQL test configuration. Never point tests at production Supabase.

For user-facing changes, use the [Playwright GUI](e2e/README.md) and [session regression](e2e/session/README.md) instructions as appropriate. Check affected roles, mobile layouts, loading and retry states. Changes to authentication or access rules need both allowed-access and denied-access cases. Race-condition fixes should include a reproducible regression on PostgreSQL.

For documentation-only changes, check links, commands, rendered Markdown and `git diff --check`. State which checks were actually run; do not claim results from a different commit as new evidence.

## 5. Commit and open a pull request

```bash
git status
git add path/to/changed-file
git diff --cached --check
git diff --cached --stat
git commit -m "fix: describe the actual change"
git push -u origin HEAD
```

Use descriptive commit prefixes such as `fix:`, `feat:`, `perf:`, `test:`, `docs:` or `chore:`. Review the staged diff and acknowledge reused or adapted work. Preserve authorship and the academic contribution history.

Open a PR targeting `main`. Include:

- Problem, scope and implementation summary.
- Reproduction steps for bugs and relevant regression tests.
- Actual test/build results and any checks not run.
- API, migration, configuration and deployment impact.
- Screenshots for UI changes, using non-sensitive test data.

Request maintainer review. Address feedback on the same branch. Merge only after relevant CI checks and review requirements pass. For frontend changes, check the Vercel preview build when available. Do not bypass failing checks or force-push shared branches without authorization.

## 6. Protect data and report security issues

Never commit real `.env` files, credentials, OAuth secrets, private keys, session tokens, complaint records or personal data. Use example configuration files and disposable accounts. Keep dependency caches, virtual environments, build output and `node_modules` out of Git.

Do not run destructive SQL, seed demo accounts, test rate-limit bypasses or execute load tests against live services without explicit authorization. Report suspected vulnerabilities privately to a maintainer; avoid posting exploit details, credentials or personal data in public issues. Review the [account recovery remediation guide](docs/security/CCMS-09-preregistration-takeover.md) for the existing verification security incident.

## 7. Deployment and release

A merged PR and successful CI do not prove that a new version is deployed. Confirm the intended commit in Render and Vercel, keep API contracts compatible, and check the backend health and readiness endpoints. Verify deployed security headers, authentication and affected workflows.

For deployment-related changes, document configuration requirements and rollback considerations. Back up the database before authorized schema changes and follow an approved migration plan. Do not tag a release or claim live verification until the relevant release checks are recorded.

See the [maintenance record and release checklist](docs/maintenance/2026-12-08.md).

## 8. Project history

The original Sprint 1–5 plans, integration branches, UML diagrams and academic evidence are retained for reference. They do not override the current code or this contribution guide. See [sprint planning](docs/sprint-planning/) and the [pull request history](../../pulls?q=is%3Apr).
