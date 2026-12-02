# Black-box system testing - Sprint 5 (S5-31)

**Owner:** Yash  
**Reviewer:** Shrey (backup: Deep)  
**Document status: DRAFT - design and supporting CI evidence are prepared; staging execution is still pending.**  
**Branch:** `sprint-5/yash-s5-31-black-box`  
**Last updated:** 3 December 2026  
**PDF export:** Companion PDF generated for this revision; it is not committed to this branch yet and must be refreshed after staging evidence is finalized.

> **Release sign-off is not claimed.** The Sprint 5 plan requires staging execution. The available uploaded evidence is local integration evidence, and the feedback evidence below is from a separate backend PR. Neither is a substitute for a case-by-case run on the deployed release candidate. This draft remains open until a tester, staging accounts, and the exact deployed application SHA are recorded and the pending cases are executed.

## 1. Scope, environment and method

The four required feature groups are:

1. Student registration and login.
2. Complaint creation and owner tracking.
3. Staff complaint status update.
4. Student residence declaration and staff verification.

Feedback and HMC visibility are included as dependent release-edge checks because they exercise the same ownership, role and privacy boundaries. Reject is checked only as a release-availability condition; the current staff status schema does not expose it.

**Staging target recorded in the repository README:**

- Frontend: <https://campus-complaint-management-system-gamma.vercel.app/login>
- Backend readiness endpoint: <https://ccms-staging-api.onrender.com/health/ready>

**Staging execution state:** NOT RUN from this report. No staging student/staff/admin test credentials, named test operator, or deployed application SHA were present in the reviewed branch discussion or supplied run artifacts. The readiness URL identifies the target but is not evidence that the four authenticated workflows were executed. Do not use production for these tests.

Use equivalence partitioning to select representative valid and invalid values and boundary-value analysis around each implemented limit. Each row in Section 4 is one request/action vector; do not combine several attempts into one pass/fail value. Record the actual HTTP status and response, final persisted state where relevant, timestamp (IST), operator, role/account alias, frontend/backend SHA, database environment, and screenshot/log evidence for every staging row.

### 1.1 Source of the implemented limits

The limits below were checked against the repository's current `main` source snapshot surfaced at `92ddf6b` on 3 December 2026. Relevant files are listed so a reviewer can verify the constraints directly. The local clean-bundle run in Section 5 is a different composite source snapshot and is not represented as this deployed release candidate.

| Feature | Implemented constraint / behavior | Source |
|---|---|---|
| Registration name | 2-100 characters; whitespace is trimmed before the minimum check | `backend/app/schemas/auth.py` |
| Registration email | Valid email syntax; default allowlist is `dau.ac.in` and `daiict.ac.in` (configuration may override it) | `backend/app/schemas/auth.py`, `backend/app/core/config.py` |
| Registration password | 8-100 characters at the schema field; password hashing also rejects more than 72 UTF-8 bytes | `backend/app/schemas/auth.py`, `backend/app/core/security.py` |
| Login | Valid email syntax; password field 1-256 characters; inactive account is refused | `backend/app/schemas/auth.py`, `backend/app/services/auth_service.py` |
| Complaint title | 3-120 characters; title is trimmed and then checked for 3-120 non-whitespace characters | `backend/app/schemas/complaint.py` (`ComplaintCreate`) |
| Complaint description | 10-2,000 characters; trimmed before non-whitespace length checks | `backend/app/schemas/complaint.py` (`ComplaintCreate`) |
| Complaint department/location | `department_id > 0`; `floor_id > 0` when supplied; text limits are hostel 100, wing 50, floor 20. `HOSTEL_COMPLAINT_REQUIRES_FLOOR_ID` defaults to `true` | `backend/app/schemas/complaint.py`, `backend/app/core/config.py`, complaint service |
| Staff status | Accepted status values are `in_progress` and `resolved`; status remark is required, 1-2,000 characters, then trimmed and checked for non-whitespace content | `backend/app/schemas/staff.py` (`StaffComplaintStatusUpdate`) |
| Staff complaint path ID | Integer from 1 to 2,147,483,647 | `backend/app/api/v1/endpoints/staff.py` |
| Residence declaration | Positive `floor_id`; unknown or inactive floor returns 422; successful declaration returns the residence to `pending` | `backend/app/schemas/residence.py`, `backend/app/services/residence_service.py` |
| Residence decision | `approve` or `reject`; optional remark up to 2,000 characters; rejection requires a non-blank remark; second decision returns 409 | `backend/app/schemas/residence.py`, `backend/app/services/residence_service.py` |
| Feedback edge case | Strict integer rating 1-5; optional comment is trimmed and limited to 500 characters; owner-only and resolved-only; one submission per complaint lifetime | S5-08 PR #163, `backend/tests/test_sprint5_feedback.py` (separate branch; not yet in `main`) |

## 2. Equivalence-class tables

Each class has a stable ID, input partition, validity, and expected observable result. A test case in Section 4 names the class IDs it covers.

### 2.1 Registration

| Class ID | Description / input partition | Valid? | Expected result |
|---|---|---|---|
| REG-V01 | New account; name 2-100 non-whitespace chars; valid email at an allowed institute domain; password 8-72 UTF-8 bytes | Valid | 201; account is a student; password is hashed; no password/hash is returned |
| REG-I01 | Malformed email or missing email | Invalid | 422 validation response |
| REG-I02 | Email domain outside configured allowlist | Invalid | 422; registration is refused |
| REG-I03 | Email already belongs to an account | Invalid | 409 duplicate-account response |
| REG-I04 | Name shorter than 2 after trimming, blank name, or missing required field | Invalid | 422 validation response |
| REG-I05 | Password shorter than 8, whitespace-only, or over 72 UTF-8 bytes | Invalid | 422 validation response; no account is created |
| REG-I06 | Client attempts to submit a role or another forbidden extra field | Invalid | 422; client cannot self-assign a role |

### 2.2 Login

| Class ID | Description / input partition | Valid? | Expected result |
|---|---|---|---|
| LOG-V01 | Correct credentials for an active account | Valid | 200; bearer token and safe user profile returned |
| LOG-I01 | Wrong password or unknown account | Invalid | Generic 401 response; response does not reveal whether the email exists |
| LOG-I02 | Correct password for inactive account | Invalid | 403; no authenticated session is issued |
| LOG-I03 | Missing or malformed email/password fields | Invalid | 422 validation response |

### 2.3 Complaint creation and tracking

| Class ID | Description / input partition | Valid? | Expected result |
|---|---|---|---|
| CMP-V01 | Title 3-120 chars and description 10-2,000 chars after trimming; active department; valid optional canonical location | Valid | 201; one complaint and initial tracking ID/history event are created |
| CMP-I01 | Title shorter than 3 after trimming, including blank/whitespace-only | Invalid | 422; no complaint is created |
| CMP-I02 | Title longer than 120 characters | Invalid | 422; no complaint is created |
| CMP-I03 | Description shorter than 10 or longer than 2,000 characters after trimming | Invalid | 422; no complaint is created |
| CMP-I04 | Missing title, description or department; non-positive department/floor ID; forbidden extra field | Invalid | 422 validation response |
| CMP-I05 | Department does not exist or is inactive | Invalid | 404 for unknown department; 400 for inactive department |
| CMP-I06 | Unknown/inactive canonical floor or Hostel complaint missing required `floor_id` | Invalid | Request is rejected; no complaint is created |
| TRK-V01 | Authenticated owner reads own complaint, list and permitted history | Valid | 200; only that owner's records are returned |
| TRK-I01 | Another student requests the complaint ID; compare with a nonexistent ID | Invalid | Non-disclosing 404 for both; no owner data or history is leaked |
| TRK-I02 | Anonymous caller or malformed/non-positive complaint ID | Invalid | 401 without authentication; 422 for invalid path ID |

