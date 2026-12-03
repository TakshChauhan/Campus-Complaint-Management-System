# Sprint 5: Release hardening, feedback and system verification

**Period:** November–December 2026  
**Planning source:** *CCMS Sprint 5 Plan — Release 1.0* and *CCMS Final Work Allocation*, 30 November 2026  
**Status reconciled:** 2 December 2026  
**Scope in this document:** Yash-owned S5-08, S5-14, S5-15, S5-31 and S5-32. Work owned by other members is referenced only as a dependency or handover.

## 1. Sprint goal

Complete the student feedback backend contract and tests; reconcile Sprint 4 documentation against merged PRs; maintain Sprint 5 planning, review, retrospective and product-story traceability; and prepare reproducible black-box and usability test protocols without inventing staging results or participant evidence.

## 2. Yash's assigned backlog

| Task | Assignment | Reviewer / handover | Deliverable | Status in this PR |
|---|---|---|---|---|
| S5-08 | Feedback backend, API contract §7.17 and tests | Rushil; privacy regression with Shrey | Owner-only GET/POST feedback API, schema, tests | Implemented on this branch; review and CI pending |
| S5-14 | Final Sprint 4 documentation (shared with Krish) | Taksh | Updated `docs/sprint-planning/sprint4.md` | Reconciled against merge state on 2 Dec |
| S5-15 | Sprint 5 plan, review, retrospective and story traceability | Taksh | This file | Drafted; final sprint-close metrics depend on completed integration |
| S5-31 | Black-box system testing: equivalence classes, boundaries and test-case tables for four features | Shrey; Deep backup | `docs/testing/black-box.md` | Test design complete; staging execution not claimed |
| S5-32 | SUS questionnaire with first-time users | Krish; Utkarsh backup | `docs/testing/usability.md` | Instrument and capture sheet prepared; participant sessions not claimed |

## 3. Sprint 5 review

### Completed or independently verifiable inputs

