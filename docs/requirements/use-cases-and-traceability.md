# CCMS use cases and requirement traceability

**Prepared for:** Sprint 5 requirements reconciliation  
**Source backlog:** `Documents/CCMS_User_Stories.pdf` (User Stories 1–17)  
**Status:** Traceability baseline; verify feature gates against the final release candidate before submission.

## 1. Functional requirement summary

| ID | Functional requirement | Product story | Primary verification |
|---|---|---|---|
| FR-01 | Authenticate campus users and enforce role-based access | US-1 | BB-01, BB-02 |
| FR-02 | Accept a complaint with required details and issue a tracking identifier | US-2, US-4 | BB-03 |
| FR-03 | Suggest a relevant complaint category while allowing user selection | US-3 | BB-03 |
| FR-04 | Let the complainant view complaint status, history and permitted search results | US-5, US-11 | BB-04 |
| FR-05 | Let the complainant and in-scope department authority exchange append-only comments | US-6 | Check integration PRs and BB-05 |
| FR-06 | Generate and deliver notifications for configured complaint events | US-7 | Deferred unless implemented and verified in release |
| FR-07 | Let in-scope staff process assigned complaints through permitted status transitions | US-8 | BB-05 |
| FR-08 | Escalate overdue complaints to configured higher authority | US-9 | Verify HMC escalation integration and policy |
| FR-09 | Route complaints to the department associated with the selected category | US-10 | BB-03 |
| FR-10 | Search/filter complaints within the caller's authorized scope | US-11 | BB-04 |
| FR-11 | Reassign complaints with recorded reason and authorization | US-12 | Deferred unless implemented and verified |
| FR-12 | Show authorized complaint analytics and workload metrics | US-13 | Admin regression; feedback summary is separate PR #116 |
| FR-13 | Allow an authorized administrator to configure system categories, departments and roles | US-14 | Deferred unless implemented and verified |
| FR-14 | Detect possible duplicate complaints without leaking inaccessible records | US-15 | Existing ML and privacy tests; verify final release SHA |
| FR-15 | Allow complaint reopen and owner feedback after resolution, once per complaint | US-16 | S5-08 API tests; dependent UI #119 / summary #116 |
| FR-16 | Protect identity for institute-approved confidential complaint categories | US-17 | Requires approved institute policy and verified implementation |

## 2. Use cases

### UC-01 — Register and sign in

**Primary actor:** Campus user  
**Precondition:** User has a valid institute identity and is not already registered with the same email.  
**Main flow:** User opens registration, enters required details, submits; the system validates the details and initiates the configured verification flow; user signs in with valid credentials; the system establishes a session with the correct role.  
**Alternates:** Invalid fields, duplicate account, invalid credentials, unverified/inactive account or unauthorized role.  
**Postcondition:** Authenticated user can access only the functions granted to their role.  
**Stories / tests:** US-1; BB-01, BB-02.

### UC-02 — Submit and track a complaint

**Primary actor:** Student  
**Precondition:** Student is authenticated.  
**Main flow:** Student enters complaint title, description, category and applicable canonical location; system validates required fields, routes the complaint and returns a tracking identifier; student opens their own complaint and views status/history.  
**Alternates:** Missing/invalid fields, invalid location, unavailable routing target, another user's complaint ID.  
**Postcondition:** One valid complaint is stored and visible to its owner and authorized handlers only.  
**Stories / tests:** US-2, US-3, US-4, US-5, US-10, US-11; BB-03, BB-04.

### UC-03 — Process a complaint

**Primary actor:** Department staff  
**Precondition:** Staff account is active and assigned to the complaint's department; Hostel staff must also satisfy configured hostel scope.  
**Main flow:** Staff opens an assigned complaint, reviews its details and records an allowed status transition with required remark; system records the transition and history.  
**Alternates:** Unassigned or out-of-scope staff, illegal transition, missing remark, feature-gated Reject status.  
**Postcondition:** Only an authorized transition is committed; denied access does not disclose a complaint outside scope.  
**Stories / tests:** US-8; BB-05.