### 2.4 Staff complaint status update

| Class ID | Description / input partition | Valid? | Expected result |
|---|---|---|---|
| STF-V01 | In-scope active staff advances `submitted` to `in_progress` with a non-blank remark | Valid | 200; status and one history row are updated atomically |
| STF-V02 | In-scope active staff advances `in_progress` to `resolved` with a non-blank remark | Valid | 200; status, `resolved_at` and history are updated |
| STF-I01 | Illegal lifecycle transition (for example `submitted` directly to `resolved`) | Invalid | 409; status and history remain unchanged |
| STF-I02 | Remark missing, empty, whitespace-only or over 2,000 characters | Invalid | 422; no status change or history row |
| STF-I03 | Student/anonymous caller, wrong department, unassigned/wrong-hostel staff | Invalid | 401/403 for authentication/role failure; 404 for out-of-scope complaint to avoid disclosure |
| STF-NA01 | Requested target status is `rejected` | Not applicable in current release snapshot | `rejected` is not in `StaffUpdateStatus` (`Literal["in_progress", "resolved"]`); expect schema rejection, and report Reject as **NOT APPLICABLE - NOT IN RELEASE** rather than a pass |

### 2.5 Residence declaration and verification

| Class ID | Description / input partition | Valid? | Expected result |
|---|---|---|---|
| RES-V01 | Student declares an active canonical floor with positive `floor_id` | Valid | 200; residence is pending and previous decision metadata is cleared |
| RES-I01 | Missing, zero or negative `floor_id` | Invalid | 422; no residence is created or changed |
| RES-I02 | Unknown or inactive floor ID | Invalid | 422 with `Unknown or inactive floor_id.`; no residence is created or changed |
| RES-V02 | Authorized Hostel staff/admin approves a pending in-scope residence | Valid | 200; status becomes `verified`, verifier and timestamp are recorded |
| RES-V03 | Authorized Hostel staff/admin rejects a pending in-scope residence with a non-blank remark | Valid | 200; status becomes `rejected`, remark/verifier/time are recorded |
| RES-I03 | Reject decision has no remark, empty remark or whitespace-only remark | Invalid | 422; residence remains pending |
| RES-I04 | Remark exceeds 2,000 characters | Invalid | 422 validation response |
| RES-I05 | Unauthorized role, wrong-hostel staff, unknown residence ID, or second decision | Invalid | 401/403 for authentication/role; 404 for missing/out-of-scope residence; 409 if already decided |

### 2.6 Release-edge checks: feedback and HMC

| Class ID | Description / input partition | Valid? | Expected result |
|---|---|---|---|
| FB-V01 | Owner submits strict integer rating 1-5 for a resolved complaint; optional trimmed comment is 0-500 chars | Valid | 201 once; GET returns saved feedback; comment is normalized |
| FB-I01 | Rating 0, 6, string, float, boolean or null | Invalid | 422; no feedback row is written |
| FB-I02 | Trimmed comment exceeds 500 characters | Invalid | 422; no feedback row is written |
| FB-I03 | Non-owner, unresolved complaint, duplicate submission or resubmission after reopen/re-resolve | Invalid | 404 for non-owner; 409 for lifecycle/duplicate conflict |
| FB-I04 | Two simultaneous PostgreSQL submissions for one complaint | Concurrency edge | Exactly one 201 and one 409; exactly one row exists |
| HMC-V01 | Verified eligible student reads a published complaint in their own hostel scope | Valid | Complaint is visible only within the permitted verified hostel/wing/floor scope |
| HMC-I01 | Non-member, other hostel, inactive mapping, unverified/unmapped residence or guessed complaint ID | Invalid | Complaint is hidden with the documented non-disclosing response; no cross-hostel leak |

## 3. Boundary-value matrix

The values below come from the current schema/service constraints, not guessed defaults. Each value is a separate input vector in Section 4.

| Field | Lower / upper boundary vectors | Expected result |
|---|---|---|
| Registration name | 1, 2, 100, 101 characters after trimming | 1 invalid; 2 and 100 valid; 101 invalid |
| Registration password | 7, 8 characters; 72 and 73 UTF-8 bytes | 7 invalid; 8 valid; 72 bytes accepted by the hashing limit; 73 bytes rejected |
| Complaint title | 0, 1, 2, 3, 120, 121 characters after trimming | 0, 1 and 2 invalid; 3 and 120 valid; 121 invalid |
| Complaint description | 0, 9, 10, 2,000, 2,001 characters after trimming | 0 and 9 invalid; 10 and 2,000 valid; 2,001 invalid |
| Staff status remark | missing/0, 1, 2,000, 2,001 characters; whitespace-only | missing/0/whitespace-only invalid; 1 and 2,000 valid; 2,001 invalid |
| Residence decision remark | missing/0, 1, 2,000, 2,001 characters | reject requires a non-blank value; 1 and 2,000 valid; 2,001 invalid; optional for approve |
| Feedback rating | 0, 1, 5, 6; also `"3"`, `3.0`, `true`, `null` | 1 and 5 valid; all other listed values invalid |
| Feedback comment after trim | 0, 1, 500, 501 characters | 0 normalizes to null; 1 and 500 valid; 501 invalid |
| Positive identifiers | 0, 1, maximum signed 32-bit integer (2,147,483,647), then 2,147,483,648 | 0 invalid; 1 and 2,147,483,647 valid at path/query schema level; larger value invalid |

**Important distinction:** staff remarks are subject to both raw Pydantic `max_length=2000` and trimming/non-blank validation. The boundary tests use exactly 2,000 raw characters for the maximum accepted case; they do not assume a padded 2,001-character string becomes acceptable after trimming.

## 4. Test-case table - one row per input/action

The Actual column is intentionally not populated with invented staging outcomes. `Not run on staging` is the current actual staging result. Where a named automated test exists, its name is recorded as a local regression reference; the supplied 30 November bundle preserves suite totals, not a per-case result record for each row.

### 4.1 Registration and login

| TC ID | Inputs / action | Classes covered | Expected result | Actual result / evidence | Staging status |
|---|---|---|---|---|---|
| AUTH-01 | Register new user with name `Jo`, `jo@dau.ac.in`, password of 8 ASCII chars | REG-V01 | 201; student role; no password/hash in response | Exact 8-character vector not separately recorded in supplied run; local reference `test_student_registration_success` uses a valid account | NOT RUN |
| AUTH-02 | Register with malformed email `not-an-email` | REG-I01 | 422 | No per-case staging output or named malformed-email run supplied | NOT RUN |
| AUTH-03 | Register with `person@gmail.com` | REG-I02 | 422 | Local auth suite: rejects non-campus domain | NOT RUN |
| AUTH-04 | Register same institute email twice | REG-I03 | First 201; second 409 | Local auth suite: duplicate email | NOT RUN |
| AUTH-05 | Register with a 7-character password | REG-I05 | 422; no user created | Local auth suite: short password rejected | NOT RUN |
| AUTH-05A | Register with an 8-character ASCII password and a new institute email | REG-V01 | 201 | Schema boundary is 8; no exact 8-character staging result supplied | NOT RUN |
| AUTH-05B | Register with a 72-byte ASCII password and a new institute email | REG-V01 | 201 | Hashing boundary is 72 UTF-8 bytes; no exact 72-byte result supplied | NOT RUN |
| AUTH-05C | Register with a 73-byte ASCII password and a new institute email | REG-I05 | 422; no user created | Source validator caps passwords at 72 UTF-8 bytes; no per-case staging output supplied | NOT RUN |
| AUTH-06 | Register with client-supplied `role: admin` | REG-I06 | 422; role escalation rejected | Local auth suite: injected role rejected | NOT RUN |
| AUTH-07 | Login with correct active-account credentials | LOG-V01 | 200; bearer token and safe profile | Local auth suite: successful login | NOT RUN |
| AUTH-08 | Login with wrong password | LOG-I01 | Generic 401 | Local auth suite: invalid password | NOT RUN |
| AUTH-09 | Login with unknown email | LOG-I01 | Same generic 401 as wrong password | Local auth suite: unknown email | NOT RUN |
| AUTH-10 | Login with correct password after account is deactivated | LOG-I02 | 403; no session | Local auth suite: inactive account blocked | NOT RUN |