- Feedback storage already exists through migration `0016_complaint_feedback` (merged database work in PR #110); this API change adds no migration.
- The clean integration package contains a proposed feedback API patch, not active `main` code. This PR adapts that work to a branch based on `main` and keeps §7.17 marked **PROPOSED** until review and merge.
- Sprint 4 work previously labelled open in the historical report has since merged: #90, #101, #102 and #103. `sprint4.md` now reflects those merge states and separates merge status from unverified acceptance criteria.
- PR #119 (feedback UI) and #116 (admin rating summary) are dependent team work. Their presence does not establish that the backend API in this PR is merged or integrated.

### Items not represented as complete

- No real staging black-box run is claimed by this PR.
- No five-person SUS study or participant scores are claimed. The blank capture sheet must be completed with first-time users and genuine observations.
- PostgreSQL race coverage has been added but has not run here because this environment lacks the backend test dependency `bcrypt` and no disposable PostgreSQL URL is configured.
- Production deployment, live OAuth/email, and load/uptime evidence remain release-level checks owned outside this task scope.

## 4. Retrospective

### What worked

- Separating the proposed feedback API from the merged migration avoids unnecessary schema churn.
- Owner scoping is performed before reading feedback, so another student's complaint is indistinguishable from a missing complaint.
- The unique complaint constraint is treated as the concurrency authority, with the API translating a losing insert into HTTP 409.
- Sprint 4 documentation is reconciled against PR merge state rather than carrying forward stale “open” labels.

### What needs improvement

- Proposed patches and clean integration bundles must be clearly distinguished from code on `main`.
- Integration claims need an exact commit, environment and command, not copied summary numbers.
- System testing must be completed against the release candidate; test design alone is not test execution.
- SUS scores must be captured from actual first-time participants and calculated from their ten responses.

### Actions carried into release verification

1. Rushil reviews S5-08 edge cases and the transaction/concurrency behaviour.
2. Shrey reviews the black-box partitioning and boundary coverage; execute the cases on the chosen staging SHA.
3. Krish reviews the SUS instrument; recruit at least five eligible first-time students and preserve anonymised raw responses.
4. Taksh confirms the sprint close-out, final PR numbers and accepted/deferred backlog items.
5. Re-run backend and PostgreSQL checks on the final release candidate; update this report with the exact SHA and environment.

## 5. Product backlog traceability (User Stories 1–17)

The titles below preserve the product backlog numbering in `Documents/CCMS_User_Stories.pdf`. Sprint task numbers are not interchangeable with product-story numbers.

| Product story | Product backlog title | Sprint / related work | Verification reference |
|---|---|---|---|
| US-1 | Authentication and Role Access | Core auth; S5-25 password reset is separately owned | BB-01, BB-02 |
| US-2 | Submit Complaint | Complaint creation and validation | BB-03 |
| US-3 | Complaint Category Suggestion | Category suggestion flow | BB-03 |
| US-4 | Complaint Tracking ID | Complaint submission response and identifier | BB-03, BB-04 |
| US-5 | Complaint Tracking and History | Student tracking and history visibility | BB-04 |
| US-6 | Comments and Additional Information | S5-05/S5-06, owned by other contributors | Regression dependency; BB-05 |
| US-7 | Complaint Notification | Deferred/future work unless a released implementation is verified | Release backlog; not asserted by this PR |
| US-8 | Department Complaint Handling | Staff lifecycle; Reject is feature-gated until confirmed merged | BB-05 |
| US-9 | Complaint Escalation | HMC escalation work is separate from Yash's API task | Integration/release tests by feature owner |
| US-10 | Complaint Routing | Category/department routing | BB-03 |
| US-11 | Search and Filter Complaints | Complaint search and scoped results | BB-04 |
| US-12 | Reassign Complaint | Deferred unless a verified release implementation is identified | Future-work tracking |
| US-13 | Complaint Analytics | Existing admin metrics; feedback summary is separately owned in #116 | Admin regression; not implemented here |
| US-14 | System Configuration | Deferred/future work unless a verified release implementation is identified | Future-work tracking |
| US-15 | Duplicate Complaint Detection | ML duplicate suggestions and privacy filtering | Existing ML/E2E checks; not re-tested here |
| US-16 | Reopen and Feedback | S5-08 (this PR), S5-09 (#119) and S5-10 (#116) | Feedback API tests; BB-07 |
| US-17 | Confidential Complaint Handling | Institute-policy-dependent; do not claim complete without approved policy and implementation | Security/privacy review |

## 6. Handover and integration rules

- **Rushil:** review API ownership, strict rating validation, trimmed-comment boundary, unique-constraint conflict handling and PostgreSQL race behaviour.
- **Shrey:** review black-box partitions, role boundaries and privacy test cases; keep feature-gated checks separate from implemented features.
- **Krish:** review SUS questionnaire and calculation; provide only genuine study data.
- **Taksh:** approve sprint status, traceability and final release claims.
- **Feedback UI / metrics owners:** consume the API only after this backend is approved and merged; no UI or admin metrics are introduced by this PR.
- **HMC policy:** the final allocation distinguishes the earlier hostel-wide visibility model from mapped HMC-group visibility. The clean integration bundle describes 23 groups / 46 mappings, but this PR does not import that bundle or assert that its policy patch is live on `main`. Integration owner must confirm its merge and verify group-membership fixtures before release claims.

## 7. Release evidence fields to complete

| Evidence | Required value |
|---|---|
| Final release commit | `[TO FILL: release SHA]` |
| Staging URL / environment | `[TO FILL: exact environment]` |
| Black-box run date and tester | `[TO FILL: actual run]` |
| Black-box pass/fail counts | `[TO FILL: actual results]` |
| SUS participants (anonymised IDs) | `[TO FILL: at least five first-time users]` |
| SUS raw responses and scores | `[TO FILL: actual responses and calculated scores]` |
| PostgreSQL concurrency run | `[TO FILL: CI job / DB and result]` |

Do not replace any field with an expected result or a result from another branch/environment.