### UC-04 — Declare and verify residence

**Primary actor:** Student; Hostel staff/admin as reviewer  
**Precondition:** Student is authenticated and chooses an active canonical hostel, wing and floor.  
**Main flow:** Student submits residence declaration; system records pending verification; authorized reviewer checks the declaration and approves/rejects it.  
**Alternates:** Inactive or unknown location, incomplete hierarchy, unauthorized reviewer, wrong-hostel assignment.  
**Postcondition:** Hostel-specific visibility is granted only to a valid verified residence under the active policy.  
**Stories / tests:** US-1 and hostel-scoping acceptance criteria; BB-06, BB-09.

### UC-05 — Submit feedback on a resolved complaint

**Primary actor:** Complaint owner  
**Precondition:** The caller is the student who owns a complaint whose status is `resolved`.  
**Main flow:** Student requests the feedback state; system returns existing feedback or null; student submits an integer rating 1–5 and optional comment; system saves one feedback record and returns it.  
**Alternates:** Not resolved, non-owner, malformed rating, overlong trimmed comment, duplicate submission or concurrent duplicate insert.  
**Postcondition:** Exactly one feedback row can exist for a complaint for its lifetime, including after reopening.  
**Stories / tests:** US-16; S5-08; feedback API tests and BB-07/BB-08.

## 3. Sprint / PR / test traceability

| Requirement / story | Sprint task | PR / implementation reference | Test reference | Release status rule |
|---|---|---|---|---|
| FR-01 / US-1 | Auth baseline; S5-25 reset flow is separately owned | Existing auth implementation; #117 is S5-25 | BB-01, BB-02 | Verify against release SHA |
| FR-02–04 / US-2–5 | Complaint submission and tracking | Existing complaint routes | BB-03, BB-04 | Verify route and access behaviour |
| FR-05 / US-6 | S5-05/S5-06 comments | #115 backend and assigned frontend PRs | BB-05 / comments regression | Do not mark live until dependencies merge |
| FR-07 / US-8 | Lifecycle / optional Reject | #144 is feature-gated in the S5-07 privacy suite | BB-05 | Check `rejected` is actually present in release schema |
| FR-08 / US-9 | HMC escalation | Separate escalation patches / owner PRs | Release HMC tests | Check merge and enabled config |
| FR-10–11 / US-11 | Search and scoped queues | Existing search/hostel-scope code | BB-04 | Check authorization boundaries |
| FR-12 / US-13 | S5-10 feedback summary | #116 (separate admin feature) | Admin metrics tests by owner | Requires approved feedback API |
| FR-14 / US-15 | ML duplicate detection | #90 evaluation; production duplicate flow | Existing ML / privacy suite | Reproduce on release SHA |
| FR-15 / US-16 | S5-08 feedback backend | This PR; migration #110 already merged; dependent UI #119 | `test_sprint5_feedback.py`, PostgreSQL race case, BB-07/BB-08 | Backend is proposed until reviewed and merged |
| FR-16 / US-17 | Confidential handling | Policy decision required | Privacy/security tests | Do not claim complete without approved policy |

## 4. Deferred / policy-dependent scope

The product backlog includes notifications (US-7), reassignment (US-12), broader system configuration (US-14) and confidential categories (US-17). The Sprint 5 plan's future-work list also identifies attachments, reassignment with audit trail, overdue escalation configuration, status notifications, confidential categories, admin configuration and a trained ML category classifier as deferred. Record the specific release decision and owner rather than describing these as delivered.

The Sprint 5 allocation describes a policy change from hostel-wide visibility toward mapped HMC-group visibility. The clean integration ZIP reports 23 groups / 46 mappings; this document does not treat that packaged count as a verified live release result. Confirm the relevant policy patch and seeded mappings are merged and tested before making a production claim.