### 4.2 Complaint creation and tracking

| TC ID | Inputs / action | Classes covered | Expected result | Actual result / evidence | Staging status |
|---|---|---|---|---|---|
| CMP-00 | Create complaint with empty title (`""`) | CMP-I01 | 422; no complaint created | No exact empty-title result in supplied evidence | NOT RUN |
| CMP-01 | Create complaint with title length 1 (`a`) | CMP-I01 | 422; no complaint created | No exact 1-character result in supplied evidence | NOT RUN |
| CMP-01A | Create complaint with title length 2 (`aa`), valid description and active department | CMP-I01 | 422; no complaint created | Local complaint suite: title below minimum | NOT RUN |
| CMP-02 | Create complaint with title length 3 (`abc`) | CMP-V01 | 201; title normalized and stored | No exact 3-character boundary result in supplied evidence | NOT RUN |
| CMP-03 | Create complaint with title length 120 | CMP-V01 | 201 | No exact 120-character boundary result in supplied evidence | NOT RUN |
| CMP-04 | Create complaint with title length 121 | CMP-I02 | 422; no complaint created | Local complaint suite: title above maximum | NOT RUN |
| CMP-05 | Create complaint with description length 9 | CMP-I03 | 422; no complaint created | Local complaint suite: description below minimum | NOT RUN |
| CMP-06 | Create complaint with description length 10 | CMP-V01 | 201 | No exact 10-character boundary result in supplied evidence | NOT RUN |
| CMP-07 | Create complaint with description length 2,000 | CMP-V01 | 201 | No exact 2,000-character boundary result in supplied evidence | NOT RUN |
| CMP-08 | Create complaint with description length 2,001 | CMP-I03 | 422; no complaint created | Local complaint suite: description above maximum | NOT RUN |
| CMP-09 | Create complaint for an inactive department | CMP-I05 | 400; no complaint created | Local complaint suite: inactive department rejected | NOT RUN |
| CMP-10 | Create complaint for an unknown department | CMP-I05 | 404; no complaint created | Local complaint suite: unknown department rejected | NOT RUN |
| TRK-01 | Student A creates a complaint; Student A lists own complaints | TRK-V01 | 200; own complaint present | Local complaint suite: student list isolation | NOT RUN |
| TRK-02 | Student B lists Student A's complaint | TRK-I01 | Student A's complaint absent; no cross-owner leak | Local complaint suite: student list isolation; bundle-level owner-isolation coverage is also reported | NOT RUN |
| TRK-03 | Different student requests Student A's complaint detail/history by ID | TRK-I01 | Same 404 shape as missing ID | Historical report says owner-only detail/history checks passed; no per-case response capture supplied | NOT RUN |

### 4.3 Staff status update

| TC ID | Inputs / action | Classes covered | Expected result | Actual result / evidence | Staging status |
|---|---|---|---|---|---|
| STF-01 | `submitted` -> `in_progress`, remark length 1 (`x`) | STF-V01 | 200; one history row with remark | Local lifecycle suite: submitted to in-progress uses a longer valid remark; 1-char boundary not separately recorded | NOT RUN |
| STF-02 | `in_progress` -> `resolved`, remark length 2,000 | STF-V02 | 200; resolved timestamp and history row | Local lifecycle suite: in-progress to resolved; 2,000-char boundary not separately recorded | NOT RUN |
| STF-03 | Status `submitted` -> `resolved` directly | STF-I01 | 409; no status/history mutation | Local lifecycle suite: illegal transition returns 409 | NOT RUN |
| STF-04 | Status update with missing remark | STF-I02 | 422; no mutation | Boundary vector derived from `StaffComplaintStatusUpdate`; no per-case run output supplied | NOT RUN |
| STF-05 | Status update with empty remark (`""`) | STF-I02 | 422; no mutation | Schema rejects blank after trimming; no per-case run output supplied | NOT RUN |
| STF-05A | Status update with whitespace-only remark (`"   "`) | STF-I02 | 422; no mutation | Schema validator rejects whitespace-only content after trimming | NOT RUN |
| STF-06 | Status update with 2,001-character remark | STF-I02 | 422; no mutation | Field maximum is 2,000; no per-case run output supplied | NOT RUN |
| STF-07 | IT staff updates a Hostel complaint | STF-I03 | 404; complaint remains unchanged | Local lifecycle suite: cross-department access returns 404 | NOT RUN |
| STF-08 | Student or anonymous caller calls staff status route | STF-I03 | 403 for student; 401 for anonymous caller | Role dependency in staff route; exact staging output not supplied | NOT RUN |
| STF-09 | Staff submits target status `rejected` | STF-NA01 | 422 schema rejection; record Reject as NOT APPLICABLE - NOT IN RELEASE | Current `StaffUpdateStatus` is `Literal["in_progress", "resolved"]` | NOT RUN |

### 4.4 Residence declaration and verification

| TC ID | Inputs / action | Classes covered | Expected result | Actual result / evidence | Staging status |
|---|---|---|---|---|---|
| RES-01 | Student declares an active floor with `floor_id: 1` (use a known active fixture ID on staging) | RES-V01 | 200; status `pending` | Local bundle reports residence declaration and invalid-location checks; exact staging ID must be selected at run time | NOT RUN |
| RES-02 | Student declares with `floor_id: 0` | RES-I01 | 422; no residence change | Schema requires `floor_id > 0`; no per-case staging output supplied | NOT RUN |
| RES-03 | Student declares with unknown/inactive positive floor ID | RES-I02 | 422 `Unknown or inactive floor_id.` | Service implementation confirms this response; no staging request captured | NOT RUN |
| RES-04 | Authorized Hostel staff approves pending in-scope residence | RES-V02 | 200; status `verified`, verifier/time recorded | Historical bundle reports authorized residence decision checks; the repeat-decision conflict test includes first approval | NOT RUN |
| RES-05 | Authorized Hostel staff rejects pending residence with 1-character remark | RES-V03 | 200; status `rejected` and remark saved | Decision schema and service support this; no 1-character staging result supplied | NOT RUN |
| RES-06 | Reject residence with missing/blank/whitespace-only remark | RES-I03 | 422; residence remains pending | ResidenceDecision validation enforces a remark for rejection; no per-case staging output supplied | NOT RUN |
| RES-07 | Reject residence with 2,000-character remark | RES-V03 | 200; status rejected and remark saved | Schema permits up to 2,000; no per-case staging output supplied | NOT RUN |
| RES-07A | Reject residence with 2,001-character remark | RES-I04 | 422 | Schema maximum is 2,000; no per-case staging output supplied | NOT RUN |
| RES-08 | Second decision against an already decided residence | RES-I05 | 409; stored decision remains unchanged | Local residence suite: repeat decision returns 409 | NOT RUN |
| RES-09 | Wrong-hostel staff decides a residence outside assigned scope | RES-I05 | 404; no change | Historical bundle reports residence queue scope checks; no separate staging response supplied | NOT RUN |

### 4.5 Source-test index for local regression references

