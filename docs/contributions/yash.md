# Contribution record — Yash

**GitHub account:** `Yash071-ma`  
**Student ID:** `202401489`  
**Purpose:** Per-member contribution details. This record lists verifiable repository work and does not claim pending test runs as completed.

| Reference | Contribution | Evidence / qualification |
|---|---|---|
| #12 | ML v2 / dataset diagrams | Contribution reference; preserve authorship and check the PR diff for exact files before final submission |
| #79 | Independent hold-out pairs dataset | 40 pairs (20 duplicate / 20 non-duplicate); pair split and evaluation data are part of the merged PR |
| #80 | Sprint 2 and Sprint 3 documentation | Documentation PR; include only files actually changed in that PR in any individual percentage calculation |
| #81 | HMC-confirmed hostel structure data | 46 rows and 14 unique wing codes were reported for the imported source; importer dry-run status must remain separately verified |

## Sprint 5 contribution in this branch

- Implement S5-08 student feedback GET/POST routes and schema, reusing the existing migration #110.
- Enforce owner-only access, resolved-only submission, strict integer ratings, trimmed comment length, one feedback per complaint and 409 on unique-constraint races.
- Add unit/API and PostgreSQL race tests; add §7.17 contract text.
- Reconcile Sprint 4 PR merge states and prepare Sprint 5 planning, traceability, black-box and SUS documentation.

## Evidence still to capture

- Final PR number and merge SHA.
- Backend test command, environment, pass/fail counts and CI run URL.
- PostgreSQL concurrency job result against a dedicated disposable database.
- Actual staging black-box cases and genuine SUS participant sessions.

No test count, participant count, or production result should be inferred from another member's branch or from the clean ZIP's packaged evidence.
