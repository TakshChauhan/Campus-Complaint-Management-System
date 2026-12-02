# Black-box system testing — Sprint 5 (S5-31)

**Owner:** Yash  
**Reviewer:** Shrey (backup: Deep)  
**Status:** Test design prepared; live staging execution is not represented as completed in this PR.

## 1. Scope and method

This report defines black-box test cases for four feature groups named in the Sprint 5 plan: authentication, complaint creation/tracking, staff complaint handling, and student residence declaration/verification. Feedback and HMC visibility are added as release-critical edge-case checks because they affect the same owner, role and privacy boundaries.

Use equivalence partitioning to select representative valid and invalid inputs. Use boundary-value analysis at minimum/maximum lengths, rating limits and identifier limits. Execute against a named staging/release-candidate commit. Record the actual status, timestamp, tester, test account role and evidence reference for every row. Do not infer a pass from a mocked unit test.

## 2. Equivalence classes and boundaries

| Feature | Input / condition | Valid class | Invalid / boundary classes |
|---|---|---|---|
| Registration | Institute email, password, required fields | Valid institute address and policy-compliant password | Malformed email; unsupported domain; duplicate account; missing required field; password just below/at minimum |
| Login | Credentials and account state | Correct credentials for active account | Wrong password; unknown email; inactive/unverified account where verification is required; missing fields |
| Complaint creation | Title, description, category, location | Required values within configured limits; valid category and canonical location | Missing title/description/category; whitespace-only values; just-over-limit text; unknown/inactive category; invalid floor/wing; hostel complaint without required canonical floor |
| Complaint tracking | Owner and complaint ID | Owner reads own complaint and permitted history | Another student; nonexistent ID; malformed/non-positive ID; unauthenticated request |
| Staff status | Role, department/hostel scope, current and target status, remark | Active in-scope staff uses an allowed transition with required remark | Student/anonymous; wrong department; unassigned or wrong hostel; illegal transition; missing/overlong remark |
| Reject status | Feature availability | Test only if Reject is confirmed in the release candidate | If not shipped, mark **NOT APPLICABLE — NOT IN RELEASE**, not fail or pass |
| Residence | Student declaration and staff decision | Active hostel/wing/floor selection; authorized verification decision | Inactive/unknown location; missing floor; non-student caller; wrong-hostel staff; decision by unauthorized role |
| Feedback | Owner, resolved state, rating, comment | Owner of resolved complaint; strict integer rating 1–5; optional trimmed comment | Non-owner; unresolved/reopened state; rating 0/6/string/float/boolean/null; >500 trimmed characters; duplicate submission |
| HMC visibility | Mapped group and membership | Verified eligible user sees only permitted group content | Non-member, wrong hostel/group, inactive mapping, guessed complaint ID, unverified or unmapped residence |

Boundary values to record explicitly:
- Rating: 0, 1, 5, 6; invalid JSON types `"3"`, `3.0`, `true`, and `null`.
- Feedback comment after trimming: 0, 1, 500 and 501 characters; include surrounding whitespace.
- Complaint ID: 0, 1, maximum accepted positive integer, and above maximum.
- Text fields: empty, whitespace-only, exactly configured maximum and one character beyond.
- Pagination/search parameters: first page, last available page, empty result, malformed and out-of-range values.

## 3. Test cases