The Section 4 local references map to these test modules on the current source snapshot: `backend/tests/test_auth.py` (registration/login); `backend/tests/test_complaints.py` (complaint validation and student list isolation); `backend/tests/test_complaint_lifecycle_service.py` (staff transitions and department scope); and the Sprint 3 residence concurrency test module. These are source references, not claims that each vector was individually captured in the 30 November bundle.

\newpage

### 4.6 Feedback and HMC release-edge checks

| TC ID | Inputs / action | Classes covered | Expected result | Actual result / evidence | Staging status |
|---|---|---|---|---|---|
| FB-01 | Owner submits rating 1 for a resolved complaint | FB-V01 | 201; GET returns saved record | Cross-branch PR #163 CI on `d8821fc` passed the backend suite (948 passed, 9 skipped); the feedback lifecycle test covers resolved-only/lifetime behavior | NOT RUN |
| FB-02 | Owner submits rating 0 | FB-I01 | 422; no feedback row | Cross-branch PR #163 CI strict-rating parameter test passed | NOT RUN |
| FB-02A | Owner submits rating 1 | FB-V01 | 201 | PR #163 CI lifecycle test submits a valid rating; not a staging result | NOT RUN |
| FB-02B | Owner submits rating 5 | FB-V01 | 201 | PR #163 CI lifecycle test covers a valid rating; not a staging result | NOT RUN |
| FB-02C | Owner submits rating 6 | FB-I01 | 422; no feedback row | Cross-branch PR #163 CI strict-rating parameter test passed | NOT RUN |
| FB-02D | Owner submits rating as string `"3"` | FB-I01 | 422; no feedback row | Cross-branch PR #163 CI strict-rating parameter test passed | NOT RUN |
| FB-02E | Owner submits rating as float `3.0` | FB-I01 | 422; no feedback row | Cross-branch PR #163 CI strict-rating parameter test passed | NOT RUN |
| FB-02F | Owner submits rating as boolean `true` | FB-I01 | 422; no feedback row | Cross-branch PR #163 CI strict-rating parameter test passed | NOT RUN |
| FB-02G | Owner submits rating as `null` | FB-I01 | 422; no feedback row | Cross-branch PR #163 CI strict-rating parameter test passed | NOT RUN |
| FB-03 | Owner submits empty/whitespace-only optional comment | FB-V01 | 201; comment normalizes to null | Source contract normalizes blank comments; no specific zero-length staging result supplied | NOT RUN |
| FB-03A | Owner submits 1-character comment | FB-V01 | 201; comment saved | No exact 1-character CI or staging result supplied | NOT RUN |
| FB-03B | Owner submits 500-character comment with surrounding whitespace | FB-V01 | 201; stored comment is trimmed to 500 characters | Cross-branch PR #163 CI comment-boundary test passed | NOT RUN |
| FB-03C | Owner submits 501-character comment after trimming | FB-I02 | 422; no feedback row | 500 is the enforced max; a separate 501 test is not in the recorded CI log | NOT RUN |
| FB-04 | Two concurrent PostgreSQL requests submit feedback for one resolved complaint | FB-I04 | Exactly one 201 and one 409; one row | Cross-branch PR #163 PostgreSQL CI: 21 passed, 57 deselected; the concurrent feedback insert-race case passed | NOT RUN |
| HMC-01 | Verified resident accesses eligible published complaint in own hostel | HMC-V01 | Visible only within allowed scope | Supplied local evidence reports HMC visibility/routing checks; HMC PostgreSQL smoke 33/33 | NOT RUN |
| HMC-02 | Unverified or other-hostel student guesses complaint ID | HMC-I01 | Non-disclosing 404; no leak | Supplied local evidence reports HMC visibility/routing checks; not a staging test | NOT RUN |

## 5. Recorded execution evidence (not staging)

### 5.1 Uploaded clean-bundle runs - 30 November 2026

Evidence source: uploaded `CCMS_Final_Clean (1).zip`, `verification/CLEAN_VERIFICATION_REPORT.md`, plus the bundled logs referenced by that report. These totals are historical local integration evidence, not staging results and not per-row outcomes for Section 4.

| Run | Recorded result | Environment |
|---|---:|---|
| Backend pytest, clean HMC tree | 979 passed, 8 skipped, 9 warnings; 419.83 s | Local isolated test environment, in-memory SQLite |
| Backend pytest after proposed patch-07 overlay | 983 passed, 8 skipped, 9 warnings; 124.38 s | Local isolated test environment, in-memory SQLite |
| Browser regression | 37 passed, 1 skipped, 0 failed; 215.91 s | Local browser at `http://127.0.0.1:8020`, disposable test data, mock email |
| PostgreSQL-only pytest files | 34 passed | Disposable local PostgreSQL 16 |
| HMC PostgreSQL smoke | 33/33 checks passed | Disposable local PostgreSQL 16 |

The historical JUnit timestamps were 30 November 2026, 20:04:55 IST (backend) and 19:47:48 IST (Playwright). The test operator is not identified in the supplied artifacts. Do not attribute these runs to Yash.

### 5.2 Feedback backend cross-branch CI - 2 December 2026

The earlier PR #153 was closed unmerged. The current feedback backend work is in **PR #163**, branch `sprint-5/yash-s5-08-feedback-api`, head commit `d8821fc87080b0632fc180356204a97f1d3011cc`.

- GitHub Actions **Backend CI** completed successfully on that commit.
- Backend test suite: **948 passed, 9 skipped, 10 warnings**. This run includes `backend/tests/test_sprint5_feedback.py`, including owner/lifecycle, strict rating and comment validation tests.
- PostgreSQL migration/test job: **21 passed, 57 deselected**. The log shows the concurrent feedback insert-race case passed.
- This is a separate branch/PR, not part of the S5-31 branch and not staging. Do not describe it as a S5-31 local or staging run. It is cited only to make the feedback dependency traceable.

**Exact commands and location for reproduction (from the S5-08 branch, not from this S5-31 checkout):**

```bash
# On sprint-5/yash-s5-08-feedback-api at d8821fc87080b0632fc180356204a97f1d3011cc, from backend/
pytest -q
# CI PostgreSQL-only suite (CI provisions its own disposable database)
pytest -v -rs tests/test_migration_0007_complaint_lifecycle.py \
  tests/test_migration_0011_0012_public_feed.py tests/test_google_auth.py \
  tests/test_sprint3_residence_concurrency.py tests/test_postgresql_concurrency.py \
  -k postgresql --junitxml=postgresql-tests.xml
```

Never point `CCMS_DISPOSABLE_TEST_POSTGRES_URL` at staging or production.

# Black-box system testing - Sprint 5 (S5-31)

**Owner:** Yash  
**Reviewer:** Shrey (backup: Deep)  
**Document status: DRAFT - design and supporting CI evidence are prepared; staging execution is still pending.**  
**Branch:** `sprint-5/yash-s5-31-black-box`  
**Last updated:** 3 December 2026  
**PDF export:** Companion PDF generated for this revision; it is not committed to this branch yet and must be refreshed after staging evidence is finalized.

> **Release sign-off is not claimed.** The Sprint 5 plan requires staging execution. The available uploaded evidence is local integration evidence, and the feedback evidence below is from a separate backend PR. Neither is a substitute for a case-by-case run on the deployed release candidate. This draft remains open until a tester, staging accounts, and the exact deployed application SHA are recorded and the pending cases are executed.

## 1. Scope, environment and method

The four required feature groups are:

1. Student registration and login.
2. Complaint creation and owner tracking.
3. Staff complaint status update.
4. Student residence declaration and staff verification.

Feedback and HMC visibility are included as dependent release-edge checks because they exercise the same ownership, role and privacy boundaries. Reject is checked only as a release-availability condition; the current staff status schema does not expose it.

**Staging target recorded in the repository README:**

