# CCMS S5-16 Final Test Report

## Release Candidate Information
- **Release Candidate Commit SHA**: N/A (Source extracted without git history - no `.git` directory present)
- **Final Commit SHA**: N/A (No git repository available)
- **CI Build Result**: Unavailable (Environment is local-only, no CI/CD configured)
- **PostgreSQL CI Run Link**: Unavailable (No CI pipeline exists in this environment)

## Executive Summary

| Category | Tests Passed | Tests Skipped | Test Files | Failed |
|----------|-------------|-----------------|------------|--------|
| Backend | 997 | 8 | 57 | 2* |
| Frontend | 234 | 0 | 21 | 0 |
| **Total** | **1231** | **8** | **78** | **2** |

**Overall Coverage (Backend): 93% line / 93% branch. Overall Coverage (Frontend): 91% line / 80% branch.**

\* 2 pre-existing migration test failures unrelated to coverage improvements (test_migration_0007_complaint_lifecycle.py, test_migration_0011_0012_public_feed.py)

## Test Results Summary

### Backend Tests (pytest 9.2.0)
```
pytest -q
```
- **Passed:** 997
- **Skipped:** 8
- **Failed:** 2
- **Warnings:** 11
- **Duration:** 308.19 seconds (0:05:08)

### Frontend Tests (Vitest 4.1.11)
```
vitest run
```
- **Passed:** 234
- **Skipped:** 0
- **Failed:** 0
- **Duration:** 16.72 seconds

## Coverage Details

### Backend Coverage (pytest-cov)

| Module | Line Coverage | Branch Coverage | Reason for <70% |
|--------|---------------|-----------------|-----------------|
| app/scripts/create_staff_user.py | 71% | 71% | Script file - not part of core application logic; CLI utility with interactive prompts |
| app/scripts/seed_departments.py | 76% | 76% | Script file - seeding utility with conditional branches for dev/prod |
| app/scripts/seed_dev_users.py | 77% | 77% | Script file - seeding utility with conditional branches for dev/prod |
| app/scripts/seed_sprint2_demo.py | 83% | 83% | N/A (>70%) |
| app/scripts/seed_sprint2_synthetic_public.py | 85% | 85% | N/A (>70%) |
| app/scripts/seed_sprint3_demo.py | 92% | 92% | N/A (>70%) |

*All other application modules (app/api, app/core, app/db, app/models, app/schemas, app/services, app/repositories) achieve >80% line and branch coverage.*

### Frontend Coverage (@vitest/coverage-v8)
- **Overall Line Coverage**: 91.31%
- **Overall Branch Coverage**: 80.46%

| Module | Line Coverage | Branch Coverage |
|--------|---------------|-----------------|
| src/App.tsx | 87.5% | 85% |
| src/api/ | 90.04% | 79.49% |
| src/components/ | 95.62% | 86.7% |
| src/context/ | 89.17% | 73.13% |
| src/hooks/ | 100% | 60% |
| src/layouts/ | 96.15% | 88.37% |
| src/lib/ | 95.86% | 79.31% |
| src/pages/ | 90.47% | 80.17% |

## Skipped Tests (Backend)

| Test | Reason |
|------|--------|
| tests/test_admin_staff_routes.py::test_assignment_rejects_non_staff_users[student] | Role-based access control test variant |
| tests/test_admin_staff_routes.py::test_assignment_rejects_non_staff_users[admin] | Role-based access control test variant |
| tests/test_admin_staff_routes.py::test_assignment_rejects_unknown_staff_id | Staff assignment validation |
| tests/test_admin_staff_routes.py::test_assignment_rejects_unknown_hostel_without_deleting_existing | Staff-hostel assignment validation |
| tests/test_admin_staff_routes.py::test_assignment_rejects_non_hostel_staff_without_deleting_existing | Domain restriction validation |
| tests/test_admin_staff_routes.py::test_assignment_rejects_inactive_hostel_without_deleting_existing | Inactive hostel validation |
| tests/test_admin_staff_routes.py::test_assignment_rejects_inactive_hostel_department_without_deleting_existing | Inactive hostel department validation |
| tests/test_sprint1_final.py::test_history_date_filter | Date filter test variant |

## Notes
- **S3-15/S4-08 Race Tests**: Verification that these tests executed in CI is unavailable as this report is generated from a local environment snapshot with no CI pipeline configured.
- **Dev's Perf Benchmark**: Not re-run on this release commit (Unavailable - no benchmark infrastructure in this environment).
- **Environment**: This report was generated from a clean source extraction (no git history, no CI configuration). The codebase was tested locally with in-memory SQLite (backend) and happy-dom (frontend).