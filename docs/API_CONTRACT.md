# CCMS API Contract — v3 (Sprint 3)

**Reviewed:** 30 October 2026 (section 7 synchronized with merged PRs #46, #52 and #53)\
**Code baseline:** latest `main` after PRs #74 and #75, with admin metrics PR #63 integrated.\
**API route version:** `v1` (still `/api/v1`; contract v3 does **not** imply `/api/v3`)\
**Local API origin:** `http://localhost:8000`\
**Versioned API base:** `http://localhost:8000/api/v1`\
**OpenAPI:** `http://localhost:8000/openapi.json` and `/docs` when `ENABLE_API_DOCS` is enabled\
**Contract status:** v3 was merged in PR #43. This integrated revision keeps the staff coverage endpoint (#75) and the admin metrics endpoints from PR #63. **Final release (Nov 2026):** the Sprint 4 hostel-wide "Model 2" student feed (#74) is replaced by **HMC group visibility** (7.8, 7.10, 7.11, section 8 and section 11; policy and migration notes in `docs/HMC_GROUP_POLICY.md`).

## 1. Source and availability rules

This document was prepared by reading the route, schema and service code on `main`, not by a running-server or deployment smoke test.

- **[MAIN]** Route and schema exist on `main` at the commit above. A working deployment also requires correct configuration, database migrations (`alembic upgrade head`, currently through `0012`) and other dependencies.
- **[S3-PLANNED]** Historical marker for routes not yet implemented. The three admin-metrics endpoints in section 7.9 are now `[MAIN]`.
- **[DECISION-PENDING]** Intended behavior requires explicit team agreement before treating it as final. *(No design decisions are open in this revision; see section 11.)*

**Authoritative sources:**

- [Current contract](https://github.com/TakshChauhan/Campus-Complaint-Management-System/blob/main/docs/API_CONTRACT.md)
- [Backend router](https://github.com/TakshChauhan/Campus-Complaint-Management-System/blob/main/backend/app/api/v1/router.py)
- [Auth endpoints](https://github.com/TakshChauhan/Campus-Complaint-Management-System/blob/main/backend/app/api/v1/endpoints/auth.py)
- [Student complaint endpoints](https://github.com/TakshChauhan/Campus-Complaint-Management-System/blob/main/backend/app/api/v1/endpoints/complaints.py)
- [Staff complaint endpoints](https://github.com/TakshChauhan/Campus-Complaint-Management-System/blob/main/backend/app/api/v1/endpoints/staff.py)
- [Complaint lifecycle service](https://github.com/TakshChauhan/Campus-Complaint-Management-System/blob/main/backend/app/services/complaint_lifecycle_service.py)
- [Existing schemas](https://github.com/TakshChauhan/Campus-Complaint-Management-System/tree/main/backend/app/schemas)

## 2. API-wide conventions

- JSON request/response bodies unless explicitly marked HTML (Google OAuth callback). Send `Content-Type: application/json` for JSON requests.
- Protected endpoints require `Authorization: Bearer <access_token>`. Roles are `student`, `staff`, `admin`. A deactivated account receives `403` on every protected route.
- Authentication failures normally return `401`, role/assignment failures `403`, and hidden/out-of-scope complaint IDs `404` (do not reveal another department's or student's complaint existence).
- Time fields are ISO 8601 datetime strings. Parse them as dates, rather than requiring a particular textual UTC suffix.
- Success arrays are JSON arrays `[]`, **not** `{items: [...]}` unless explicitly stated.
- Paginated list routes return the total number of matching records (after filters, before pagination) in the `X-Total-Count` header.
- The frontend's `VITE_API_BASE_URL` should be the backend **origin**, e.g. `http://localhost:8000`, because `frontend/src/api/client.ts` adds `/api/v1` itself.
- CORS on `main` allows `GET`, `POST`, `PATCH`, `OPTIONS`, `HEAD`, and the frontend client's `method` type accepts `'GET' | 'POST' | 'PATCH'`. Every Sprint 3 route uses one of these methods, so no CORS or client method change is needed (`PATCH /users/me/residence` in 7.3 is already supported).
- Default response status on unannotated `GET` routes is HTTP 200.
- No server-side logout endpoint is implemented; current frontend removes its stored token on sign-out.

## 3. Endpoint index

| Status | Method | Full path (local) | Access | Purpose / success |
| --- | --- | --- | --- | --- |
| MAIN | GET | `/health` | Public | API liveness + DB state; `200` even if degraded |
| MAIN | GET | `/health/ready` | Public | Readiness; `200` ready or `503` unavailable |
| MAIN | POST | `/api/v1/auth/register` | Public | Create student account; `201` |
| MAIN | POST | `/api/v1/auth/verify-email` | Public | Confirm registration password, then consume email verification token; `200` |
| MAIN | POST | `/api/v1/auth/resend-verification` | Public | Request verification email resend; `200` |
| MAIN | POST | `/api/v1/auth/login` | Public | Password login; `200` |
| MAIN | POST | `/api/v1/auth/google/start` | Public | Start Google sign-in with client challenge; `200` |
| MAIN | GET | `/api/v1/auth/google/callback` | Public / Google redirect | OAuth callback; HTML `200` |
| MAIN | POST | `/api/v1/auth/google/exchange` | Public | Redeem Google handoff ticket; `200` |
| MAIN | POST | `/api/v1/auth/google/link/start` | Authenticated user | Start account linking; `200` |
| MAIN | POST | `/api/v1/auth/google/link/exchange` | Authenticated user | Complete account linking; `200` |
| MAIN | GET | `/api/v1/auth/google/status` | Authenticated user | Linked status; `200` |
| MAIN | GET | `/api/v1/users/me` | Any authenticated role | Current safe profile; `200` |
| FINAL | PATCH | `/api/v1/users/me` | Any authenticated role | Change own `name` only; `200` / `422` (7.21) |
| FINAL | GET | `/api/v1/auth/staff-signup/options` | Public | Departments and hostel → wing pair → floor choices for the Staff sign-up tab; only kinds the admin has opened; `200` / `429` (7.24) |
| FINAL | POST | `/api/v1/auth/register/staff` | Public + admin's code | Department staff or HMC member account; signs in at once; `201` / `403` / `409` / `422` / `429` (7.24) |
| FINAL | GET | `/api/v1/admin/signup-codes` | Admin | Whether staff and HMC sign-up are on; `200` (7.24) |
| FINAL | POST | `/api/v1/admin/signup-codes/{staff\|hmc}/generate` | Admin | New code, shown once; the old one stops working; `200` (7.24) |
| FINAL | POST | `/api/v1/admin/signup-codes/{staff\|hmc}/disable` | Admin | Turn that sign-up off; `204` (7.24) |
| FINAL | GET | `/api/v1/hmc-member/me` | HMC account | The HMC groups (wing pairs) this account handles; `200` (7.22) |
| FINAL | GET | `/api/v1/hmc-member/complaints` | HMC account | Hostel complaints of its groups; `X-Total-Count`; `200` (7.22) |
| FINAL | GET | `/api/v1/hmc-member/complaints/{complaint_id}` | HMC account | One complaint of its groups; `200` / `404` (7.22) |
| FINAL | PATCH | `/api/v1/hmc-member/complaints/{complaint_id}/status` | HMC account | `in_progress` / `resolved` with remark, while with HMC; `200` / `409` (7.22) |
| FINAL | POST | `/api/v1/hmc-member/complaints/{complaint_id}/escalate` | HMC account | Escalate to Hostel staff with a reason; `200` / `409` (7.22) |
| FINAL | GET | `/api/v1/hmc-groups` | Hostel staff (own hostels), admin | HMC groups with linked HMC accounts; `200` (7.23) |
| FINAL | GET | `/api/v1/hmc-groups/accounts` | Hostel staff, admin | All HMC accounts; `200` (7.23) |
| FINAL | POST | `/api/v1/hmc-groups/{group_id}/members` | Hostel staff (own hostels), admin | Link an HMC account; `201` / `409` / `422` (7.23) |
| FINAL | POST | `/api/v1/hmc-groups/{group_id}/members/{user_id}/remove` | Hostel staff (own hostels), admin | Unlink; `204` (7.23) |
| FINAL | GET | `/api/v1/admin/complaints` | Admin | Search all complaints; `X-Total-Count`; `200` (7.20) |
| FINAL | GET | `/api/v1/admin/complaints/{complaint_id}` | Admin | Read-only complaint detail; `200` / `404` (7.20) |
| MAIN | GET | `/api/v1/departments` | Any authenticated role | Active departments; `200` |
| MAIN | POST | `/api/v1/departments/suggest` | Student | Advisory keyword suggestions; `200` |
| MAIN | POST | `/api/v1/complaints/suggest` | Student | Alias for advisory suggestion; `200` |
| MAIN | POST | `/api/v1/complaints/duplicate-suggestions` | Student | Advisory similar-complaint matches; `200` |
| MAIN | POST | `/api/v1/complaints` | Student | Create complaint; `201` |
| MAIN | GET | `/api/v1/complaints/mine` | Student | Search/filter own complaints; `200` |
| MAIN | GET | `/api/v1/complaints/{complaint_id}` | Student (owner only) | Detailed own complaint; `200` |
| MAIN | DELETE | `/api/v1/complaints/{complaint_id}` | Student (owner only) | Delete an eligible complaint within the allowed window, before HMC escalation. `204` / `404` / `409` (6.3.1) |
| MAIN | POST | `/api/v1/complaints/{complaint_id}/reopen` | Student (owner only) | Reopen a resolved complaint; `200` |
| MAIN | GET | `/api/v1/complaints/{complaint_id}/history` | Student owner / same-department staff / admin | Status event array; `200` |
| MAIN | GET | `/api/v1/staff/complaints` | Staff with assigned department | Department queue; `200` |
| MAIN | GET | `/api/v1/staff/complaints/{complaint_id}` | Staff, same department | Department complaint detail; `200` |
| MAIN | PATCH | `/api/v1/staff/complaints/{complaint_id}/status` | Staff, same department | Status transition with remark; `200` |
| MAIN | GET | `/api/v1/locations/hostels` | Any authenticated role | Active hostel → wing → floor tree; `200` |
| MAIN | GET | `/api/v1/users/me/residence` | Student | Own residence and verification state; `200` / `404` |
| MAIN | PATCH | `/api/v1/users/me/residence` | Student | Set or change own residence (→ `pending`); `200` |
| MAIN | GET | `/api/v1/staff/residences` | Hostel-department staff, admin | Residence verification queue; `200` |
| MAIN | POST | `/api/v1/staff/residences/{residence_id}/decision` | Hostel-department staff, admin | Approve/reject a residence; `200` |
| MAIN | POST | `/api/v1/complaints` *(change)* | Student | Adds `floor_id`; response adds `location` and publication fields; see 7.6 |
| MAIN | GET | `/api/v1/feeds/departments/{department_id}` | Any authenticated role | Published feed of a non-Hostel department; `200` |
| FINAL | GET | `/api/v1/feeds/hostel` | Verified resident, Hostel-department staff, admin | Student: own HMC group only (no `scope`) / Hostel staff and admin: every hostel, optional `hostel_id`; `200` (7.8) |
| FINAL | GET | `/api/v1/feeds/hostel/group` | Any authenticated role | Caller's own HMC group label, or why there is none; `200` (7.8.1) |
| MAIN | GET | `/api/v1/feeds/items/{complaint_id}` | Any authenticated role (visibility-scoped) | One feed item the caller may see; `200` / `404` |
| MAIN | GET | `/api/v1/hmc/publication-requests` | Admin, Hostel-department staff | Pending publication queue; `200` |
| MAIN | POST | `/api/v1/hmc/publication-requests/{complaint_id}/decision` | Admin, Hostel-department staff | Approve/reject publication; `200` |
| MAIN | POST | `/api/v1/hmc/complaints/{complaint_id}/unpublish` | Admin; Hostel-department staff for hostel-located complaints | Remove a published complaint from feeds; `200` |
| MAIN | GET | `/api/v1/admin/metrics/resolution` | Admin | Rolling resolution metrics; `200` |
| MAIN | GET | `/api/v1/admin/metrics/summary` | Admin | Counts by status and department; `200` |
| MAIN | GET | `/api/v1/admin/metrics/resolution/by-hostel` | Admin | Resolution metrics grouped by hostel; `200` |
| MAIN | GET | `/api/v1/admin/coverage-gaps` | Admin | Hostels with open complaints and no assigned staff; `200` |
| MAIN | GET | `/api/v1/staff/me/hostels` | Staff with assigned department | Caller's own hostel scope for the staff dashboard; `200` |

The route index above includes the Sprint 4 coverage-gaps endpoint and the newly integrated admin-metrics endpoints. See section 7 for current behavior.

**Not on `main`:** no admin complaint-management routes and no metrics route. `calculate_rolling_resolution_metrics` and `ResolutionMetricsResponse` exist in services/schemas only. `get_public_complaints_feed` and `PublicComplaintFeedItem` also still exist but are not used by any route; the feed routes use `FeedItem` / `HostelFeedItem` (7.1). **`PublicComplaintFeedItem` includes `description` and must not be exposed** (see section 8).

## 4. Shared schemas (TypeScript reference)

These represent response-model fields, not necessarily all usable request fields. Fields with defaults can appear as `null`/default values. Do not inject read-only fields into request bodies.

```ts
type Role = 'student' | 'staff' | 'admin' | 'hmc'; // 'hmc' = Hostel Management Committee account (7.22)

type ComplaintStatus = 'submitted' | 'in_progress' | 'resolved' | 'reopened';
// Response `status` fields are plain strings in Pydantic; these four values are the ones
// the lifecycle service writes. Staff queue `status` filter accepts exactly these four.

interface UserSafeResponse {
  id: number;
  name: string;
  email: string;
  role: Role;
  is_active: boolean;
  email_verified: boolean;
  email_verified_at: string | null;
  email_verification_required: boolean;
  google_linked: boolean;
  department_id: number | null;
  created_at: string;
  message: string | null;
}

interface TokenResponse {
  access_token: string;
  token_type: string; // usually 'bearer'
  expires_in: number; // seconds; currently default 86400, config-dependent
  user: UserSafeResponse;
}

interface DepartmentResponse {
  id: number;
  name: string;
  description: string | null;
  is_active: boolean;
}

interface SuggestionResponse {
  status: 'provisional_advisory' | 'uncertain' | 'error_fallback';
  version: string;
  suggestions: {
    department_id: number;
    department_name: string;
    confidence_score: number; // 0..1
    rationale: string | null;
  }[];
  disclaimer: string;
}

interface DuplicateSuggestionsResponse {
  matches: {
    id: number;
    title: string;
    department_id: number;
    department_name: string;
    status: string;
    similarity_score: number; // 0..1, rounded to 4 decimals
  }[];
  threshold: number; // currently 0.70
  disclaimer: string;
}

// Returned by POST /complaints and GET /complaints/{id}
interface ComplaintDetail {
  id: number;
  title: string;
  description: string;
  department_id: number;
  department_name: string;
  created_by_id: number;
  status: string;
  created_at: string;
  is_public: boolean;
  hostel: string | null;
  wing: string | null;
  floor: string | null;
  reopen_count: number;
  updated_at: string | null;
  resolved_at: string | null;
  // Added in Sprint 3 (7.6). Server-derived; returned to the owner only, never in feeds.
  floor_id: number | null;
  location: ComplaintLocation | null; // see 7.1; null without floor_id
  visibility_scope: string;   // 'private' | 'department_public' | 'hmc_group_public'
  feed_review_status: string; // 'not_required' | 'pending' | 'approved' | 'auto_approved' | 'rejected'
  publication_status: string; // PublicationStatus (7.1, 7.11)
}

interface MyComplaintListItem {
  id: number;
  title: string;
  description_preview: string; // first 160 characters
  department_id: number;
  department_name: string;
  status: string;
  created_at: string;
  publication_status: string; // added in Sprint 3; PublicationStatus (7.1, 7.11)
}

interface ComplaintReopenResponse {
  id: number;
  status: string; // 'reopened' on success
  reopen_count: number;
  updated_at: string;
  resolved_at: string | null; // null after reopen
}

interface StaffComplaintQueueItem {
  id: number;
  title: string;
  description_preview: string; // first 160 characters
  department_id: number;
  department_name: string;
  status: string;
  created_at: string;
  updated_at: string;
  resolved_at: string | null;
  floor_id: number | null; // canonical floor; null for legacy/non-hostel complaints
  hostel: string | null;   // stored names (canonical when floor_id is set), same values as StaffComplaintDetail
  wing: string | null;
  floor: string | null;
}

interface StaffComplaintDetail {
  id: number;
  title: string;
  description: string;
  department_id: number;
  department_name: string;
  status: string;
  is_public: boolean;
  hostel: string | null;
  wing: string | null;
  floor: string | null;
  reopen_count: number;
  created_at: string;
  updated_at: string;
  resolved_at: string | null;
}

interface ComplaintStatusHistoryItem {
  id: number;
  from_status: string | null;
  to_status: string;
  actor_id: number; // no actor name or email
  remark: string | null;
  created_at: string;
}
```

Sprint 3 schemas are in section 7.1.

## 5. Merged APIs — authentication, profile, departments

### 5.1 Authentication

**`POST /api/v1/auth/register`** — No auth; `201 UserSafeResponse`. Student role is server-assigned. Registration requires an allowed campus email domain as configured (`ALLOWED_EMAIL_DOMAINS`), e.g. `dau.ac.in` / `daiict.ac.in` by default. Name: 2–100 characters after trim; password: 8–100 characters *and* no more than 72 UTF-8 bytes; email must be valid. Extra request fields are forbidden.

```json
{"name":"Aarav Patel","email":"aarav.patel@dau.ac.in","password":"ExamplePass123!"}
```

On successful registration, profile indicates email verification is required; **registration does not grant a JWT**. A `502` can mean the account was created but sending its verification email failed; the frontend should offer *resend verification*, not blindly re-register. Common other errors: `409` duplicate email, `422` invalid input, `429` rate limiting.

**`POST /api/v1/auth/verify-email`** — Public, `200`:

```json
{"token":"single-use-token-from-email-link","password":"the-password-chosen-at-registration"}
```

Response: `{"message":"Your email address has been verified successfully. You may now sign in.","email":"aarav.patel@dau.ac.in"}`. Failures: `400` for an invalid, expired or used token, or for a password that does not match the registration password; `422` if `token` or `password` is missing; `429` rate limiting. The **frontend email link** opens `/verify-email?token=...` on the configured frontend origin. The page does **not** verify on load: the student enters their registration password and submits, and the frontend then calls this **POST** API. This is *not* a GET backend verification route.

Security (CCMS-09): the token proves inbox access; the password proves that the inbox owner is the person who registered. A wrong or missing password never consumes the token or activates the account. If someone else registered a student's address, the owner reclaims it with `POST /auth/forgot-password` + `POST /auth/reset-password`: the reset sets the owner's password, marks the email verified, voids all outstanding verification and reset links, and revokes existing sessions. Verification, verification resend, password reset issuance, reset and password change use the shared user row lock before touching token rows, so these operations are serialized per account on PostgreSQL. Resend rechecks eligibility after obtaining the lock and sends mail only after committing the replacement token.

**`POST /api/v1/auth/resend-verification`** — Public, `200`:

```json
{"email":"aarav.patel@dau.ac.in"}
```

Response contains a neutral `message` regardless of account existence; rate limiting may return `429`, delivery failure may return `502`.

**`POST /api/v1/auth/login`** — Public, `200 TokenResponse`:

```json
{"email":"aarav.patel@dau.ac.in","password":"ExamplePass123!"}
```

Password login for accounts requiring email verification is blocked with `403` until verified. Other responses: `401` incorrect credentials, `403` inactive user, `429` limiter. Token lifetime is configurable (`ACCESS_TOKEN_EXPIRE_MINUTES`, default 1440).

**`POST /api/v1/auth/google/start`** — Public; requires permitted frontend `Origin` and a client-generated `client_challenge` (10–128 characters). Response: `{"authorization_url":"https://accounts.google.com/...","state":"..."}`. Google auth requires server configuration.

**`GET /api/v1/auth/google/callback`** — Query: Google `code`, `state`, optional `error`. Returns HTML containing a secure `window.opener.postMessage` handoff, **not JSON**. Popup messages have type `CCMS_GOOGLE_AUTH_SUCCESS` or `CCMS_GOOGLE_AUTH_ERROR`. On success frontend gets single-use `ticket` and then exchanges it.

**`POST /api/v1/auth/google/exchange`** — Public, allowed `Origin`, body `{ "ticket":"...", "client_verifier":"..." }`. Successful response `TokenResponse`; `400` invalid/replayed/expired proof, `403` origin/user mismatch, `503` Google disabled.

**`POST /api/v1/auth/google/link/start`** — Authenticated, same body shape as Google start; begins linking Google to the current authenticated account. Response contains `authorization_url` and `state`.

**`POST /api/v1/auth/google/link/exchange`** — Authenticated, `{ "ticket":"...", "client_verifier":"..." }`; response `{ "message": string, "user": UserSafeResponse }`. **Not** `TokenResponse`; session remains the authenticated user.

**`GET /api/v1/auth/google/status`** — Authenticated; response `{ "linked": boolean, "email": string | null }`.

### 5.2 Profile, departments and suggestions

**`GET /api/v1/users/me`** — Bearer (any active role); returns `UserSafeResponse` defined above.

**`PATCH /api/v1/users/me`** — see 7.21 (name only).

**`GET /api/v1/departments`** — Bearer (any active role); returns `DepartmentResponse[]`, active entries sorted alphabetically. Do not hard-code department IDs in the UI.

**`POST /api/v1/departments/suggest`** and **`POST /api/v1/complaints/suggest`** — Both return the same `SuggestionResponse`; only students can call them (`403` otherwise). Body:

```json
{"title":"Hostel Wi-Fi unavailable","description":"Internet access is failing in the hostel study area."}
```

The engine is **keyword-based advisory logic**, not a trained ML classifier; a suggestion never automatically determines the complaint's chosen department. Valid title 3–120 chars, description 10–2000 chars. Suggestions can be empty for uncertain or fallback results.

## 6. Merged APIs — complaints, lifecycle and staff

### 6.1 `POST /api/v1/complaints` — [MAIN]

Student only; `201 ComplaintDetail`. Accepted request properties (extra keys are rejected with `422`):

```json
{
  "title": "Hostel Wi-Fi not working",
  "description": "The campus internet has not worked since last night in my room.",
  "department_id": 2,
  "is_public": false,
  "hostel": "Hostel A",
  "wing": "East",
  "floor": "2"
}
```

- `title` 3–120 and `description` 10–2000 characters after trim; `department_id` positive and must identify an active department.
- `is_public` optional, default `false`.
- `hostel` (≤100), `wing` (≤50), `floor` (≤20) are optional **free-text** strings on `main`; blank values become `null`. They are not validated against any location table. Sprint 3 adds the canonical `floor_id`, which takes precedence over them (see 7.6).
- New complaint status is `submitted`. The complaint and its initial status-history event (`from_status: null`, `to_status: "submitted"`) are written in one transaction.
- Errors: `400` inactive department, `404` missing department, `403` wrong role, `422` invalid body, `500` transaction failure.
- **Do not submit** `status`, `created_by_id`, `reopen_count` or timestamp fields.

### 6.2 `GET /api/v1/complaints/mine` — [MAIN]

Student only; returns `MyComplaintListItem[]`, with `X-Total-Count`. Supported optional query parameters:

| Parameter | Type | Default | Meaning |
| --- | --- | --- | --- |
| `limit` | integer 1–100 | `50` | Page size |
| `offset` | integer >= 0 | `0` | Skip matching items |
| `q` | string length <= 120 | absent | Search complaint reference (`CMP-12`, `#12`, `12`), title, or description |
| `department_id` | positive integer | absent | Filter to one department |
| `date_from` | `YYYY-MM-DD` | absent | Include submissions on/after this UTC calendar date |
| `date_to` | `YYYY-MM-DD` | absent | Include submissions on/before this UTC calendar date |
| `sort` | `newest` or `oldest` | `newest` | Submission-time order (ID breaks ties) |

The total count is **after filters but before pagination**. `date_from > date_to` returns `422`. Example: `GET /api/v1/complaints/mine?q=wifi&sort=oldest&limit=10&offset=0`.

### 6.3 `GET /api/v1/complaints/{complaint_id}` — [MAIN]

Student owner only; returns `ComplaintDetail`. A complaint owned by another student (or nonexistent ID) returns `404`. Non-students get `403`.

The owner detail includes `delete_deadline`. Hide Delete when it is `null`. The server checks eligibility again when it receives a deletion request.

#### 6.3.1 `DELETE /api/v1/complaints/{complaint_id}` — [MAIN]

Only the owner can delete a complaint. It must still be `submitted`, have no HMC escalation and be within `COMPLAINT_DELETE_WINDOW_MINUTES` of creation (default 60 minutes). Routing to HMC alone does not prevent deletion.

- `204 No Content` on success.
- `401` for missing or invalid credentials, `403` for a non-student and `404` for a missing complaint or another student's complaint.
- `409 Conflict` if the window has closed, the status has changed or HMC has escalated the complaint to Hostel staff. Escalation can leave the status as `submitted`. The complaint and its history remain intact.

### 6.4 `POST /api/v1/complaints/duplicate-suggestions` — [MAIN]

Student only (`403` otherwise); `200 DuplicateSuggestionsResponse`. Body (extra keys rejected):

```json
{"title":"Hostel Wi-Fi not working","description":"The internet has been down in my room since last night."}
```

`title` 3–120, `description` 10–2000 characters. TF-IDF cosine similarity (title + description, English stop words removed) against only these complaints, selected before any text is read:

- the caller's own complaints, whatever their status or publication state;
- published department-wide complaints (the 7.7 feed rules);
- published hostel-located complaints on the floors of the caller's own HMC group (the 7.8 student rules).

Private, pending, rejected and unmapped complaints of other students, and complaints located in other hostels, are never compared or returned. At most 3 matches with `similarity_score >= threshold` (currently `0.375`), ordered by score descending; ties have no defined order. Matches carry no description or creator fields. If matching fails internally, the route still returns `200` with `matches: []`. Advisory only: the student can still submit.

### 6.5 `POST /api/v1/complaints/{complaint_id}/reopen` — [MAIN]

Student owner only. Optional body (may be omitted entirely; extra keys rejected):

```json
{"remark":"The internet issue returned after two days."}
```

`remark` ≤2000 characters; blank becomes `null`, and the history event then records `"Student requested complaint reopen."`. Rules: complaint must currently be `resolved`, reopened **at most 2 times**, and **within 7 days** of `resolved_at`. On success the status becomes `reopened`, `reopen_count` increments, `resolved_at` is cleared and a history event is written atomically. Response `200 ComplaintReopenResponse`.

Errors: `404` not found / not owned, `409` not currently `resolved` (or changed concurrently — refresh and retry), `400` reopen limit reached, window expired, or missing resolution timestamp, `403` non-student, `422` invalid ID/body.

### 6.6 `GET /api/v1/complaints/{complaint_id}/history` — [MAIN]

Any authenticated role, scoped server-side:

- **Student:** only complaints they created.
- **Staff:** only complaints in their assigned department; staff without a department see nothing.
- **Admin:** any existing complaint. **Confirmed** as the intended policy (Sprint 3 decision); this matches `main`.

Out-of-scope or missing IDs return `404`. Returns `ComplaintStatusHistoryItem[]` in chronological order (`created_at ASC`, then `id ASC`), no pagination. Exposes `actor_id` but never actor name or email.

```json
[
  {"id":1001,"from_status":null,"to_status":"submitted","actor_id":11,"remark":null,"created_at":"2026-10-20T10:00:00Z"},
  {"id":1002,"from_status":"submitted","to_status":"in_progress","actor_id":4,"remark":"Assigned to the IT support team.","created_at":"2026-10-20T12:00:00Z"}
]
```

Complaints created before migration `0007` received a backfilled initial event from that migration; complaints created after it get one from the creation transaction (6.1).

### 6.7 `GET /api/v1/staff/complaints` — [MAIN]

Role `staff` only (admins and students get `403`). Staff with no assigned department get `403`. Lists **only** complaints in the caller's department as `StaffComplaintQueueItem[]` plus `X-Total-Count`, newest first (`created_at DESC, id DESC`).

**Hostel department staff scoping (S4-04):** For Hostel department staff, access across the complaint queue, complaint detail, status updates, and history is strictly scoped to complaints in their assigned active hostels:
- **Canonical verified location (`floor_id`):** Authoritative when present. Scoped strictly by whether `floor_id` belongs to an assigned hostel. Free-text location fields (`hostel`, `wing`, `floor`) can never override or bypass canonical mapping.
- **Legacy free-text location (`floor_id IS NULL`):** For historical complaints without canonical `floor_id`, access is permitted only when `hostel` text matches an assigned active hostel's canonical name **and** that name is globally unique among active hostels across the entire database. If multiple active hostels share the same name, legacy text is treated as ambiguous and fails closed. Missing (`NULL` or empty), wrong, or unverified text fails closed (excluded from queue, `404 Not Found` on detail, status updates, and history).
- **Fail-closed security:** Hostel staff with no assigned hostels receive an empty list (`[]` with `X-Total-Count: 0`) and `404 Not Found` on individual resources. Non-Hostel department staff and admins retain their existing behaviour. If an optional `hostel_id` query parameter is supplied by a Hostel staff member and is outside their assigned scope, an empty list is returned.

| Query | Type | Default | Notes |
| --- | --- | --- | --- |
| `status` | `submitted`, `in_progress`, `resolved`, `reopened`, `rejected` | absent | Optional exact status filter; other values `422` |
| `hostel_id` | integer > 0 | absent | Optional. Only complaints whose `floor_id` is a floor in a wing of this hostel; complaints without `floor_id` are excluded. An unknown id returns `[]` with `X-Total-Count: 0`; `0`, negative or non-integer values `422`. Department scoping still applies |
| `q` | string ≤ 100 | absent | FINAL. Case-insensitive search: reference (`42`, `#42`, `CCMS-42`), title, description, department name, `hostel`, `wing`, `floor`. Never matches student name or email (staff views do not show the complainant). `%` and `_` are literal |
| `date_from`, `date_to` | `YYYY-MM-DD` | absent | FINAL. Submitted on or after / on or before (UTC days, inclusive). `date_from` after `date_to` → `422` |
| `sort` | `newest`, `oldest`, `updated` | `newest` | FINAL. `updated` = most recently updated first; other values `422` |
| `limit` | integer 1–100 | `50` | Page size |
| `offset` | integer >= 0 | `0` | Number skipped |

Search and date filters only narrow the department and hostel scope above; they can never return a complaint the caller could not already list.

`X-Total-Count` is the number of complaints matching all filters, before `limit`/`offset`. Each item carries `floor_id`, `hostel`, `wing` and `floor` (the complaint's stored location, canonical names when `floor_id` is set, the same values the detail view returns; `null` when absent).

Examples: `GET /api/v1/staff/complaints?status=submitted&limit=20&offset=0`, `GET /api/v1/staff/complaints?hostel_id=1&limit=20&offset=0`.

### 6.8 `GET /api/v1/staff/complaints/{complaint_id}` — [MAIN]

Role `staff` only, assigned department required (`403`). Response `StaffComplaintDetail`. Complaints outside the caller's department return `404`. For Hostel department staff, complaints outside the caller's assigned hostels return `404 Not Found` (S4-04).

### 6.9 `PATCH /api/v1/staff/complaints/{complaint_id}/status` — [MAIN]

Role `staff` only, assigned department required (`403`), complaint must be in the caller's department and within the caller's assigned hostel scope for Hostel staff (`404` otherwise, S4-04). Body (extra keys rejected):

```json
{"status":"in_progress","remark":"Assigned to the IT support team."}
```

`status` must be `in_progress`, `resolved`, or `rejected`; `remark` required, 1–2000 non-whitespace characters (rejection requires an explicit non-blank reason). Reopening is **not** done here (see 6.5). `resolved` and `rejected` are terminal for staff status updates (`rejected` cannot be reopened either). Permitted transitions:

| From | To |
| --- | --- |
| `submitted` | `in_progress`, `rejected` |
| `in_progress` | `resolved`, `rejected` |
| `reopened` | `in_progress`, `rejected` |

The status, `updated_at`, `resolved_at` (set on `resolved`, cleared otherwise including `rejected`) and a history event with the remark are written atomically. Response `200 StaffComplaintDetail`. See 7.15 for detailed S5-03 rejection rules.

Errors: `409` disallowed transition (message lists permitted targets) or concurrent change, `404` out of department, `403` wrong role / no department, `422` invalid body.

## 7. Sprint 3 — API contract v3 (as implemented)

**Every route in this section is [MAIN] at the code baseline except 7.9, which is still [S3-PLANNED].** All require a bearer token (`401` without one; `403` for a deactivated account). Unless stated, validation errors use the standard `422` shape (section 10). Where a sub-section differs from the v3 plan, it carries the line *Differs from v3 plan; see Sprint 4 decision* (section 11).

**Hostel department** below means the active department whose name is `Hostel` (trimmed, case-insensitive). **Hostel-department staff** are users with role `staff` whose `department_id` is that department. Active admins and active Hostel-department staff review and unpublish hostel-located complaints (7.11); membership of any other department grants no publication or moderation rights.

**Canonical location and verified residence:** the only physical hierarchy is `Hostel → HostelWing → HostelFloor` (`hostels`, `hostel_wings`, `hostel_floors`, migration `0008`). A student's **verified residence floor** is their residence floor (7.3), counted only while the residence is `verified`, its verifier is still an active staff/admin account, and the floor, its wing and its hostel are all active. Legacy free-text `hostel`/`wing`/`floor` columns are display/backfill fields and are never used for authorization.

**HMC group (final release):** each canonical floor maps to at most one HMC group (`hmc_group_floors.floor_id` is unique). A group is **valid** only when it is active, its hostel is active, and it maps one or two active floors in distinct active wings of that hostel at the group's floor level; in the DAU hostels (`OHM`, `NHM`, `HFW`) its wings must also be exactly one canonical pair: OHM A–B, C–D, E–F, G–H; NHM L–R, M–P; HFW J–K. A student's **own group** is the valid group of their verified residence floor; the client never supplies a group. A missing, inactive or invalid group grants nothing (fail closed). Groups and mappings are created by `backend/scripts/init_hmc_groups.py` (23 groups, 46 mappings from `dau_hostels.csv`). Audience rows (`complaint_hmc_audiences`) remain unused (removed in S4-09).

**Location-specific complaints are hostel-scoped whatever their department.** A public complaint with a `floor_id`, with legacy location text, or assigned to the Hostel department is hostel-scoped (stored as `visibility_scope = hmc_group_public`, the value kept from migration `0011`) and never appears in a department feed. `is_public` is only a request: a complaint appears in a feed only when `publication_status = published`, and a student sees a hostel-scoped complaint only when it is located on a floor of their own HMC group. 7.11 lists how each publication status is assigned.

**Error codes:** where this section names a `code`, the body is `{"detail": {"code": "<code>", "message": "<human-readable>"}}`, passed through unchanged by the HTTP exception handler. Clients must branch on `detail.code`, not on the message text. All other errors in this section use a plain string `detail`.

### 7.1 Sprint 3 schemas

```ts
interface FloorNode { id: number; code: string; name: string; }
interface WingNode { id: number; code: string; name: string; floors: FloorNode[]; }
interface HostelNode { id: number; code: string; name: string; wings: WingNode[]; }

type ResidenceStatus = 'pending' | 'verified' | 'rejected';

interface MyResidence {
  floor_id: number; // canonical HostelFloor.id; the student's verified hostel is server-derived
  hostel: string; // display name
  wing: string;
  floor: string;
  status: ResidenceStatus;
  remark: string | null; // staff remark from the latest decision
}

interface StaffResidenceItem extends MyResidence {
  id: number;            // residence ID used by the decision route
  student_id: number;
  student_name: string;  // Hostel staff/admin only; never in feeds (see 7.4)
  student_email: string; // Hostel staff/admin only; never in feeds (see 7.4)
  submitted_at: string;
  decided_at: string | null; // time of the latest approve/reject; null while pending
}

interface ComplaintLocation { hostel: string; wing: string; floor: string; }

type PublicationStatus = 'private' | 'pending_review' | 'pending_mapping' | 'published' | 'rejected';

// ComplaintDetail and MyComplaintListItem (section 4) carry the Sprint 3
// publication fields. The state fields are plain strings in Pydantic; the
// values listed there are the ones the service and database check constraints allow.

// Structured Sprint 3 errors: {"detail": {"code": Sprint3ErrorCode, "message": string}}
type Sprint3ErrorCode =
  | 'hostel_feed_required'        // 400, department feed (7.7)
  | 'residence_not_verified'      // 403, hostel feed (7.8)
  | 'hostel_selection_forbidden'  // 403, hostel feed: student sent hostel_id (7.8)
  | 'hostel_not_found';           // 404, hostel feed: unknown/inactive hostel_id (7.8)

interface ApiCodedErrorDetail { code: Sprint3ErrorCode; message: string; }

interface FeedItem {
  id: number;
  title: string;
  department_id: number;
  department_name: string;
  status: string;
  created_at: string;
  updated_at: string;
  reopen_count: number;
}

interface HostelFeedItem extends FeedItem {
  // Display names resolved from the complaint's canonical floor_id; null when
  // the complaint has no floor_id. Never inferred from legacy text.
  hostel: string | null;
  wing: string | null;
  floor: string | null;
}
```

```ts
interface CoverageGapItem {
  hostel_id: number;
  hostel_name: string;
  open_count: number;
}
```

HMC moderation schemas are in 7.11.

> **Differs from v3 plan; see Sprint 4 decision.** v3 also listed `residence_location_incomplete` (`422`) and `hostel_selection_unavailable` (`503`). No route on `main` returns either code.

### 7.2 `GET /api/v1/locations/hostels` — [MAIN]

**Access:** any authenticated role.\
**Request:** no parameters.\
**Response:** `200 HostelNode[]`. Active hostels only, each with its active wings and their active floors. Hostels are ordered by `name`, wings and floors by `code` (then `id`). A hostel with no active wings has `wings: []`; a wing with no active floors has `floors: []`.

```json
[
  {"id":1,"code":"HA","name":"Hostel A","wings":[
    {"id":3,"code":"E","name":"East Wing","floors":[
      {"id":12,"code":"2","name":"Second Floor"}
    ]}
  ]}
]
```

**Errors:** `401`.

### 7.3 `GET` / `PATCH /api/v1/users/me/residence` — [MAIN]

**`GET`** — **Access:** student (`403` other roles).\
**Response:** `200 MyResidence`, or `404` (`"No residence has been set."`) if the student has not set a residence.

```json
{"floor_id":12,"hostel":"Hostel A","wing":"East Wing","floor":"Second Floor","status":"pending","remark":null}
```

**`PATCH`** — **Access:** student (`403` other roles).\
**Request:** `{"floor_id": 12}` (positive integer; extra keys rejected).\
**Behavior:** creates or replaces the caller's single residence and sets `status` to `pending`. **This also applies when changing an existing `verified` or `rejected` residence**: the previous decision, remark and verifier are cleared, and HMC feed access (7.8) stops until staff verify the residence again.\
**Response:** `200 MyResidence` (with `status: "pending"`).\
**Errors:** `422` (`"Unknown or inactive floor_id."`) when the floor, its wing or its hostel is unknown or inactive; `422` invalid body; `403` wrong role.

`PATCH` is already allowed by the backend CORS configuration and the frontend API client (section 2).

### 7.4 `GET /api/v1/staff/residences` — [MAIN]

**Access:** Hostel-department staff and admin. Other staff and students get `403`.\
**Hostel department staff scoping (S4-04):** For Hostel department staff, the residence queue is automatically scoped to student residences whose declared `floor_id` belongs to one of their assigned hostels. Hostel staff with no assigned hostels receive an empty list (`[]` with `X-Total-Count: 0`). Admins retain access across all hostels.\
**Query:**

| Query | Type | Default | Notes |
| --- | --- | --- | --- |
| `status` | `pending`, `verified`, `rejected` | `pending` | Exact status filter |
| `limit` | integer 1–100 | `20` | Page size |
| `offset` | integer >= 0 | `0` | Number skipped |

**Response:** `200 StaffResidenceItem[]`, oldest submission first (`submitted_at ASC, id ASC`), with `X-Total-Count`.\
**Errors:** `403`, `422` invalid query.

**Student identity (confirmed):** items include `student_name` and `student_email` so staff can identify the student being verified. These fields are returned only to authorized Hostel-department staff and admins on this route and the decision route (7.5), and never appear in any public feed.

### 7.5 `POST /api/v1/staff/residences/{residence_id}/decision` — [MAIN]

**Access:** Hostel-department staff and admin (`403` otherwise).\
**Request:**

```json
{"decision":"reject","remark":"Room allotment list shows a different floor."}
```

`decision` is `approve` or `reject` (extra keys rejected). `remark` is at most 2000 characters; it is trimmed and a blank value becomes `null`. It is required for `reject` and optional for `approve` (stored when given). Approve sets `status` to `verified`; reject sets `rejected`. Both record the deciding user and set `decided_at`.\
**Response:** `200 StaffResidenceItem` after the decision.\
**Errors:** `422` invalid body, including a missing remark on reject (checked first, by request validation); then `403`; `404` unknown residence ID or residence outside caller's assigned hostel scope (S4-04); `409` residence is not `pending` (already decided, or changed concurrently).

### 7.6 `POST /api/v1/complaints` — Sprint 3 change [MAIN]

Extends 6.1. The complaint lifecycle and department routing are unchanged: every complaint still goes to its chosen department, whatever its publication state.

- **Request adds optional `floor_id`** (positive integer identifying a canonical `HostelFloor`). It is the floor where the issue occurred, not the reporter's residence. An unknown floor, or one whose floor, wing or hostel is inactive, returns `422` (`"Invalid or inactive floor_id."`).
- **`floor_id` is required for Hostel-department complaints** (Sprint 4 decision 2). A Hostel complaint without it returns `422` (`"floor_id is required for Hostel complaints."`). The server setting `HOSTEL_COMPLAINT_REQUIRES_FLOOR_ID` now defaults to `true`; only if an operator sets it to `false` is an unlocated public Hostel complaint accepted, and it then becomes `pending_mapping` (7.11).
- A `floor_id` on a complaint for **any other department** is kept and makes the complaint hostel-scoped; it never enters the department feed. A non-Hostel public complaint with no `floor_id` and no location text is published to its department feed.
- **Legacy location fields:** `hostel`, `wing` and `floor` text are still accepted. When `floor_id` is given, the stored and returned text is replaced with the canonical names. Without `floor_id`, the text is stored as sent (blank → `null`); a public complaint with only text becomes `pending_mapping`, and the text is never matched to a floor.
- **Response** (`201`, and also `GET /complaints/{complaint_id}`) adds `floor_id`, `location` (canonical names; `null` without `floor_id`), `visibility_scope`, `feed_review_status` and `publication_status` (`ComplaintDetail`, section 4). These are server-derived, returned only to the owner and never in feeds. They are not request fields (extra keys → `422`).
- `GET /complaints/mine` items add `publication_status`.
- Publication is decided at creation, using the table in 7.11. A public complaint located in the reporter's own verified hostel is published immediately.

```json
{"title":"Water leak near washroom","description":"Water has been leaking near the second-floor washroom since morning.","department_id":1,"is_public":true,"floor_id":12}
```

> **Differs from v3 plan; see Sprint 4 decision.** v3 made `floor_id` mandatory for Hostel-department complaints. On `main` it is mandatory only when `HOSTEL_COMPLAINT_REQUIRES_FLOOR_ID=true`.

### 7.7 `GET /api/v1/feeds/departments/{department_id}` — [MAIN]

**Access:** any authenticated role.\
**Path:** `department_id`, integer 1–2147483647.\
**Query:** `status` (optional: `submitted`, `in_progress`, `resolved`, `reopened`, `rejected`), `limit` 1–100 (default `20`), `offset` >= 0 (default `0`).\
**Response:** `200 FeedItem[]` with `X-Total-Count`, `created_at DESC, id DESC`. Only complaints of that department that are public, `publication_status = published`, `visibility_scope = department_public`, have no `floor_id` and no legacy location text. HMC-scoped complaints are excluded even when assigned to IT or Maintenance.\
**Errors:**

- `400` with code `hostel_feed_required` if `department_id` is the Hostel department (use 7.8).
- `404` (`"Department not found."`) if the department does not exist or is inactive.
- `422` invalid path/query.

### 7.8 `GET /api/v1/feeds/hostel` — FINAL

**Purpose (final HMC policy):** a verified resident sees published hostel complaints located on the floors of **their own HMC group** (their wing pair on their floor) and nothing else from any hostel. Hostel-department staff and admins see published hostel-located complaints in every hostel and can filter to one hostel. Nobody can widen their view by changing a parameter. *Changed from Sprint 4 Model 2 (hostel-wide with `scope=hostel|wing|floor`); see section 11 and `docs/HMC_GROUP_POLICY.md`.*

**Query:**

| Query | Type | Default | Notes |
| --- | --- | --- | --- |
| `hostel_id` | integer 1–2147483647 | absent | **Hostel-department staff and admins only;** a student who supplies it receives `403 hostel_selection_forbidden` |
| `status` | one of the five complaint lifecycle statuses (`submitted`, `in_progress`, `resolved`, `reopened`, `rejected`) | absent | Optional exact filter |
| `limit` | integer 1–100 | `20` | Page size |
| `offset` | integer >= 0 | `0` | Number skipped |

The Sprint 4 `scope` parameter was removed. Unknown query parameters (including `scope`, `hmc_group_id`, `group_id`, `floor_id`) are ignored and never change what is returned.

**Access and visibility** (after authentication and query validation, checks run in this order):

| Caller / condition | Result |
| --- | --- |
| Any caller, when no active Hostel department exists | `404` (`"Hostel department not found."`) |
| Student who supplies `hostel_id` | `403 hostel_selection_forbidden` |
| Student without a verified residence (missing, `pending`, `rejected`, inactive verifier or inactive location) | `403 residence_not_verified`; no fallback to a wider view |
| Verified student whose residence floor has no valid HMC group | `403 hmc_group_unavailable` |
| Verified student with a valid group | Published hostel-scoped complaints whose `floor_id` is one of that group's floors. The assigned department can be any department |
| Hostel-department staff or admin, no `hostel_id` | Every published hostel-scoped complaint with a `floor_id`, across all hostels (including floors without a group) |
| Hostel-department staff or admin, with `hostel_id` | The same, restricted to floors of that hostel; an unknown or inactive hostel returns `404 hostel_not_found` |
| Any other staff | `403` (string `detail`) |

**Examples:**

```http
GET /api/v1/feeds/hostel?status=in_progress&limit=20&offset=0   (verified student)
GET /api/v1/feeds/hostel?hostel_id=2&limit=20&offset=20         (Hostel staff or admin)
```

```json
[{"id":42,"title":"Water leak near washroom","department_id":3,"department_name":"Hostel","status":"in_progress","created_at":"2026-11-02T09:15:00Z","updated_at":"2026-11-03T11:40:00Z","reopen_count":0,"hostel":"Old Hostel for Men","wing":"Wing B","floor":"Floor 2"}]
```

**Response:** `200 HostelFeedItem[]`, ordered by `created_at DESC, id DESC`, with `X-Total-Count` (the total for the caller's group or the chosen hostel, for paging). No description, reporter identity or moderation notes. Every item on this route has a `floor_id`, so `hostel`, `wing` and `floor` are always the canonical names.

**Errors:** `401`; `403 residence_not_verified`; `403 hmc_group_unavailable`; `403 hostel_selection_forbidden`; `403` other staff; `404` missing/inactive Hostel department; `404 hostel_not_found`; `422` malformed query.

**Fail closed:** any authorization, residence, mapping or input error returns no feed data and never falls back to a wider audience.

### 7.8.1 `GET /api/v1/feeds/hostel/group` — FINAL

Any authenticated role. Tells the caller which HMC group their hostel feed shows, or why it shows none, so the Campus Feed can show a short label or notice. It only ever describes the caller's own group, derived on the server from their verified residence; it lists no other group and takes no parameters.

```ts
interface MyHmcGroupResponse {
  access: 'available' | 'not_applicable' | 'residence_missing' | 'residence_pending'
        | 'residence_rejected' | 'residence_unverified' | 'group_unavailable';
  group: { id: number; name: string; hostel_name: string; wings: string[]; floor_name: string } | null;
}
```

- `not_applicable`: staff and admins (they use the moderator view of 7.8).
- `residence_missing` / `residence_pending` / `residence_rejected`: the student's residence state (7.3).
- `residence_unverified`: the residence says `verified` but no longer counts (inactive verifier, floor, wing or hostel); it must be verified again.
- `group_unavailable`: verified, but the floor has no valid HMC group.
- `available`: `group` is filled, e.g. `{"id": 7, "name": "Old Hostel for Men Floor 2 HMC Wings A-B", "hostel_name": "Old Hostel for Men", "wings": ["A", "B"], "floor_name": "Floor 2"}`. `wings` are sorted letters of the pair. `group` is `null` in every other case.

**Errors:** `401` without a token; `403` for a deactivated account.

### 7.9 `GET /api/v1/admin/metrics/resolution` — [MAIN]

**Access:** Admin only. Requires an authenticated, active administrator.

**Query parameters:**
- `window_days`: Positive integer, default `30`.
- `department_id`: Optional positive integer.

**Response:** `200 ResolutionMetricsResponse`, using the existing `calculate_rolling_resolution_metrics` service.

Only complaints with `status != 'rejected'` and `resolved_at` inside the rolling window are counted. Resolution duration is calculated as `resolved_at - created_at`. Rejected complaints are excluded from resolution-time calculations. Negative durations are excluded. All resolution duration statistics are `null` when `resolved_count` is `0`.

Example response:

```json
{
  "window_days": 30,
  "department_id": null,
  "resolved_count": 12,
  "average_resolution_hours": 24.5,
  "average_resolution_days": 1.02,
  "median_resolution_hours": 18.0,
  "min_resolution_hours": 2.5,
  "max_resolution_hours": 72.0
}
```

**Errors:**
- `401`: Missing or invalid authentication credentials.
- `403`: Authenticated user is not an active administrator.
- `422`: Invalid query parameters, including `window_days <= 0` or `department_id <= 0`.

### 7.9.1 `GET /api/v1/admin/metrics/summary` — [MAIN]

**Access:** admin only (`403` otherwise).

**Response:** `200 AdminMetricsSummary`, containing:

- `total_complaints`: total complaint records across all departments and publication states.
- `status_counts`: one entry for each lifecycle status (`submitted`, `in_progress`, `resolved`, `reopened`, `rejected`), including zero-count statuses.
- `department_counts`: one entry for every active department, including departments with zero complaints; inactive departments are omitted from this breakdown.
- `resolution_metrics`: the same `ResolutionMetricsResponse` returned by 7.9, calculated over the default rolling 30-day window with no department filter.

The total and status counts include complaints assigned to inactive departments; therefore, the department breakdown is not necessarily expected to sum to `total_complaints`. Feed publication status and visibility do not affect these administrative counts.

**Errors:** `401` missing or invalid bearer token; `403` caller is not an active administrator.

### 7.9.2 `GET /api/v1/admin/metrics/resolution/by-hostel` — [MAIN]

**Access:** Admin only. Requires an authenticated, active administrator.

**Query parameters:**
- `window_days`: Positive integer, default `30`.
- `department_id`: Optional positive integer. When supplied, both located and unlocated calculations are scoped to that department.

**Response:** `200 HostelResolutionMetricsResponse`, using the existing `calculate_hostel_resolution_metrics` service.

- `hostels`: one row for every active hostel, including zero-count hostels, plus inactive hostels with resolved complaints in the rolling window. Each row includes `hostel_id`, `hostel_code`, `hostel_name`, `is_active`, and the resolution-duration statistics.
- `unlocated`: resolution-duration statistics for resolved Hostel-department complaints without a canonical `floor_id`.

Hostel grouping uses the hostel reached through the complaint's canonical `floor_id`. Legacy hostel/wing/floor text is not used to infer a hostel. Negative durations are excluded, and duration statistics are `null` when the corresponding `resolved_count` is `0`.

Example response:

```json
{
  "window_days": 30,
  "department_id": null,
  "hostels": [
    {
      "hostel_id": 7,
      "hostel_code": "NB",
      "hostel_name": "North Block",
      "is_active": true,
      "resolved_count": 12,
      "average_resolution_hours": 24.5,
      "average_resolution_days": 1.02,
      "median_resolution_hours": 18.0,
      "min_resolution_hours": 2.5,
      "max_resolution_hours": 72.0
    }
  ],
  "unlocated": {
    "resolved_count": 0,
    "average_resolution_hours": null,
    "average_resolution_days": null,
    "median_resolution_hours": null,
    "min_resolution_hours": null,
    "max_resolution_hours": null
  }
}
```

**Errors:**
- `401`: Missing or invalid authentication credentials.
- `403`: Authenticated user is not an active administrator.
- `422`: Invalid query parameters, including `window_days <= 0` or `department_id <= 0`.


### 7.10 Feed rules (apply to 7.7, 7.8 and `GET /feeds/items/{complaint_id}` in 7.11.9)

- Item fields: `id`, `title`, `department_id`, `department_name`, `status`, `created_at`, `updated_at`, `reopen_count`. Hostel feed and feed-item responses also include `hostel`, `wing`, `floor` (each `string | null`; resolved from `floor_id`, never invented).
- Feeds **never** include `description`, a description preview, `created_by_id`, any user name or email, moderation notes or the publication state fields.
- **Only public complaints with `publication_status = published` appear;** `is_public = true` alone is insufficient. Students see hostel-scoped complaints only from the floors of their own HMC group. Private, pending, rejected, unmapped, other groups' and other hostels' items never appear to students.
- Complaints in an inactive department are excluded, and so are hostel-scoped complaints whose floor, wing or hostel is inactive.
- List order: `created_at DESC, id DESC`.
- `limit` 1–100, default `20`; `offset` >= 0, default `0`.
- List routes return the total matching count in `X-Total-Count`.

### 7.11 Hostel publication and moderation [MAIN]

The routes keep their Sprint 3 `/hmc/...` paths so existing clients do not break. Moderation uses no audiences or designated moderators (removed in S4-09). In the final release HMC groups decide only **who can see** a published hostel complaint and whether a new one auto-publishes; reviewers are still admins and Hostel-department staff.

#### Publication status

`publication_status` is one of `private`, `pending_review`, `pending_mapping`, `published`, `rejected`. It is separate from the complaint lifecycle `status`: a complaint is handled by its department whatever its publication state.

| How the complaint gets it | `publication_status` | `visibility_scope` / `feed_review_status` |
| --- | --- | --- |
| Created with `is_public: false` | `private` | `private` / `not_required` |
| Created public, non-Hostel department, no `floor_id`, no legacy location text | `published` (department feed, 7.7) | `department_public` / `not_required` |
| Created public, hostel-scoped, with no canonical floor: a text-only location, or (only when `HOSTEL_COMPLAINT_REQUIRES_FLOOR_ID` is `false`) a Hostel complaint without `floor_id` | `pending_mapping` | `hmc_group_public` / `pending` |
| Created public with a `floor_id`, by a student whose own HMC group (7 definitions) is the **same valid group** as that floor's group (auto-publish) | `published` | `hmc_group_public` / `auto_approved` |
| Created public with a `floor_id`, by anyone else: no verified residence, no valid own group, a floor of another group (same hostel or not), or a floor with no valid group | `pending_review` | `hmc_group_public` / `pending` |
| A pending request approved by an admin or Hostel-department staff (7.11.2); needs an active canonical floor. Once published it is visible to the group of the complaint's floor (the affected group), not to the reporter's group | `published` | unchanged / `approved` |
| A pending request rejected (7.11.2) | `rejected` | unchanged / `rejected` |
| A published complaint unpublished (7.11.3) | `rejected` | unchanged / `rejected` |

`hmc_group_public` is the stored value from migration `0011`, which a database CHECK constraint lists; it means "hostel-scoped". Visibility is computed when a feed is read, so no backfill is needed for the final HMC policy: complaints already published under Model 2 stay published and are now visible only to the group of their floor; a published complaint on a floor without a valid group is visible to admins and Hostel staff only until a group is mapped. Outside the API: migration `0011` backfilled existing rows (public, unlocated, non-Hostel → `published`; every other public complaint → `pending_mapping`). No route moves a `rejected` complaint back to `published`.

#### Access

All routes below use the bearer token of any active role and authorize in the service:

- **Admin:** an active `admin`. Can act on every complaint and also sees unmapped (`pending_mapping`) requests.
- **Hostel-department staff:** an active `staff` user of the Hostel department. Can act on hostel-scoped complaints that have a `floor_id`.
- Everyone else, including staff of other departments, gets `403` (string `detail`).

Every review and unpublish writes a `complaint_publication_audit` row.

#### Schemas

```ts
// Internal moderation queue only; never in feeds.
interface FeedReviewQueueItem {
  id: number;
  title: string;
  description: string;
  department_id: number;
  department_name: string;
  status: string;
  floor_id: number | null;
  hostel: string | null; // canonical names when floor_id is set, otherwise legacy text
  wing: string | null;
  floor: string | null;
  created_at: string;
  publication_status: 'pending_review' | 'pending_mapping';
  reporter_id: number;
  reporter_name: string | null;
  reporter_email: string | null;
}

interface FeedReviewRequest {
  decision: 'approved' | 'rejected'; // note: not 'approve'/'reject' as in 7.5
  note?: string | null;              // <= 1000 chars; trimmed, blank -> null; required to reject
}

interface FeedReviewResult {
  id: number;
  feed_review_status: 'approved' | 'rejected';
  publication_status: 'published' | 'rejected';
  feed_reviewed_at: string;
  message: string;
}

interface UnpublishRequest { note: string; } // 3–1000 chars after trim

interface ModerationActionResult {
  complaint_id: number | null;
  user_id: number | null;      // always null since S4-09; kept for compatibility
  hmc_group_id: number | null; // always null since S4-09; kept for compatibility
  publication_status: string | null;
  message: string;
}
```

All request bodies reject extra keys. Path IDs are integers 1–2147483647. Body, path and query validation errors (`422`) are returned before any of the checks listed below.

#### 7.11.1 `GET /api/v1/hmc/publication-requests`

**Access:** admin or Hostel-department staff (`403` otherwise).\
**Query:** `department_id` (optional, positive integer), `limit` 1–100 (default `50`), `offset` >= 0 (default `0`).\
**Response:** `200 FeedReviewQueueItem[]`, oldest first (`created_at ASC, id ASC`), with `X-Total-Count`. Contains public complaints in active departments with `publication_status` `pending_review` or `pending_mapping`. Hostel-department staff see those that have a `floor_id`; admins see all of them, including unmapped ones. Items include the full description and reporter identity for review.\
**Errors:** `403`.

#### 7.11.2 `POST /api/v1/hmc/publication-requests/{complaint_id}/decision`

**Access:** admin, or Hostel-department staff for a complaint with a `floor_id`.\
**Request:**

```json
{"decision":"rejected","note":"Duplicate of an existing published report."}
```

**Behavior:** `approved` sets `publication_status` to `published`; the complaint becomes visible to verified residents of its hostel. `rejected` sets it to `rejected`; the complaint stays in its department workflow.\
**Response:** `200 FeedReviewResult`.\
**Errors (checked in this order):** `404` complaint missing, not public or not hostel-scoped; `403` not an admin or Hostel-department staff (or staff acting on an unmapped complaint); `409` no longer `pending_review`/`pending_mapping`; `422` `rejected` without a `note`; `409` `approved` while the complaint has no active canonical floor; `409` concurrent decision.

#### 7.11.3 `POST /api/v1/hmc/complaints/{complaint_id}/unpublish`

**Access:** for a hostel-scoped complaint, admin or Hostel-department staff; for a department-wide complaint, admin only.\
**Request:** `{"note":"Contains personal details of another student."}` (required).\
**Behavior:** a `published` complaint becomes `rejected` and leaves every feed.\
**Response:** `200 ModerationActionResult`:

```json
{"complaint_id":42,"user_id":null,"hmc_group_id":null,"publication_status":"rejected","message":"Complaint unpublished. The moderation action was recorded in the audit trail."}
```

**Errors:** `404` complaint missing or not public; `403` (non-admin on a department-wide complaint, or not an admin or Hostel-department staff); `409` not currently `published`.

#### 7.11.4–7.11.8 Removed in Sprint 4

The HMC group, audience and moderator-designation routes were removed in S4-09, as agreed in section 11: `GET /hmc/complaints/{complaint_id}/audiences`, `POST /hmc/complaints/{complaint_id}/audiences`, `POST /hmc/complaints/{complaint_id}/audiences/{group_id}/revoke`, `GET /hmc/groups` and `PATCH /hmc/groups/{group_id}/moderators/{user_id}`. They now return `404`. No frontend code called them.

#### 7.11.9 `GET /api/v1/feeds/items/{complaint_id}`

**Access:** any authenticated role; the feed visibility rules decide what each caller can see.\
**Response:** `200 HostelFeedItem` (7.10 fields; `hostel`, `wing`, `floor` are `null` for department-wide items). The complaint is returned when any of these hold:

- it is a published department-wide complaint (7.7), for any role;
- the caller is a verified student with a valid HMC group, and it would appear in that student's hostel feed (7.8);
- the caller is an admin or Hostel-department staff, and it is a published hostel-scoped complaint with a `floor_id`.

**Errors:** `404` (`"Feed complaint not found."`) for a missing ID and for any complaint the caller may not see. A student without a verified residence or without a valid group gets `404` for hostel items, not `403`.

### 7.12 `GET /api/v1/admin/coverage-gaps` — [MAIN]

**Access:** Admin only (`role == 'admin'`). Requires an authenticated active administrator (`401` without valid bearer token, `403` for non-admin accounts).

**Query parameters:** None.

**Response:** `200 CoverageGapItem[]` (list of hostels with open complaints and no assigned staff).

```json
[
  {
    "hostel_id": 1,
    "hostel_name": "Hostel 1",
    "open_count": 3
  }
]
```

**Field definitions:**
- `hostel_id`: integer, the canonical ID of the hostel (`hostels.id`).
- `hostel_name`: string, display name of the hostel (`hostels.name`).
- `open_count`: integer, total count of open complaints located in this hostel.

**Inclusion and filtering rules:**
1. **Canonical location linkage:** Complaints are linked to hostels via their canonical floor reference (`complaint.floor_id -> hostel_floors.wing_id -> hostel_wings.hostel_id`). Complaints without a canonical `floor_id` (including legacy text-only complaints) are not mapped to canonical hostels.
2. **Open complaints:** Complaints with lifecycle status `submitted`, `in_progress`, or `reopened`. Complaints with status `resolved` do not count towards `open_count`.
3. **Staff coverage check:** A hostel is covered if at least one active staff member (`role == 'staff'` and `is_active == true`) is assigned to it in `staff_hostel_assignments`. Assignments for deactivated staff accounts do not count as coverage. If a hostel has any active assigned staff, it is excluded from coverage gaps even if it has open complaints.
4. **Exclusions:** Hostels with zero open complaints are excluded (a gap only exists when open complaints need attention without staff coverage). Hostels marked `is_active = false` are excluded.
5. **Ordering:** Results are ordered by `open_count` descending, then `hostel_id` ascending.

**Errors:**
- `401`: Missing or invalid bearer token (`{"detail": "Missing authentication credentials"}` or `{"detail": "Could not validate credentials or token expired"}`).
- `403`: Authenticated user is not an administrator (`{"detail": "Access denied: Operation requires one of the following roles: admin"}`).

### 7.13 Admin staff hostel assignments — Sprint 4 (S4-05)

#### `GET /api/v1/admin/staff` — [MAIN]

Lists staff members with their department and assigned hostels.

**Authentication:** Admin only.

**Success response: `200 OK`**

Returns an array of staff members.

Example:

```json
[
  {
    "id": 12,
    "name": "Example Staff",
    "email": "staff@example.com",
    "department_id": 2,
    "department_name": "Hostel",
    "hostels": [
      {
        "id": 1,
        "code": "OHM",
        "name": "Old Hostel Men"
      },
      {
        "id": 2,
        "code": "OHL",
        "name": "Old Hostel Ladies"
      }
    ]
  }
]
```

A staff member without hostel assignments has an empty `hostels` array.

**Error responses:**

- `401 Unauthorized` — Missing or invalid authentication token.
- `403 Forbidden` — Authenticated user is not an administrator.

---

#### `PUT /api/v1/admin/staff/{staff_id}/hostels` — [MAIN]

Replaces the complete hostel assignment set for a staff member.

**Authentication:** Admin only.

**Path parameter:**

- `staff_id` — ID of the staff member.

**Request body:**

```json
{
  "hostel_ids": [1, 2]
}
```

`hostel_ids` is the complete desired assignment set, not an incremental addition.

**Success response: `200 OK`**

Returns the updated staff member using the same response structure as the GET endpoint.

**Assignment behaviour:**

- Existing assignments are replaced by the submitted hostel IDs.
- An empty list (`"hostel_ids": []`) removes all assignments.
- Duplicate hostel IDs are treated as one assignment.
- The administrator performing the update is recorded as `assigned_by_id`.

**Error responses:**

- `401 Unauthorized` — Missing or invalid authentication token.
- `403 Forbidden` — Authenticated user is not an administrator.
- `422 Unprocessable Entity` — Staff member does not exist or is not a staff member.
- `422 Unprocessable Entity` — One or more hostel IDs do not exist.
- `422 Unprocessable Entity` — Request body validation fails.

**Atomicity:** Existing assignments must remain unchanged if validation fails. Database changes must be committed together or rolled back on failure.

### 7.14 `GET /api/v1/staff/me/hostels` — [MAIN]

Added for S4-14 (hostel-scoped staff screens). The staff dashboard uses it to list only the caller's assigned hostels in the queue's hostel filter and to show a clear empty state to Hostel staff who have no hostels yet. It is read-only and changes no access rule: complaint and residence routes still enforce the S4-04 scope themselves (6.7–6.9, 7.4, 7.5).

**Access:** role `staff` only (`401` without a valid bearer token; `403` for students and admins). Staff with no assigned department, or whose department is inactive, get `403`.\
**Request:** no parameters.\
**Response:** `200 StaffHostelScopeResponse`.

```ts
interface StaffScopeHostel { id: number; code: string; name: string }
interface StaffHostelScopeResponse {
  department_id: number;
  hostel_scoped: boolean;        // true only for Hostel-department staff
  hostels: StaffScopeHostel[];   // the caller's active assigned hostels, ordered by name then id
}
```

```json
{"department_id": 1, "hostel_scoped": true, "hostels": [
  {"id": 1, "code": "HA", "name": "Hostel A"},
  {"id": 2, "code": "HB", "name": "Hostel B"}
]}
```

**Rules:**
- Hostel-department staff: `hostel_scoped: true`; `hostels` lists only their own assignments (`staff_hostel_assignments`, S4-01) to hostels that are active. No assignments, or only inactive hostels, gives `hostels: []`.
- Other departments: `hostel_scoped: false` and `hostels: []`, whatever assignment rows exist. Their queues are limited by department only.

**Errors:** `401`; `403` (`{"detail": "Staff account is not assigned to a department."}`, `{"detail": "Staff account's department is not active."}`, or the role-check message).

### 7.15 Complaint rejection — Sprint 5 (S5-03) `[MAIN]`

Extends `PATCH /api/v1/staff/complaints/{complaint_id}/status` (6.9) so authorized staff can reject invalid, duplicate, or unactionable complaints with a mandatory written reason.

**Access & Authorization:**
- Role `staff` only (`401` if unauthenticated; `403` for students and administrators — admin complaint views remain read-only).
- Staff must belong to an active assigned department (`403` if unassigned).
- Complaint must belong to the caller's department (`404` otherwise).
- For Hostel-department staff, S4-04 hostel scoping applies (`404` when the complaint is outside their assigned active hostels or lacks a resolvable unique active canonical hostel).

**Request (`PATCH /api/v1/staff/complaints/{complaint_id}/status`):**
```json
{
  "status": "rejected",
  "remark": "Duplicate of resolved issue #42 and lacks actionable location details."
}
```
- `remark` is required (`1–2000` non-whitespace characters, trimmed). Missing, empty, or whitespace-only `remark` returns `422` (`"A reason is required to reject a complaint."`). Extra request keys are rejected (`422`).

**Lifecycle & Terminal Rules:**
- Permitted source statuses for `"rejected"`: `submitted`, `in_progress`, `reopened`.
- `resolved -> rejected` is disallowed and returns `409 Conflict`.
- `rejected` is **terminal**:
  - Subsequent `PATCH /api/v1/staff/complaints/{complaint_id}/status` transitions out of `rejected` (`in_progress`, `resolved`, or `rejected`) return `409 Conflict`.
  - Student reopening (`POST /api/v1/complaints/{complaint_id}/reopen`, 6.5) on a `rejected` complaint continues to return `409 Conflict` (`"Only resolved complaints can be reopened. Current status is 'rejected'."`).
- Atomicity: the complaint status update (`status = "rejected"`, `updated_at = now()`, `resolved_at = null`) and the `ComplaintStatusHistory` entry (`from_status`, `to_status = "rejected"`, `actor_id`, `remark`) are committed in a single database transaction (using optimistic status compare-and-set to detect concurrent transitions with `409`).

**Metrics & Queue Impact:**
- `GET /api/v1/admin/metrics/summary` includes `"rejected"` in `status_counts` and `total_complaints`.
- Rejected complaints are excluded from `resolution_metrics` (`GET /api/v1/admin/metrics/resolution`, `GET /api/v1/admin/metrics/summary`, `GET /api/v1/admin/metrics/resolution/by-hostel`).
- Rejected complaints are excluded from open-complaint coverage gaps (`GET /api/v1/admin/coverage-gaps`).
- `status=rejected` is supported in the status query filter on `GET /api/v1/staff/complaints`, `GET /api/v1/admin/complaints`, `GET /api/v1/feeds/departments/{department_id}`, and `GET /api/v1/feeds/hostel`.

**Errors:** `401` unauthenticated; `403` non-staff (including students/admins) or staff without department; `404` complaint not found or outside staff department/hostel scope; `409` disallowed transition (e.g., from `resolved` or already `rejected`) or concurrent change; `422` missing/blank/over-length reason or extra body fields.

### 7.16 Complaint comments — Sprint 5 (S5-05, User Story 6) [MAIN after S5-01 + S5-05 merge]

A message thread on one complaint between the student who raised it and the staff handling it. Comments are **append-only** (no edit, no delete, for NFR-8 auditability) and stay open in **every** status, including `resolved` and `rejected`, so a student can always ask why.

| Method | Path | Who | Success |
| --- | --- | --- | --- |
| GET | `/api/v1/complaints/{complaint_id}/comments` | Student who owns the complaint | `200 CommentOut[]` + `X-Total-Count` |
| POST | `/api/v1/complaints/{complaint_id}/comments` | Student who owns the complaint | `201 CommentOut` |
| GET | `/api/v1/staff/complaints/{complaint_id}/comments` | Staff of the complaint's department; Hostel staff only for their assigned hostels (S4-04) | `200 CommentOut[]` + `X-Total-Count` |
| POST | `/api/v1/staff/complaints/{complaint_id}/comments` | Same as the staff GET | `201 CommentOut` |

**Access:** each route loads the complaint with the same function as its detail route (`load_owned_complaint` for 6.3, `load_department_complaint` for 6.8), so a comment route never sees more than the matching detail route.

- No or invalid bearer token → `401`.
- Any other signed-in user → `404 {"detail": "Complaint not found."}`, the same answer as for an ID that does not exist. This covers another student, staff of another department, Hostel staff outside their hostels or with no hostels, staff with no department, a student on the staff route, staff on the owner route, and admins (admin access to comments is not in v1).
- A deactivated account gets `403` (API-wide rule, section 2).

**Request (POST):**

```ts
interface CommentCreate {
  body: string;   // stripped; must then be 1–1000 characters
}
```

Unknown fields are rejected (`422`). A blank or whitespace-only body, one containing null characters (`\u0000`), or one over 1000 characters after stripping, gives `422`.

**List query parameters (GET):** `limit` (default `50`, `1`–`100`), `offset` (default `0`, `0`–`2,147,483,647`). Out-of-range values give `422`. `X-Total-Count` is the total number of comments on the complaint. Comments are ordered **oldest first** (`created_at`, then `id`).

**Response:**

```ts
interface CommentOut {
  id: number;
  body: string;
  created_at: string;                          // ISO 8601
  author_role: 'student' | 'staff' | 'admin';
  author_name: string;
  is_mine: boolean;                            // true when the caller wrote it
}
```

```json
[
  {"id": 7, "body": "Is there an update?", "created_at": "2026-11-18T10:02:11Z",
   "author_role": "student", "author_name": "Asha Patel", "is_mine": true},
  {"id": 9, "body": "Plumber is visiting at 4 pm.", "created_at": "2026-11-18T11:40:03Z",
   "author_role": "staff", "author_name": "Hostel Office", "is_mine": false}
]
```

**Privacy:** a comment never carries the author's email, user id or the complaint id. Comments never appear in any feed response (7.7, 7.8, 7.11.9), in complaint detail (6.3, 6.8) or in status history (6.6).

**Storage:** table `complaint_comments` (migration `0015_complaint_comments`, S5-01): `body` has a database check of 1–1000 characters; foreign keys to `complaints` and `users` are `ON DELETE RESTRICT`; index on `(complaint_id, created_at, id)`.

**Not supported:** `PATCH` or `DELETE` on a comment (`405` on the collection, `404` on any `/comments/{id}` path).

### 7.17–7.18 Reserved for pending Sprint 5 work

- 7.17 Complaint feedback (student API) — proposed separately in `patches/07-proposed-feedback-backend.diff`, for review by Yash and Rushil.
- 7.18 Admin feedback summary — added by PR #116 when it is merged.

### 7.19 Password reset and change password — Sprint 5 (S5-25) `[MAIN]`

#### `POST /api/v1/auth/forgot-password` — `[MAIN]`

Requests a single-use password reset link sent to the user's university email address. Always returns `202 Accepted` with a neutral response to prevent user account enumeration. Email delivery is executed asynchronously off the synchronous request path via a background worker queue with internal retries.

**Access:** Public (`auth: false`).\
**Rate limiting:**
- **Per-email address limit:** Enforces at most 3 reset emails dispatched per address per hour (sliding window). Applies equally to registered and unregistered emails. Additional requests for that address are silently suppressed and continue to return the identical neutral `202 Accepted` response to prevent email enumeration via status or response timing.
- **Per-IP endpoint limit:** The recovery endpoint is protected by a dedicated per-IP rate limiter (at most 30 recovery requests per 60 seconds per IP address, separate from normal login traffic). Exceeding this limit returns `429 Too Many Requests`.\
**Request:**
```json
{
  "email": "student@dau.ac.in"
}
```
**Response: `202 Accepted`**
```json
{
  "message": "If this email address is registered, password reset instructions have been sent."
}
```
**Errors:**
- `422 Unprocessable Entity`: Invalid email format.
- `429 Too Many Requests`: Rate limit exceeded on recovery IP endpoint (`"Rate limit exceeded: 30 requests per 60s"`).

---

#### `POST /api/v1/auth/reset-password` — `[MAIN]`

Resets the user's password using the single-use token received in the password reset email.

**Access:** Public (`auth: false`).\
**Token rules:**
- Tokens are cryptographically secure, single-use, and valid for 30 minutes from generation.
- The raw token is sent only in the email link; the database stores only the SHA-256 hash.
- Issuing a replacement link expires previous outstanding links. The server checks expiry and unused status together in the update that consumes a link. A link replaced before that update fails with `400` and leaves the password unchanged.
- A successful reset marks the token as used and expires all other outstanding reset links for the account.
- All active login sessions (JWT bearer tokens) issued prior to the password reset or password change are immediately invalidated (`401 Unauthorized` on subsequent requests). Simply requesting additional password reset links does not invalidate existing login sessions.
- Google-only accounts (users registered via Google OAuth who initially have no local password) can set a local password through this reset flow; their existing Google identity link (`UserExternalIdentity`) is preserved so both Google and password logins remain enabled.
- New passwords must be at least 8 characters, at most 72 UTF-8 bytes, and cannot be purely whitespace.

**Request:**
```json
{
  "token": "raw-urlsafe-reset-token-here",
  "password": "NewSecurePassword123"
}
```
**Response: `200 OK`**
```json
{
  "message": "Password has been successfully reset. You can now log in with your new password."
}
```
**Errors:**
- `400 Bad Request`: Invalid, expired, replaced or previously used reset token.
- `422 Unprocessable Entity`: Password validation error (less than 8 chars, exceeds 72 bytes, or all whitespace).
- `429 Too Many Requests`: Rate limit exceeded.

---

#### `POST /api/v1/users/me/change-password` — `[MAIN]`

Changes the password for the currently authenticated user.

**Access:** Authenticated (`role: student | staff | admin | hmc`). Requires valid Bearer token (`401` if unauthenticated).\
**Rules:**
- Requires verifying the caller's `current_password`.
- Rejects new password if it is identical to `current_password`.
- Applies standard password constraints (min 8 chars, max 72 bytes, not all whitespace).
- Inactivates all outstanding password reset tokens for the user and invalidates prior login sessions upon successful change.

**Request:**
```json
{
  "current_password": "OldPassword123",
  "new_password": "NewSecurePassword123"
}
```
**Response: `200 OK`**
```json
{
  "message": "Password changed successfully."
}
```
**Errors:**
- `400 Bad Request`: Incorrect current password (`"Incorrect current password."`) or new password identical to current (`"New password cannot be the same as the current password."`).
- `401 Unauthorized`: Missing, expired, or invalid session token.
- `422 Unprocessable Entity`: New password validation error.

### 7.20 `GET /api/v1/admin/complaints` and `GET /api/v1/admin/complaints/{complaint_id}` — FINAL

Role `admin` only (students and staff `403`, no token `401`). Read-only: admins view and search; status changes stay with department staff (6.9).

| Query | Type | Default | Notes |
| --- | --- | --- | --- |
| `q` | string ≤ 100 | absent | Reference, title, description, department, hostel, wing, floor, **student name or email** |
| `status` | `submitted`, `in_progress`, `resolved`, `reopened` | absent | |
| `department_id` | integer > 0 | absent | |
| `hostel_id` | integer > 0 | absent | Complaints on a floor of this hostel |
| `visibility` | `private`, `public` | absent | |
| `date_from`, `date_to` | `YYYY-MM-DD` | absent | Inclusive; reversed range `422` |
| `sort` | `newest`, `oldest`, `updated` | `newest` | |
| `limit` / `offset` | 1–100 / ≥ 0 | `20` / `0` | Total in `X-Total-Count` |

List item: `{ id, title, description_preview, department_id, department_name, status, is_public, student_name, student_email, hostel, wing, floor, reopen_count, created_at, updated_at, resolved_at }`. Detail adds `description`, `visibility_scope`, `publication_status`; history is `GET /api/v1/complaints/{id}/history` (admins already allowed). Unknown id → `404`.

### 7.21 `PATCH /api/v1/users/me` — FINAL

Any active, signed-in role. Body `{ "name": "2-100 characters" }`. Whitespace is collapsed and trimmed; control characters → `422`. Any other field (`email`, `role`, `department_id`, `is_active`, `email_verified`, `id`, …) → `422` and nothing changes. The account is always the token's own account, so no other user can be edited. Returns the updated `UserSafeResponse`. Inactive accounts → `403`, no token → `401`. Email, role, department, hostel assignments and verification state stay read-only; students change their residence through 7.3.

### 7.22 HMC member routes — FINAL

Role `hmc` only (any other role `403`). An HMC account is the committee email of a Hostel Management Committee member. It is linked to one or more HMC groups (wing pair + floor; 7.8 definitions) in `hmc_group_moderators` (7.23). Only links to valid, active groups count. An HMC account is refused by every other staff, student and admin route.

**Routing at submission (`POST /api/v1/complaints`).** A complaint in the **Hostel** department with a canonical `floor_id` whose valid group has at least one active linked HMC account gets `handling_level = "hmc"`; private complaints are included. Every other complaint gets `handling_level = "staff"`, including a Hostel complaint whose group has no active HMC account, and complaints of every other department even in a hostel room. Hostel complaints always store `hmc_group_id`.

**Who sees what.**
- An HMC account sees Hostel complaints of its linked groups, at either level; escalated ones are read-only.
- **Hostel staff** see a Hostel complaint in `/staff/complaints` (list, detail, status, history) only when `handling_level = "staff"`, or while its group has no active linked HMC account. In the second case it appears at once, so nothing is stuck.
- Admins see everything.

| Route | Notes |
| --- | --- |
| `GET /hmc-member/me` | `{ groups: [{ id, name, hostel_id, hostel_name, wings, floor_name, is_active }] }`; empty when nothing is linked |
| `GET /hmc-member/complaints` | Query: `status`, `level` (`hmc` / `staff`), `q` (≤ 100), `date_from`, `date_to`, `sort` (`newest`/`oldest`/`updated`), `limit` 1–100 (50), `offset`. Item: `{ id, title, description_preview, status, is_public, handling_level, hmc_group_id, hmc_group_label, hostel, wing, floor, created_at, updated_at, resolved_at, escalated_at }`. No reporter identity |
| `GET /hmc-member/complaints/{id}` | Item plus `description, department_name, reopen_count, escalation_reason, can_act`. Not in the caller's groups (or missing) → `404` |
| `PATCH /hmc-member/complaints/{id}/status` | Body as 6.x staff status update: `{ status: "in_progress" \| "resolved", remark }`, same transitions as staff. Already escalated → `409`; invalid transition or concurrent change → `409` |
| `POST /hmc-member/complaints/{id}/escalate` | Body `{ reason }` (5–500 characters after collapsing spaces). Only while `handling_level = "hmc"` and status is `submitted`, `in_progress` or `reopened`; otherwise `409`. Sets `handling_level = "staff"`, `escalated_at`, `escalated_by_id`, `escalation_reason`, and writes a status-history row (same status, remark `"Escalated to hostel staff by HMC: <reason>"`). **No automatic escalation** |

`GET /api/v1/complaints/{id}/history` also accepts an HMC account for complaints of its groups. A student reopening a resolved complaint keeps its current level.

Fields added to existing responses (additive):
- `ComplaintResponse` (student): `handling_level`, `hmc_group_label`, `escalated_at`.
- Staff queue item: `escalated_at`.
- Staff detail: `handling_level`, `hmc_group_label`, `escalated_at`, `escalation_reason`.
- Admin list item: `handling_level`, `escalated_at`.
- Admin detail: `hmc_group_label`, `escalation_reason`.

### 7.23 HMC member management — FINAL

Active **Hostel-department staff** (only for groups in their assigned hostels; other groups `404`) and **admins** (all hostels). Others: `403`.

| Route | Notes |
| --- | --- |
| `GET /hmc-groups[?hostel_id=]` | `[{ group: HmcGroupSummary, members: [{ id, name, email, is_active }] }]` for active groups in the caller's hostels |
| `GET /hmc-groups/accounts` | Every account with role `hmc` |
| `POST /hmc-groups/{group_id}/members` | Body `{ user_id }`. The user must be an active `hmc` account (`422`); the group must be valid (`409`); already linked → `409`. `201` with the group and its members |
| `POST /hmc-groups/{group_id}/members/{user_id}/remove` | `204`; not linked → `404`. If no active member is left, that group's HMC-level complaints show up for Hostel staff at once. (POST instead of DELETE so the CORS method list does not change.) |

HMC accounts are created by an administrator with `python -m app.scripts.create_staff_user --role hmc --email <committee email> --name "<label>"`. Changing an account to another role removes its links. Migration `0018_hmc_complaint_handling` adds the `hmc` role and the complaint columns; existing complaints get `handling_level = 'staff'`.

### 7.24 Staff and HMC member sign-up — FINAL

Agreed with the team on 2 December 2026. The sign-up page has a **Student / Staff** tab. **Login is unchanged** (`POST /auth/login` for everyone).

**Codes.** The admin keeps one shared code per kind of account: `staff` (department staff) and `hmc` (HMC members).
- `generate` returns the code once, in the format `XXXX-XXXX-XXXX` (12 characters, no 0/O/1/I/L). Only a SHA-256 hash is stored, in `staff_signup_codes` (migration `0019`).
- Generating again replaces the old code. `disable` deletes it, and that sign-up is then closed.
- Codes are checked case-insensitively; spaces and dashes are ignored.

**`GET /auth/staff-signup/options`** is public. Each server process allows 60 requests per IP address in a rolling 60-second window. Excess requests return `429 Too Many Requests` with a `Retry-After` header in seconds. Loading options does not consume the login limit.

A successful request returns `200 OK` with the following fields.

```ts
{ staff_signup_open: boolean; hmc_signup_open: boolean;
  departments: { id: number; name: string }[];                     // empty while staff sign-up is off
  hostels: { hostel_id: number; hostel_name: string;                // empty while HMC sign-up is off
             wing_pairs: { label: string /* "A-B" */; floors: { hmc_group_id: number; floor_name: string }[] }[] }[] }
```
Only valid, active HMC groups (7.8) are listed: 23 on the DAU structure.

**`POST /auth/register/staff`** body:

| Field | Rule |
| --- | --- |
| `name`, `email`, `password` | Same rules as student registration, including the campus email domains |
| `account_type` | `staff` or `hmc` |
| `signup_code` | Must match the code of the **same** account type |
| `department_id` | Required for `staff`; not allowed for `hmc` |
| `hmc_group_id` | Required for `hmc`; not allowed for `staff` |

Other fields → `422`.

Result:
- **`staff`**: role `staff` with that department. A Hostel-department account sees no hostel complaints until the admin assigns its hostels (7.x admin staff hostels).
- **`hmc`**: role `hmc`, no department, linked at once to the chosen HMC group (`assigned_by` = the new account itself). Hostel staff can still unlink it (7.23).
- In both cases `email_verified = true` and no verification email is sent: the code replaces email verification (team decision). The response is `201` `UserSafeResponse` with `message: "Your account has been created. You can sign in now."` No token is returned.

Errors:
- wrong code, or a code of the other kind, or sign-up off → `403` `"This sign-up code is not valid. Ask the admin for the current code."`;
- existing email → `409`;
- inactive department or invalid group → `422`;
- more than 15 auth requests a minute from one IP → `429`.

The admin role can never be created here. Admins (and staff for special cases) can still be created with `create_staff_user`.


### 7.17 Complaint feedback — PROPOSED (S5-08)

Routes:
- `GET /api/v1/complaints/{complaint_id}/feedback`
- `POST /api/v1/complaints/{complaint_id}/feedback`

Only the authenticated student who owns the complaint may read or submit feedback. Missing and another student's complaints both return `404`; non-student roles return `403`; missing authentication returns `401`.

- **GET:** returns the feedback object or JSON `null` if none exists.
- **POST:** accepts a strict integer rating from 1 through 5 and an optional comment trimmed before the 500-character limit is applied. Whitespace-only comments become `null`.
- Submission is accepted only while the complaint is `resolved`; other statuses return `409`.
- One feedback record is allowed per complaint for its lifetime, including after reopen/re-resolve. The unique `complaint_id` constraint guards concurrent submissions; an integrity conflict is rolled back and returned as `409`.

This API remains **PROPOSED** until PR #163 is reviewed and merged. The feedback table is provided by migration `0016_complaint_feedback` (PR #110); no new migration is required.

## 8. Privacy rules

1. A private complaint is visible only to its creator, authorized staff of its assigned department and admins. It never appears in a student/public feed or in another student's duplicate suggestions.
2. A non-Hostel complaint with **no hostel-specific location** may appear in its authenticated campus-wide department feed only after publication. Any complaint affecting a hostel location stays hostel-scoped **even when assigned to IT or another department**. Hostel-department complaints, including ones missing a location, must never be published to a campus-wide department feed.
3. A student sees hostel-scoped published complaints **only from the floors of their own HMC group**, derived from their verified residence. Other groups' and other hostels' complaints are inaccessible even by guessing IDs or searching duplicates. Unknown, ambiguous, text-only, unverified or unmapped locations fail closed.
4. A report located in the student's own verified hostel auto-publishes; a report about any other hostel, or by a student without a verified residence, needs review. A report with no canonical floor stays `pending_mapping`.
5. Public feeds and duplicate suggestions never expose `description`, `created_by_id`, reporter name/email or internal moderation notes; the backend may use descriptions internally *only after* applying visibility filters. Do not reuse the existing `PublicComplaintFeedItem` (which includes `description`) as the student-facing DTO.
6. Complaint status history exposes `actor_id` only, not actor names/email. A requested out-of-scope complaint ID returns `404` rather than confirming the record exists.
7. Hostel publication moderation is limited to active admins and active Hostel-department staff. Membership of any other department does not grant publication authority. Student identity is shown only in independently authorized internal verification/moderation workflows.



## 9. System health responses

`GET /health` returns HTTP 200 with fields:

```json
{"status":"healthy","project":"CCMS","version":"1.0.0","environment":"development","database":"operational"}
```

When DB is unavailable, response still has HTTP 200, but `status` is `degraded` and `database` is `unavailable`. Other fields reflect server configuration.

`GET /health/ready` returns HTTP 200 when DB reachable and HTTP 503 otherwise, with:

```json
{"ready":true,"database":"operational"}
```

## 10. Error representation

The app's global HTTP exception handler returns `{ "detail": <exc.detail> }`. Usually `detail` is a human-readable string. Validation errors returned through its request-validation handler use:

```json
{"detail":[{"field":"body -> title","message":"...","type":"value_error"}]}
```

Clients must therefore handle `detail` as a **string**, an **array** (validation), or, from Sprint 3, an **object** `{code, message}` (section 7).

**Integration note:** `frontend/src/api/client.ts` currently handles string and array `detail` only, not object-shaped `detail`. Object-detail handling (reading `detail.code` and `detail.message`) must be implemented as part of **S3-21**.

Some manual `422` errors (e.g. reversed `date_from`/`date_to`) use a string `detail`. OAuth callback is HTML rather than the standard JSON error model. Rate-limited auth endpoints may yield `429` and a `Retry-After` header. Account email delivery errors can yield `502`. Unhandled errors return `500` with a generic message.

## 11. Decisions and integration checklist

**Resolved Sprint 3 decisions:**

- **Admin history access** (6.6): confirmed; admins may read any complaint's history.
- **Residence queue identity fields** (7.4): `student_name` and `student_email` are included, for authorized Hostel staff and admins only.
- **Legacy location fields** (7.6): text columns kept for compatibility; clients send `floor_id`; server fills display names; columns not dropped before the final release.
- **Residence update method** (7.3): `PATCH`, which CORS and the frontend client already support.
- **Incomplete verified residence location** (7.8): do not grant any hostel feed access; treat as `403 residence_not_verified` until the floor, wing and hostel are active and the residence is re-verified.
- **Verified residence without a valid hostel** (7.8): `403` with code `residence_not_verified` (fail closed).
- **Missing or inactive Hostel department** (7.8): `404`.
- **Staff/admin `hostel_id`** (7.8): never ignored. The location hierarchy is integrated on `main`, so it filters by canonical hostel; `503 hostel_selection_unavailable` is not used.
- **Student-supplied `hostel_id`** (7.8): a well-formed value returns `403` with code `hostel_selection_forbidden`; malformed values get the standard `422`.
- **Unknown or inactive staff/admin `hostel_id`** (7.8): `404` with code `hostel_not_found`.
- **Error precedence** (7.8): the order implemented on `main` is listed in the 7.8 access table; clients should still branch on each condition rather than on order. Every case fails closed.
- **Nullable hostel feed locations** (7.1, 7.8): `hostel`, `wing`, `floor` are `string | null` for legacy complaints; canonical IDs stay authoritative.
- **Legacy complaints without canonical IDs** (7.8): excluded from student HMC feeds; records preserved for verified backfill and never used to infer group membership.

**Final release decision — HMC group visibility (replaces the Sprint 4 Model 2 student feed below):**

- **Student feed (7.8):** a verified resident sees only their own HMC group (canonical wing pair on their floor). The hostel-wide view and `scope=hostel|wing|floor` were removed; `scope` is now ignored.
- **Publication (7.11):** auto-publish only for a report about the reporter's own group; every other located report (another group, another hostel, an unmapped floor) goes to Hostel-department staff/admin review and, once approved, is visible to the affected group.
- **Groups:** created by `backend/scripts/init_hmc_groups.py` (dry run by default; never overwrites; never touches residences). No migration: the Sprint 3 tables are reused.
- **New route:** `GET /feeds/hostel/group` (7.8.1). New error code: `hmc_group_unavailable`.
- **Unchanged:** moderation roles, unpublish, audit rows, department feeds, private complaints, staff and admin feeds.

**Integration decisions that were open before the PR #46 merge, as resolved on `main`:** (a) the canonical v3 `/feeds/...` routes are implemented; the `/complaints/feed...` routes were not merged; (b) residences, complaints and HMC groups use the PR #47 `Hostel/HostelWing/HostelFloor` hierarchy, with no separate building/floor/wing tables; (c) Hostel-department staff and admins read the hostel feed, while publication moderation is a separate admin/designated-moderator permission (7.11); (d) nothing is shared with other groups automatically; sharing a complaint with another group on the same floor level needs an explicit audience decision (7.11.5). The Sprint 4 decision below replaces (c) and (d) and the HMC-group basis of the student feed.

**Sprint 4 decision** (implemented in S4-09; **its student-feed parts are superseded by the final release decision above**):

- **Hostel feed (7.8):** changes to the agreed **Model 2**. Verified residents see public complaints from their own hostel, with `scope=hostel|wing|floor`.
- **Publication (7.6, 7.11):** a verified resident's public complaint about their own hostel publishes immediately; every other public hostel complaint goes to Hostel-department staff/admin review.
- **Unpublish (7.11.3):** stays.
- **Removed (7.11.4–7.11.8):** HMC group, audience and moderator-designation routes: `GET /hmc/groups`, `PATCH /hmc/groups/{group_id}/moderators/{user_id}`, `GET`/`POST /hmc/complaints/{complaint_id}/audiences` and `POST /hmc/complaints/{complaint_id}/audiences/{group_id}/revoke`.
- **Scope meanings (7.8):** `hostel` is the whole verified hostel, `wing` is the student's own wing, `floor` is the student's own floor in that wing only. `scope` is for students; staff and admins use `hostel_id`.
- **`floor_id` required for Hostel complaints (6.1):** `HOSTEL_COMPLAINT_REQUIRES_FLOOR_ID` defaults to `true`.

**Implementation TODOs** (work still to do; these are not open design decisions):

1. **Object-shaped error `detail`:** add handling for `{"detail":{"code","message"}}` to `frontend/src/api/client.ts` as part of S3-21 (section 10). This includes every Sprint 3 code returned on `main`: `hostel_feed_required`, `residence_not_verified`, `hostel_selection_forbidden` and `hostel_not_found`.
2. **Residence integration:** done. Residences are stored in `student_residences` (migration `0009`) and verified through 7.5. A student without a verified residence on an active floor receives `403 residence_not_verified` from the hostel feed.
3. **Canonical location integration:** done. Alembic order is `0008` (hostel hierarchy) → `0009` (student residences) → `0010` (complaint `floor_id`) → `0011` (publication fields and audit) → `0012` (complaint HMC audiences), single head. No separate `buildings`/`floors`/`wings` tables are created. Run `alembic upgrade head` before depending on these tables.
4. **Feed schema/publication:** use a DTO matching 7.10 and filter on publication status plus the student's verified hostel before fetching student feed details or similarity candidates; never expose `PublicComplaintFeedItem` as-is.
5. **Test against runtime:** after each Sprint 3 merge, regenerate OpenAPI from the deployment and compare paths, schemas, authorization, CORS, errors and examples against this document. Run `alembic upgrade head` on the target DB before depending on new tables/columns.
6. **Documentation synchronization:** update `docs/FRONTEND_HANDOFF.md` and `docs/README.md` links as needed, without duplicating this contract. The route namespace stays `/api/v1`.

## 12. Change control

- **This document is the canonical API contract** (v3 merged in PR #43). Contract changes are made through a PR approved by Taksh; no route, request/response field, access rule or error code is final until merged.
- When a `[S3-PLANNED]` route merges, the same PR (or a follow-up docs PR approved by Taksh) changes its tag to `[MAIN]` and corrects any detail that differs from the implementation.
- Backend route owners confirm paths, bodies, schemas, permissions, filters and errors against code and OpenAPI; frontend owners add typed API functions and screens only when the matching backend route is `[MAIN]`.

### 7.18 `GET /api/v1/admin/metrics/feedback` - [MAIN]

**Access:** Active administrators only. `401` for missing/invalid token; `403` for non-admin users.

**Request:** No parameters.

**Response:** `200 FeedbackMetricsResponse`.

```ts
interface DepartmentFeedbackSummary {
  department_id: number;
  department_name: string;
  count: number;
  average_rating: number | null;
}

interface FeedbackMetricsResponse {
  count: number;
  average_rating: number | null;
  distribution: Record<1 | 2 | 3 | 4 | 5, number>;
  by_department: DepartmentFeedbackSummary[];
}
```

**Example response:**

```json
{
  "count": 4,
  "average_rating": 4.25,
  "distribution": {
    "1": 0,
    "2": 1,
    "3": 0,
    "4": 0,
    "5": 3
  },
  "by_department": [
    {
      "department_id": 1,
      "department_name": "IT",
      "count": 4,
      "average_rating": 4.25
    }
  ]
}
```

**Rules:**
- Distribution always contains all five rating buckets (1-5), including zero counts.
- Overall and department averages are rounded to two decimal places.
- Overall average is `null` when there is no feedback.
- Empty result returns `count: 0`, `average_rating: null`, all buckets as `0`, and `by_department: []`.
- `by_department` contains only departments with feedback.
- All summary values are calculated from one database query.

**Errors:** `401 Unauthorized`; `403 Forbidden`.

### Deployment and profile compatibility notes

- `GET /health` includes `commit` (the 40-character Render Git SHA, or null if unavailable), and is not cached. Health remains HTTP 200 even if database connectivity is degraded.
- Safe user profile responses include `has_password` (boolean for stored accounts; null if unknown). It indicates local password availability, never the password hash. Older clients may ignore the field. Google-only users can set a password via the existing email recovery flow.