- Frontend: <https://campus-complaint-management-system-gamma.vercel.app/login>
- Backend readiness endpoint: <https://ccms-staging-api.onrender.com/health/ready>

**Staging execution state:** NOT RUN from this report. No staging student/staff/admin test credentials, named test operator, or deployed application SHA were present in the reviewed branch discussion or supplied run artifacts. The readiness URL identifies the target but is not evidence that the four authenticated workflows were executed. Do not use production for these tests.

Use equivalence partitioning to select representative valid and invalid values and boundary-value analysis around each implemented limit. Each row in Section 4 is one request/action vector; do not combine several attempts into one pass/fail value. Record the actual HTTP status and response, final persisted state where relevant, timestamp (IST), operator, role/account alias, frontend/backend SHA, database environment, and screenshot/log evidence for every staging row.

### 1.1 Source of the implemented limits

The limits below were checked against the repository's current `main` source snapshot surfaced at `92ddf6b` on 3 December 2026. Relevant files are listed so a reviewer can verify the constraints directly. The local clean-bundle run in Section 5 is a different composite source snapshot and is not represented as this deployed release candidate.

| Feature | Implemented constraint / behavior | Source |
|---|---|---|
| Registration name | 2-100 characters; whitespace is trimmed before the minimum check | `backend/app/schemas/auth.py` |
| Registration email | Valid email syntax; default allowlist is `dau.ac.in` and `daiict.ac.in` (configuration may override it) | `backend/app/schemas/auth.py`, `backend/app/core/config.py` |
| Registration password | 8-100 characters at the schema field; password hashing also rejects more than 72 UTF-8 bytes | `backend/app/schemas/auth.py`, `backend/app/core/security.py` |
| Login | Valid email syntax; password field 1-256 characters; inactive account is refused | `backend/app/schemas/auth.py`, `backend/app/services/auth_service.py` |
| Complaint title | 3-120 characters; title is trimmed and then checked for 3-120 non-whitespace characters | `backend/app/schemas/complaint.py` (`ComplaintCreate`) |
| Complaint description | 10-2,000 characters; trimmed before non-whitespace length checks | `backend/app/schemas/complaint.py` (`ComplaintCreate`) |
| Complaint department/location | `department_id > 0`; `floor_id > 0` when supplied; text limits are hostel 100, wing 50, floor 20. `HOSTEL_COMPLAINT_REQUIRES_FLOOR_ID` defaults to `true` | `backend/app/schemas/complaint.py`, `backend/app/core/config.py`, complaint service |
| Staff status | Accepted status values are `in_progress` and `resolved`; status remark is required, 1-2,000 characters, then trimmed and checked for non-whitespace content | `backend/app/schemas/staff.py` (`StaffComplaintStatusUpdate`) |
| Staff complaint path ID | Integer from 1 to 2,147,483,647 | `backend/app/api/v1/endpoints/staff.py` |
| Residence declaration | Positive `floor_id`; unknown or inactive floor returns 422; successful declaration returns the residence to `pending` | `backend/app/schemas/residence.py`, `backend/app/services/residence_service.py` |
| Residence decision | `approve` or `reject`; optional remark up to 2,000 characters; rejection requires a non-blank remark; second decision returns 409 | `backend/app/schemas/residence.py`, `backend/app/services/residence_service.py` |
| Feedback edge case | Strict integer rating 1-5; optional comment is trimmed and limited to 500 characters; owner-only and resolved-only; one submission per complaint lifetime | S5-08 PR #163, `backend/tests/test_sprint5_feedback.py` (separate branch; not yet in `main`) |

## 2. Equivalence-class tables

Each class has a stable ID, input partition, validity, and expected observable result. A test case in Section 4 names the class IDs it covers.

### 2.1 Registration

| Class ID | Description / input partition | Valid? | Expected result |
|---|---|---|---|
| REG-V01 | New account; name 2-100 non-whitespace chars; valid email at an allowed institute domain; password 8-72 UTF-8 bytes | Valid | 201; account is a student; password is hashed; no password/hash is returned |
| REG-I01 | Malformed email or missing email | Invalid | 422 validation response |
| REG-I02 | Email domain outside configured allowlist | Invalid | 422; registration is refused |
| REG-I03 | Email already belongs to an account | Invalid | 409 duplicate-account response |
| REG-I04 | Name shorter than 2 after trimming, blank name, or missing required field | Invalid | 422 validation response |
| REG-I05 | Password shorter than 8, whitespace-only, or over 72 UTF-8 bytes | Invalid | 422 validation response; no account is created |
| REG-I06 | Client attempts to submit a role or another forbidden extra field | Invalid | 422; client cannot self-assign a role |

### 2.2 Login

| Class ID | Description / input partition | Valid? | Expected result |
|---|---|---|---|
| LOG-V01 | Correct credentials for an active account | Valid | 200; bearer token and safe user profile returned |
| LOG-I01 | Wrong password or unknown account | Invalid | Generic 401 response; response does not reveal whether the email exists |
| LOG-I02 | Correct password for inactive account | Invalid | 403; no authenticated session is issued |
| LOG-I03 | Missing or malformed email/password fields | Invalid | 422 validation response |

### 2.3 Complaint creation and tracking

| Class ID | Description / input partition | Valid? | Expected result |
|---|---|---|---|
| CMP-V01 | Title 3-120 chars and description 10-2,000 chars after trimming; active department; valid optional canonical location | Valid | 201; one complaint and initial tracking ID/history event are created |
| CMP-I01 | Title shorter than 3 after trimming, including blank/whitespace-only | Invalid | 422; no complaint is created |
| CMP-I02 | Title longer than 120 characters | Invalid | 422; no complaint is created |
| CMP-I03 | Description shorter than 10 or longer than 2,000 characters after trimming | Invalid | 422; no complaint is created |
| CMP-I04 | Missing title, description or department; non-positive department/floor ID; forbidden extra field | Invalid | 422 validation response |
| CMP-I05 | Department does not exist or is inactive | Invalid | 404 for unknown department; 400 for inactive department |
| CMP-I06 | Unknown/inactive canonical floor or Hostel complaint missing required `floor_id` | Invalid | Request is rejected; no complaint is created |
| TRK-V01 | Authenticated owner reads own complaint, list and permitted history | Valid | 200; only that owner's records are returned |
| TRK-I01 | Another student requests the complaint ID; compare with a nonexistent ID | Invalid | Non-disclosing 404 for both; no owner data or history is leaked |
| TRK-I02 | Anonymous caller or malformed/non-positive complaint ID | Invalid | 401 without authentication; 422 for invalid path ID |

### 2.4 Staff complaint status update

| Class ID | Description / input partition | Valid? | Expected result |
|---|---|---|---|
| STF-V01 | In-scope active staff advances `submitted` to `in_progress` with a non-blank remark | Valid | 200; status and one history row are updated atomically |
| STF-V02 | In-scope active staff advances `in_progress` to `resolved` with a non-blank remark | Valid | 200; status, `resolved_at` and history are updated |
| STF-I01 | Illegal lifecycle transition (for example `submitted` directly to `resolved`) | Invalid | 409; status and history remain unchanged |
| STF-I02 | Remark missing, empty, whitespace-only or over 2,000 characters | Invalid | 422; no status change or history row |
| STF-I03 | Student/anonymous caller, wrong department, unassigned/wrong-hostel staff | Invalid | 401/403 for authentication/role failure; 404 for out-of-scope complaint to avoid disclosure |
| STF-NA01 | Requested target status is `rejected` | Not applicable in current release snapshot | `rejected` is not in `StaffUpdateStatus` (`Literal["in_progress", "resolved"]`); expect schema rejection, and report Reject as **NOT APPLICABLE - NOT IN RELEASE** rather than a pass |

### 2.5 Residence declaration and verification

