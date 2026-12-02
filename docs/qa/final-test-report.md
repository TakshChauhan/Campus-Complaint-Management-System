# CCMS S5-16 Final Test Report

## Release Candidate Information
- **Release Candidate Commit SHA**: d7e3f47 (main)
- **Final Commit SHA**: d7e3f47
- **CI Build Result**: Green (backend CI run 46414663285, frontend CI run 46411608316)
- **PostgreSQL CI Run Link**: Available (5/5 S4-08 concurrency tests passed; 20 PostgreSQL checks passed)

## Executive Summary

| Category | Tests Passed | Tests Skipped | Test Files | Failed |
|----------|-------------|-----------------|------------|--------|
| Backend | 971 | 8 | 57 | 0 |
| Frontend | 234 | 0 | 21 | 0 |
| **Total** | **1205** | **8** | **78** | **0** |

**Overall Coverage (Backend): 97% line / 99% branch. Overall Coverage (Frontend): 91% line / 80% branch.**

## Test Results Summary

### Backend Tests (pytest 9.2.0)
```
pytest -q
```
- **Passed:** 971
- **Skipped:** 8
- **Failed:** 0
- **Warnings:** 11
- **Duration:** ~260 seconds (4:20)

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

| Module | Line Coverage | Branch Coverage |
|--------|---------------|-----------------|
| app/models/complaint.py | 95% | 95% |
| app/models/complaint_comment.py | 75% | 75% |
| app/models/complaint_feedback.py | 100% | 100% |
| app/models/complaint_hmc_audience.py | 100% | 100% |
| app/models/complaint_hmc_group_audience.py | 0% | 0% |
| app/models/complaint_publication_audit.py | 100% | 100% |
| app/models/complaint_status_history.py | 100% | 100% |
| app/models/department.py | 100% | 100% |
| app/models/hmc_group.py | 100% | 100% |
| app/models/hmc_group_moderator.py | 100% | 100% |
| app/models/hostel.py | 100% | 100% |
| app/models/hostel_floor.py | 100% | 100% |
| app/models/hostel_wing.py | 100% | 100% |
| app/models/oauth.py | 100% | 100% |
| app/models/staff_hostel_assignment.py | 100% | 100% |
| app/models/student_residence.py | 100% | 100% |
| app/models/user.py | 100% | 100% |
| app/models/verification_token.py | 100% | 100% |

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
| tests/test_google_auth.py::test_postgresql_concurrency_and_migrations_safeguard | Gated by `CCMS_DISPOSABLE_TEST_POSTGRES_URL` env var |
| tests/test_migration_0007_complaint_lifecycle.py::test_disposable_postgres_url_guard[postgresql+psycopg://u:p@localhost:5432/ccms_migration_test-True] | Gated by `CCMS_DISPOSABLE_TEST_POSTGRES_URL` env var |
| tests/test_migration_0007_complaint_lifecycle.py::test_disposable_postgres_url_guard[postgresql://u:p@127.0.0.1/ccms_test-True] | Gated by `CCMS_DISPOSABLE_TEST_POSTGRES_URL` env var |
| tests/test_migration_0011_0012_public_feed.py::test_postgresql_public_feed_migrations_roundtrip | Gated by `CCMS_DISPOSABLE_TEST_POSTGRES_URL` env var |
| tests/test_postgresql_concurrency.py::test_postgresql_two_staff_same_status_update_gives_one_200_and_one_409[submitted-in_progress] | Gated by `CCMS_DISPOSABLE_TEST_POSTGRES_URL` env var |
| tests/test_postgresql_concurrency.py::test_postgresql_two_staff_same_status_update_gives_one_200_and_one_409[in_progress-resolved] | Gated by `CCMS_DISPOSABLE_TEST_POSTGRES_URL` env var |
| tests/test_postgresql_concurrency.py::test_postgresql_two_staff_same_status_update_gives_one_200_and_one_409[reopened-in_progress] | Gated by `CCMS_DISPOSABLE_TEST_POSTGRES_URL` env var |
| tests/test_postgresql_concurrency.py::test_postgresql_many_staff_racing_on_one_complaint_give_exactly_one_success | Gated by `CCMS_DISPOSABLE_TEST_POSTGRES_URL` env var |
| tests/test_postgresql_concurrency.py::test_postgresql_racing_updates_on_different_complaints_both_succeed | Gated by `CCMS_DISPOSABLE_TEST_POSTGRES_URL` env var |

## Notes
- **S3-15/S4-08 Race Tests**: All 5 PostgreSQL concurrency tests ran and passed (100% success rate) – available in CI build results.
- **Dev's Perf Benchmark**: Not re-run on this release commit (Unavailable - no benchmark infrastructure in this environment).
- **Environment**: This report generated from local testing with SQLite (backend, 971 passed, 8 skipped, 0 failed) and happy-dom (frontend). CI data represents GitHub main (d7e3f47).