| ID | Scenario / precondition | Steps | Expected result | Actual result / status |
|---|---|---|---|---|
| BB-01 | New student registration; unused valid institute email | Submit required fields with valid password; verify returned state/message | Account created or verification flow initiated according to configured auth policy; no role escalation | **PARTIAL PASS — local backend registration API coverage is present (valid registration, allowed campus domains, duplicate email, injected-role rejection and short-password validation) within the recorded backend suite. A complete browser + verification-email first-time walkthrough is not evidenced. Staging NOT RUN.** |
| BB-02 | Existing active student | Log in with correct password, then repeat with incorrect password | Correct login succeeds; incorrect password is rejected without exposing account secrets | **PASS — local backend login success, invalid credentials, inactive-user and rate-limit checks passed. Staging NOT RUN.** |
| BB-03 | Student submits complaint | Submit valid title, description, category and canonical location; then omit each required field in separate attempts | Valid request creates one complaint and tracking ID; each invalid request receives validation error and creates no partial record | **PASS — local backend valid-complaint creation and invalid title/description/department validation tests passed. Staging NOT RUN.** |
| BB-04 | Complaint owner and a second student exist | Owner opens tracking/detail/history; second student requests same ID | Owner sees permitted data; second student receives non-disclosing 404; no cross-owner history leak | **PASS — local backend owner-only detail, student-list isolation and history access checks passed. Staging NOT RUN.** |
| BB-05 | Staff from assigned and unassigned scopes exist | Assigned staff updates allowed status; cross-department / wrong-hostel staff attempts same ID; test Reject only when shipped | In-scope transition succeeds with required remark; out-of-scope access fails closed; Reject test gated by release status | **PASS — local backend allowed status transitions, invalid transitions, role checks and in-/out-of-scope staff checks passed. Reject: NOT APPLICABLE in tested snapshot (not shipped). Staging NOT RUN.** |
| BB-06 | Student declares residence; authorized and unauthorized staff exist | Submit valid residence; attempt inactive/unknown floor; approve/reject using authorized and unauthorized roles | Valid declaration enters expected verification state; invalid location rejected; only authorized staff can decide | **PASS — local backend residence declaration, invalid-location validation, queue scope and authorized decision checks passed. Staging NOT RUN.** |
| BB-07 | Student owns resolved complaint | GET before feedback; POST rating/comment; GET after; repeat POST; reopen/re-resolve and retry | GET returns null before and object after; POST returns 201 once; repeat and post-reopen repeat return 409 | **TESTS AUTHORED; EXECUTION NOT VERIFIED — the revised API test module is present on the separate S5-08 branch (`sprint-5/yash-s5-08-feedback-api`, PR #153, closed unmerged). It covers lifecycle, strict rating types, trimmed 500-character boundary, owner/privacy and IntegrityError handling. The 6/6 historical result is from an earlier patch baseline, not this revised module. No passing result is claimed for the revised tests; staging NOT RUN.** |
| BB-08 | Two requests submit feedback concurrently on PostgreSQL | Submit same complaint feedback from two independent sessions at the same time | Exactly one 201 and one 409; exactly one row exists | **TEST AUTHORED; EXECUTION NOT VERIFIED — the S5-08 branch adds `test_postgresql_two_feedback_submissions_give_one_201_and_one_409` to `backend/tests/test_postgresql_concurrency.py`, using two concurrent requests and asserting one feedback row. It requires a dedicated empty PostgreSQL database. No run result is available; do not count it as passed.** |
| BB-09 | HMC group policy is integrated in release candidate | Test member, non-member, cross-group and unverified user against the same complaint | Only authorized mapped group members see permitted content; all other cases fail closed | **PASS — local backend HMC visibility/routing tests and browser F-HMC-FEED test passed on the supplied HMC integration tree. Staging NOT RUN.** |

## 4. Execution record

| Field | Value |
|---|---|
| Commit / source SHA | Application-under-test: `main d7e3f47` + clean overlays `03–06, 08–10`; resulting composite **tree SHA** `355444c4c96d6f48ab6a041b30861f1caeb0b737` (tree object, not a commit). Proposed patch 07 was an additional test overlay; no commit SHA for the composite was supplied. The PR #156 documentation commit is not the application-under-test. |
| Environment / base URL | Local isolated test environment; browser suite used `http://127.0.0.1:8020`. **Not staging or production.** |
| Database type / migration head | Backend pytest: in-memory SQLite. PostgreSQL-only checks: disposable PostgreSQL 16 databases; HMC verification report records migration head `0018`. Feedback storage reuses migration `0016_complaint_feedback`. |
| Run date and timezone | 30 November 2026. Backend JUnit timestamp: 20:04:55 IST; Playwright JUnit timestamp: 19:47:48 IST. |
| Tester | Not identified in the supplied run artifacts; historical runs are not attributed to Yash. |
| Results | Clean-tree backend: **979 passed, 8 skipped**. After proposed patch-07 overlay: **983 passed, 8 skipped**. Browser suite: **37 passed, 1 skipped**. PostgreSQL-only suite: **34 passed**. HMC PostgreSQL smoke: **33/33**. BB-01 is partial; BB-08 is not run. No staging result is claimed. |
| Evidence directory | [Execution evidence summary](evidence/s5-31-2026-11-30.md). Original logs are in the supplied `CCMS_Final_Clean` bundle at `verification/test-results/hmc-escalation/`. |

## 4.1 Evidence interpretation

The recorded results above are **local integration evidence from the supplied clean bundle**, not a release-candidate or staging run. The backend suite covers the functional and authorization cases listed for BB-01 through BB-06. BB-01 has API-level registration tests (valid registration, domain restriction, duplicate account, role injection and password validation), but a complete browser + verification-email walkthrough is not evidenced. For BB-07 and BB-08, revised test code is now present on the separate S5-08 branch (PR #153, closed unmerged); neither that revised API module nor the PostgreSQL feedback race test has a verified execution result. The S5-31 branch does not contain those test files. HMC visibility checks are local-only.

The tester's name is absent from the source artifacts, so this report deliberately does not claim that Yash personally performed those historical runs. Re-run all applicable cases on the final deployed release candidate, replace these local-only statuses with fresh evidence, and record the exact release commit and tester.

## 5. Execution commands

Run backend API tests from the backend directory after installing the repository's pinned requirements and configuring the test database:

```bash
pytest -q tests/test_sprint5_feedback.py
```

Run the PostgreSQL-only race test using a dedicated, empty disposable PostgreSQL database (the existing fixture refuses a populated database):

```bash
CCMS_DISPOSABLE_TEST_POSTGRES_URL=postgresql+psycopg://postgres:postgres@localhost:5432/ccms_test \
  pytest -q tests/test_postgresql_concurrency.py -k feedback
```

Do not point the disposable test variable at staging or production. Attach the actual CI job / database result after execution.