| Class ID | Description / input partition | Valid? | Expected result |
|---|---|---|---|
| RES-V01 | Student declares an active canonical floor with positive `floor_id` | Valid | 200; residence is pending and previous decision metadata is cleared |
| RES-I01 | Missing, zero or negative `floor_id` | Invalid | 422; no residence is created or changed |
| RES-I02 | Unknown or inactive floor ID | Invalid | 422 with `Unknown or inactive floor_id.`; no residence is created or changed |
| RES-V02 | Authorized Hostel staff/admin approves a pending in-scope residence | Valid | 200; status becomes `verified`, verifier and timestamp are recorded |
| RES-V03 | Authorized Hostel staff/admin rejects a pending in-scope residence with a non-blank remark | Valid | 200; status becomes `rejected`, remark/verifier/time are recorded |
| RES-I03 | Reject decision has no remark, empty remark or whitespace-only remark | Invalid | 422; residence remains pending |
| RES-I04 | Remark exceeds 2,000 characters | Invalid | 422 validation response |
| RES-I05 | Unauthorized role, wrong-hostel staff, unknown residence ID, or second decision | Invalid | 401/403 for authentication/role; 404 for missing/out-of-scope residence; 409 if already decided |

### 2.6 Release-edge checks: feedback and HMC

| Class ID | Description / input partition | Valid? | Expected result |
|---|---|---|---|
| FB-V01 | Owner submits strict integer rating 1-5 for a resolved complaint; optional trimmed comment is 0-500 chars | Valid | 201 once; GET returns saved feedback; comment is normalized |
| FB-I01 | Rating 0, 6, string, float, boolean or null | Invalid | 422; no feedback row is written |
| FB-I02 | Trimmed comment exceeds 500 characters | Invalid | 422; no feedback row is written |
| FB-I03 | Non-owner, unresolved complaint, duplicate submission or resubmission after reopen/re-resolve | Invalid | 404 for non-owner; 409 for lifecycle/duplicate conflict |
| FB-I04 | Two simultaneous PostgreSQL submissions for one complaint | Concurrency edge | Exactly one 201 and one 409; exactly one row exists |
| HMC-V01 | Verified eligible student reads a published complaint in their own hostel scope | Valid | Complaint is visible only within the permitted verified hostel/wing/floor scope |
| HMC-I01 | Non-member, other hostel, inactive mapping, unverified/unmapped residence or guessed complaint ID | Invalid | Complaint is hidden with the documented non-disclosing response; no cross-hostel leak |

## 3. Boundary-value matrix

The values below come from the current schema/service constraints, not guessed defaults. Each value is a separate input vector in Section 4.

| Field | Lower / upper boundary vectors | Expected result |
|---|---|---|
| Registration name | 1, 2, 100, 101 characters after trimming | 1 invalid; 2 and 100 valid; 101 invalid |
| Registration password | 7, 8 characters; 72 and 73 UTF-8 bytes | 7 invalid; 8 valid; 72 bytes accepted by the hashing limit; 73 bytes rejected |
| Complaint title | 0, 1, 2, 3, 120, 121 characters after trimming | 0, 1 and 2 invalid; 3 and 120 valid; 121 invalid |
| Complaint description | 0, 9, 10, 2,000, 2,001 characters after trimming | 0 and 9 invalid; 10 and 2,000 valid; 2,001 invalid |
| Staff status remark | missing/0, 1, 2,000, 2,001 characters; whitespace-only | missing/0/whitespace-only invalid; 1 and 2,000 valid; 2,001 invalid |
| Residence decision remark | missing/0, 1, 2,000, 2,001 characters | reject requires a non-blank value; 1 and 2,000 valid; 2,001 invalid; optional for approve |
| Feedback rating | 0, 1, 5, 6; also `"3"`, `3.0`, `true`, `null` | 1 and 5 valid; all other listed values invalid |
| Feedback comment after trim | 0, 1, 500, 501 characters | 0 normalizes to null; 1 and 500 valid; 501 invalid |
| Positive identifiers | 0, 1, maximum signed 32-bit integer (2,147,483,647), then 2,147,483,648 | 0 invalid; 1 and 2,147,483,647 valid at path/query schema level; larger value invalid |

**Important distinction:** staff remarks are subject to both raw Pydantic `max_length=2000` and trimming/non-blank validation. The boundary tests use exactly 2,000 raw characters for the maximum accepted case; they do not assume a padded 2,001-character string becomes acceptable after trimming.

## 4. Test-case table - one row per input/action

The Actual column is intentionally not populated with invented staging outcomes. `Not run on staging` is the current actual staging result. Where a named automated test exists, its name is recorded as a local regression reference; the supplied 30 November bundle preserves suite totals, not a per-case result record for each row.

### 4.1 Registration and login

| TC ID | Inputs / action | Classes covered | Expected result | Actual result / evidence | Staging status |
|---|---|---|---|---|---|
| AUTH-01 | Register new user with name `Jo`, `jo@dau.ac.in`, password of 8 ASCII chars | REG-V01 | 201; student role; no password/hash in response | Exact 8-character vector not separately recorded in supplied run; local reference `test_student_registration_success` uses a valid account | NOT RUN |
| AUTH-02 | Register with malformed email `not-an-email` | REG-I01 | 422 | No per-case staging output or named malformed-email run supplied | NOT RUN |
| AUTH-03 | Register with `person@gmail.com` | REG-I02 | 422 | Local auth suite: rejects non-campus domain | NOT RUN |
| AUTH-04 | Register same institute email twice | REG-I03 | First 201; second 409 | Local auth suite: duplicate email | NOT RUN |
| AUTH-05 | Register with a 7-character password | REG-I05 | 422; no user created | Local auth suite: short password rejected | NOT RUN |
| AUTH-05A | Register with an 8-character ASCII password and a new institute email | REG-V01 | 201 | Schema boundary is 8; no exact 8-character staging result supplied | NOT RUN |
| AUTH-05B | Register with a 72-byte ASCII password and a new institute email | REG-V01 | 201 | Hashing boundary is 72 UTF-8 bytes; no exact 72-byte result supplied | NOT RUN |
| AUTH-05C | Register with a 73-byte ASCII password and a new institute email | REG-I05 | 422; no user created | Source validator caps passwords at 72 UTF-8 bytes; no per-case staging output supplied | NOT RUN |
| AUTH-06 | Register with client-supplied `role: admin` | REG-I06 | 422; role escalation rejected | Local auth suite: injected role rejected | NOT RUN |
| AUTH-07 | Login with correct active-account credentials | LOG-V01 | 200; bearer token and safe profile | Local auth suite: successful login | NOT RUN |
| AUTH-08 | Login with wrong password | LOG-I01 | Generic 401 | Local auth suite: invalid password | NOT RUN |
| AUTH-09 | Login with unknown email | LOG-I01 | Same generic 401 as wrong password | Local auth suite: unknown email | NOT RUN |
| AUTH-10 | Login with correct password after account is deactivated | LOG-I02 | 403; no session | Local auth suite: inactive account blocked | NOT RUN |

### 4.2 Complaint creation and tracking

| TC ID | Inputs / action | Classes covered | Expected result | Actual result / evidence | Staging status |
|---|---|---|---|---|---|
| CMP-00 | Create complaint with empty title (`""`) | CMP-I01 | 422; no complaint created | No exact empty-title result in supplied evidence | NOT RUN |
| CMP-01 | Create complaint with title length 1 (`a`) | CMP-I01 | 422; no complaint created | No exact 1-character result in supplied evidence | NOT RUN |
| CMP-01A | Create complaint with title length 2 (`aa`), valid description and active department | CMP-I01 | 422; no complaint created | Local complaint suite: title below minimum | NOT RUN |
| CMP-02 | Create complaint with title length 3 (`abc`) | CMP-V01 | 201; title normalized and stored | No exact 3-character boundary result in supplied evidence | NOT RUN |
| CMP-03 | Create complaint with title length 120 | CMP-V01 | 201 | No exact 120-character boundary result in supplied evidence | NOT RUN |
| CMP-04 | Create complaint with title length 121 | CMP-I02 | 422; no complaint created | Local complaint suite: title above maximum | NOT RUN |
| CMP-05 | Create complaint with description length 9 | CMP-I03 | 422; no complaint created | Local complaint suite: description below minimum | NOT RUN |
| CMP-06 | Create complaint with description length 10 | CMP-V01 | 201 | No exact 10-character boundary result in supplied evidence | NOT RUN |
| CMP-07 | Create complaint with description length 2,000 | CMP-V01 | 201 | No exact 2,000-character boundary result in supplied evidence | NOT RUN |
| CMP-08 | Create complaint with description length 2,001 | CMP-I03 | 422; no complaint created | Local complaint suite: description above maximum | NOT RUN |
| CMP-09 | Create complaint for an inactive department | CMP-I05 | 400; no complaint created | Local complaint suite: inactive department rejected | NOT RUN |
| CMP-10 | Create complaint for an unknown department | CMP-I05 | 404; no complaint created | Local complaint suite: unknown department rejected | NOT RUN |
| TRK-01 | Student A creates a complaint; Student A lists own complaints | TRK-V01 | 200; own complaint present | Local complaint suite: student list isolation | NOT RUN |
| TRK-02 | Student B lists Student A's complaint | TRK-I01 | Student A's complaint absent; no cross-owner leak | Local complaint suite: student list isolation; bundle-level owner-isolation coverage is also reported | NOT RUN |
| TRK-03 | Different student requests Student A's complaint detail/history by ID | TRK-I01 | Same 404 shape as missing ID | Historical report says owner-only detail/history checks passed; no per-case response capture supplied | NOT RUN |

### 4.3 Staff status update

| TC ID | Inputs / action | Classes covered | Expected result | Actual result / evidence | Staging status |
|---|---|---|---|---|---|
| STF-01 | `submitted` -> `in_progress`, remark length 1 (`x`) | STF-V01 | 200; one history row with remark | Local lifecycle suite: submitted to in-progress uses a longer valid remark; 1-char boundary not separately recorded | NOT RUN |
| STF-02 | `in_progress` -> `resolved`, remark length 2,000 | STF-V02 | 200; resolved timestamp and history row | Local lifecycle suite: in-progress to resolved; 2,000-char boundary not separately recorded | NOT RUN |
| STF-03 | Status `submitted` -> `resolved` directly | STF-I01 | 409; no status/history mutation | Local lifecycle suite: illegal transition returns 409 | NOT RUN |
| STF-04 | Status update with missing remark | STF-I02 | 422; no mutation | Boundary vector derived from `StaffComplaintStatusUpdate`; no per-case run output supplied | NOT RUN |
| STF-05 | Status update with empty remark (`""`) | STF-I02 | 422; no mutation | Schema rejects blank after trimming; no per-case run output supplied | NOT RUN |
| STF-05A | Status update with whitespace-only remark (`"   "`) | STF-I02 | 422; no mutation | Schema validator rejects whitespace-only content after trimming | NOT RUN |
| STF-06 | Status update with 2,001-character remark | STF-I02 | 422; no mutation | Field maximum is 2,000; no per-case run output supplied | NOT RUN |
| STF-07 | IT staff updates a Hostel complaint | STF-I03 | 404; complaint remains unchanged | Local lifecycle suite: cross-department access returns 404 | NOT RUN |
| STF-08 | Student or anonymous caller calls staff status route | STF-I03 | 403 for student; 401 for anonymous caller | Role dependency in staff route; exact staging output not supplied | NOT RUN |
| STF-09 | Staff submits target status `rejected` | STF-NA01 | 422 schema rejection; record Reject as NOT APPLICABLE - NOT IN RELEASE | Current `StaffUpdateStatus` is `Literal["in_progress", "resolved"]` | NOT RUN |

### 4.4 Residence declaration and verification

| TC ID | Inputs / action | Classes covered | Expected result | Actual result / evidence | Staging status |
|---|---|---|---|---|---|
| RES-01 | Student declares an active floor with `floor_id: 1` (use a known active fixture ID on staging) | RES-V01 | 200; status `pending` | Local bundle reports residence declaration and invalid-location checks; exact staging ID must be selected at run time | NOT RUN |
| RES-02 | Student declares with `floor_id: 0` | RES-I01 | 422; no residence change | Schema requires `floor_id > 0`; no per-case staging output supplied | NOT RUN |
| RES-03 | Student declares with unknown/inactive positive floor ID | RES-I02 | 422 `Unknown or inactive floor_id.` | Service implementation confirms this response; no staging request captured | NOT RUN |
| RES-04 | Authorized Hostel staff approves pending in-scope residence | RES-V02 | 200; status `verified`, verifier/time recorded | Historical bundle reports authorized residence decision checks; the repeat-decision conflict test includes first approval | NOT RUN |
| RES-05 | Authorized Hostel staff rejects pending residence with 1-character remark | RES-V03 | 200; status `rejected` and remark saved | Decision schema and service support this; no 1-character staging result supplied | NOT RUN |
| RES-06 | Reject residence with missing/blank/whitespace-only remark | RES-I03 | 422; residence remains pending | ResidenceDecision validation enforces a remark for rejection; no per-case staging output supplied | NOT RUN |
| RES-07 | Reject residence with 2,000-character remark | RES-V03 | 200; status rejected and remark saved | Schema permits up to 2,000; no per-case staging output supplied | NOT RUN |
| RES-07A | Reject residence with 2,001-character remark | RES-I04 | 422 | Schema maximum is 2,000; no per-case staging output supplied | NOT RUN |
| RES-08 | Second decision against an already decided residence | RES-I05 | 409; stored decision remains unchanged | Local residence suite: repeat decision returns 409 | NOT RUN |
| RES-09 | Wrong-hostel staff decides a residence outside assigned scope | RES-I05 | 404; no change | Historical bundle reports residence queue scope checks; no separate staging response supplied | NOT RUN |

### 4.5 Source-test index for local regression references

The Section 4 local references map to these test modules on the current source snapshot: `backend/tests/test_auth.py` (registration/login); `backend/tests/test_complaints.py` (complaint validation and student list isolation); `backend/tests/test_complaint_lifecycle_service.py` (staff transitions and department scope); and the Sprint 3 residence concurrency test module. These are source references, not claims that each vector was individually captured in the 30 November bundle.

\newpage

### 4.6 Feedback and HMC release-edge checks

| TC ID | Inputs / action | Classes covered | Expected result | Actual result / evidence | Staging status |
|---|---|---|---|---|---|
| FB-01 | Owner submits rating 1 for a resolved complaint | FB-V01 | 201; GET returns saved record | Cross-branch PR #163 CI on `d8821fc` passed the backend suite (948 passed, 9 skipped); the feedback lifecycle test covers resolved-only/lifetime behavior | NOT RUN |
| FB-02 | Owner submits rating 0 | FB-I01 | 422; no feedback row | Cross-branch PR #163 CI strict-rating parameter test passed | NOT RUN |
| FB-02A | Owner submits rating 1 | FB-V01 | 201 | PR #163 CI lifecycle test submits a valid rating; not a staging result | NOT RUN |
| FB-02B | Owner submits rating 5 | FB-V01 | 201 | PR #163 CI lifecycle test covers a valid rating; not a staging result | NOT RUN |
| FB-02C | Owner submits rating 6 | FB-I01 | 422; no feedback row | Cross-branch PR #163 CI strict-rating parameter test passed | NOT RUN |
| FB-02D | Owner submits rating as string `"3"` | FB-I01 | 422; no feedback row | Cross-branch PR #163 CI strict-rating parameter test passed | NOT RUN |
| FB-02E | Owner submits rating as float `3.0` | FB-I01 | 422; no feedback row | Cross-branch PR #163 CI strict-rating parameter test passed | NOT RUN |
| FB-02F | Owner submits rating as boolean `true` | FB-I01 | 422; no feedback row | Cross-branch PR #163 CI strict-rating parameter test passed | NOT RUN |
| FB-02G | Owner submits rating as `null` | FB-I01 | 422; no feedback row | Cross-branch PR #163 CI strict-rating parameter test passed | NOT RUN |
| FB-03 | Owner submits empty/whitespace-only optional comment | FB-V01 | 201; comment normalizes to null | Source contract normalizes blank comments; no specific zero-length staging result supplied | NOT RUN |
| FB-03A | Owner submits 1-character comment | FB-V01 | 201; comment saved | No exact 1-character CI or staging result supplied | NOT RUN |
| FB-03B | Owner submits 500-character comment with surrounding whitespace | FB-V01 | 201; stored comment is trimmed to 500 characters | Cross-branch PR #163 CI comment-boundary test passed | NOT RUN |
| FB-03C | Owner submits 501-character comment after trimming | FB-I02 | 422; no feedback row | 500 is the enforced max; a separate 501 test is not in the recorded CI log | NOT RUN |
| FB-04 | Two concurrent PostgreSQL requests submit feedback for one resolved complaint | FB-I04 | Exactly one 201 and one 409; one row | Cross-branch PR #163 PostgreSQL CI: 21 passed, 57 deselected; the concurrent feedback insert-race case passed | NOT RUN |
| HMC-01 | Verified resident accesses eligible published complaint in own hostel | HMC-V01 | Visible only within allowed scope | Supplied local evidence reports HMC visibility/routing checks; HMC PostgreSQL smoke 33/33 | NOT RUN |
| HMC-02 | Unverified or other-hostel student guesses complaint ID | HMC-I01 | Non-disclosing 404; no leak | Supplied local evidence reports HMC visibility/routing checks; not a staging test | NOT RUN |

## 5. Recorded execution evidence (not staging)

### 5.1 Uploaded clean-bundle runs - 30 November 2026

Evidence source: uploaded `CCMS_Final_Clean (1).zip`, `verification/CLEAN_VERIFICATION_REPORT.md`, plus the bundled logs referenced by that report. These totals are historical local integration evidence, not staging results and not per-row outcomes for Section 4.

| Run | Recorded result | Environment |
|---|---:|---|
| Backend pytest, clean HMC tree | 979 passed, 8 skipped, 9 warnings; 419.83 s | Local isolated test environment, in-memory SQLite |
| Backend pytest after proposed patch-07 overlay | 983 passed, 8 skipped, 9 warnings; 124.38 s | Local isolated test environment, in-memory SQLite |
| Browser regression | 37 passed, 1 skipped, 0 failed; 215.91 s | Local browser at `http://127.0.0.1:8020`, disposable test data, mock email |
| PostgreSQL-only pytest files | 34 passed | Disposable local PostgreSQL 16 |
| HMC PostgreSQL smoke | 33/33 checks passed | Disposable local PostgreSQL 16 |

The historical JUnit timestamps were 30 November 2026, 20:04:55 IST (backend) and 19:47:48 IST (Playwright). The test operator is not identified in the supplied artifacts. Do not attribute these runs to Yash.

### 5.2 Feedback backend cross-branch CI - 2 December 2026

The earlier PR #153 was closed unmerged. The current feedback backend work is in **PR #163**, branch `sprint-5/yash-s5-08-feedback-api`, head commit `d8821fc87080b0632fc180356204a97f1d3011cc`.

- GitHub Actions **Backend CI** completed successfully on that commit.
- Backend test suite: **948 passed, 9 skipped, 10 warnings**. This run includes `backend/tests/test_sprint5_feedback.py`, including owner/lifecycle, strict rating and comment validation tests.
- PostgreSQL migration/test job: **21 passed, 57 deselected**. The log shows the concurrent feedback insert-race case passed.
- This is a separate branch/PR, not part of the S5-31 branch and not staging. Do not describe it as a S5-31 local or staging run. It is cited only to make the feedback dependency traceable.

**Exact commands and location for reproduction (from the S5-08 branch, not from this S5-31 checkout):**

```bash
# On sprint-5/yash-s5-08-feedback-api at d8821fc87080b0632fc180356204a97f1d3011cc, from backend/
pytest -q
# CI PostgreSQL-only suite (CI provisions its own disposable database)
pytest -v -rs tests/test_migration_0007_complaint_lifecycle.py \
  tests/test_migration_0011_0012_public_feed.py tests/test_google_auth.py \
  tests/test_sprint3_residence_concurrency.py tests/test_postgresql_concurrency.py \
  -k postgresql --junitxml=postgresql-tests.xml
```

Never point `CCMS_DISPOSABLE_TEST_POSTGRES_URL` at staging or production.



### 5.3 Manual browser execution supplied by test operator - 3 December 2026

The test operator supplied a separate local manual browser run after the historical bundle was documented. This run is recorded here for traceability but is **not staging evidence**.

- Operator: **Yash Vaghela**
- Environment: local host
- Complaint ID: **CMP-4**
- Residence request ID: **R-1**
- Applicable manual cases: **26**
- Result: **26 passed, 0 failed, 0 blocked**
- Evidence: screenshots supplied with the manual run and indexed in the companion evidence deck as IMG-01 through IMG-12.
- Exact application SHA and exact Chrome version were not captured.

The manual run confirms the four feature workflows and role/access checks listed in the supplied test checklist at local runtime. It does not change the staging status of Section 4: those rows remain **NOT RUN** until the named staging release candidate is exercised with its deployed SHA and staging-specific evidence.

## 6. Outstanding staging execution checklist

This PR remains a draft until the following are completed on the named staging release candidate:

- [ ] Record the actual backend/frontend deployment SHAs and dedicated student, Hostel-staff and admin account aliases (never passwords).
- [ ] Run each applicable Section 4 vector on staging; capture separate response and persisted-state results plus timestamp, operator, role, browser, database environment, deployed SHA and dated screenshots or sanitized logs.
- [ ] Keep Reject `NOT APPLICABLE - NOT IN RELEASE` unless it is in the deployed staff schema. Test feedback only after S5-08 PR #163 is merged/deployed; otherwise record it as unavailable in that candidate.
- [ ] Regenerate this PDF from the final evidence and remove DRAFT only after all applicable staging cases have real results.

**Current outcome:** design and historical/cross-branch test evidence are documented; **staging system-test sign-off is pending**. No merge or release approval is implied.


This PR remains a draft until the following are completed on the named staging release candidate:

- [ ] Record the actual backend/frontend deployment SHAs and dedicated student, Hostel-staff and admin account aliases (never passwords).
- [ ] Run each applicable Section 4 vector on staging; capture separate response and persisted-state results plus timestamp, operator, role, browser, database environment, deployed SHA and dated screenshots or sanitized logs.
- [ ] Keep Reject `NOT APPLICABLE - NOT IN RELEASE` unless it is in the deployed staff schema. Test feedback only after S5-08 PR #163 is merged/deployed; otherwise record it as unavailable in that candidate.
- [ ] Regenerate this PDF from the final evidence and remove DRAFT only after all applicable staging cases have real results.

**Current outcome:** design and historical/cross-branch test evidence are documented; **staging system-test sign-off is pending**. No merge or release approval is implied.
