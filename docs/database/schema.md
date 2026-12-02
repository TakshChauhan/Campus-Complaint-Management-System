# CCMS Database Schema

This document describes the database tables, columns, keys, constraints and relationships used by the Campus Complaint Management System (CCMS).

The schema is based on the SQLAlchemy models and Alembic migrations.

## 1. Identity and Access Management

This section covers user accounts, departments, external login identities, OAuth transactions, OAuth handoff tickets and email verification tokens.

### 1.1 `users`

Stores the registered users of the system, including students, staff and administrators.

| Column | Data type | Constraints / Description |
|---|---|---|
| id | Integer | Primary key, indexed |
| name | VARCHAR(100) | NOT NULL |
| email | VARCHAR(255) | NOT NULL, UNIQUE, indexed |
| password_hash | VARCHAR(255) | Nullable |
| role | VARCHAR(20) | NOT NULL, default: `student`, indexed |
| is_active | Boolean | NOT NULL, default: `true` |
| email_verified | Boolean | NOT NULL, default: `false` |
| email_verified_at | DateTime (timezone-aware) | Nullable |
| email_verification_required | Boolean | NOT NULL, default: `false` |
| department_id | Integer | Nullable, FK → `departments.id`, ON DELETE SET NULL |
| created_at | DateTime (timezone-aware) | NOT NULL, default: current timestamp |

**Check constraint:**
- `ck_users_role`: role must be `student`, `staff` or `admin`.

**Relationships:**
- A user may belong to one department.
- A user can create multiple complaints.
- A user can have multiple email verification tokens.
- A user can have multiple external login identities.
- A user can have multiple complaint comments and feedback records.
- A user can have one student residence record.
- A user can have multiple hostel assignments.

### 1.2 `departments`

Stores the departments responsible for handling complaints.

| Column | Data type | Constraints / Description |
|---|---|---|
| id | Integer | Primary key, indexed |
| name | VARCHAR(100) | NOT NULL, UNIQUE, indexed |
| description | VARCHAR(500) | Nullable |
| is_active | Boolean | NOT NULL, default: `true`, indexed |
| created_at | DateTime (timezone-aware) | NOT NULL, default: current timestamp |

**Relationships:**
- One department can be associated with multiple users.
- One department can handle multiple complaints.

### 1.3 `user_external_identities`

Maps internal CCMS user accounts to external identity providers, such as Google OAuth/OIDC.

| Column | Data type | Constraints / Description |
|---|---|---|
| id | Integer | Primary key, indexed |
| user_id | Integer | NOT NULL, FK → `users.id`, ON DELETE CASCADE, indexed |
| provider | VARCHAR(50) | NOT NULL, default: `google` |
| provider_user_id | VARCHAR(255) | NOT NULL, indexed; external provider subject identifier |
| email | VARCHAR(255) | Nullable; email reported by the provider |
| created_at | DateTime (timezone-aware) | NOT NULL, default: current timestamp |

**Unique constraints:**
- `uq_external_identities_provider_sub`: combination of `provider` and `provider_user_id` must be unique.
- `uq_external_identities_user_provider`: combination of `user_id` and `provider` must be unique.

**Relationship:**
- Each external identity belongs to one user.
- Deleting a user cascades to their external identity records.

### 1.4 `oauth_transactions`

Stores temporary OAuth login transaction information, including state and PKCE-related data.

| Column | Data type | Constraints / Description |
|---|---|---|
| id | Integer | Primary key, indexed |
| state_hash | VARCHAR(64) | NOT NULL, UNIQUE, indexed; SHA-256 hash of random state |
| nonce | VARCHAR(128) | NOT NULL |
| code_verifier_encrypted | VARCHAR(512) | NOT NULL; encrypted PKCE verifier |
| origin | VARCHAR(255) | NOT NULL; verified frontend origin |
| client_challenge | VARCHAR(128) | NOT NULL; frontend S256 challenge |
| expires_at | DateTime (timezone-aware) | NOT NULL, indexed |
| created_at | DateTime (timezone-aware) | NOT NULL, default: current timestamp |

**Purpose:**
- Stores short-lived information required during OAuth login.
- The expiry timestamp supports time-limited transactions.

### 1.5 `oauth_handoff_tickets`

Stores single-use handoff tickets used to complete the OAuth login flow.

| Column | Data type | Constraints / Description |
|---|---|---|
| id | Integer | Primary key, indexed |
| ticket_hash | VARCHAR(64) | NOT NULL, UNIQUE, indexed; SHA-256 hash of the opaque ticket |
| user_id | Integer | NOT NULL, FK → `users.id`, ON DELETE CASCADE, indexed |
| client_challenge | VARCHAR(128) | NOT NULL |
| origin | VARCHAR(255) | NOT NULL; exact frontend origin |
| expires_at | DateTime (timezone-aware) | NOT NULL, indexed |
| consumed_at | DateTime (timezone-aware) | Nullable; records when the ticket is consumed |
| created_at | DateTime (timezone-aware) | NOT NULL, default: current timestamp |

**Relationship:**
- Each handoff ticket belongs to one user.
- Deleting a user cascades to their handoff tickets.

### 1.6 `verification_tokens`

Stores hashed email verification tokens associated with user accounts.

| Column | Data type | Constraints / Description |
|---|---|---|
| id | Integer | Primary key, indexed |
| user_id | Integer | NOT NULL, FK → `users.id`, ON DELETE CASCADE, indexed |
| token_hash | VARCHAR(64) | NOT NULL, UNIQUE, indexed |
| expires_at | DateTime (timezone-aware) | NOT NULL, indexed |
| used_at | DateTime (timezone-aware) | Nullable |
| created_at | DateTime (timezone-aware) | NOT NULL, default: current timestamp |

**Relationship:**
- Each verification token belongs to one user.
- Deleting a user cascades to their verification tokens.

---

## 2. Hostel and Residence Management

This section describes the campus hostel hierarchy, student residence verification and staff hostel assignments.

### 2.1 `hostels`

Stores the main hostel clusters in the campus.

| Column | Data type | Constraints / Description |
|---|---|---|
| id | Integer | Primary key |
| code | VARCHAR(32) | NOT NULL, UNIQUE |
| name | VARCHAR(100) | NOT NULL |
| is_active | Boolean | NOT NULL, default: `true` |
| created_at | DateTime (timezone-aware) | NOT NULL, default: current timestamp |

**Constraints:**
- `uq_hostels_code`: hostel code must be unique.
- `ck_hostels_code_canonical`: code must be uppercase, trimmed and non-empty.
- `ck_hostels_name_nonempty`: name must not be empty or whitespace-only.

**Relationships:**
- One hostel can contain multiple wings.
- One hostel can have multiple staff assignments.

### 2.2 `hostel_wings`

Stores the physical wings or buildings within a hostel.

| Column | Data type | Constraints / Description |
|---|---|---|
| id | Integer | Primary key |
| hostel_id | Integer | NOT NULL, FK → `hostels.id`, ON DELETE RESTRICT, indexed |
| code | VARCHAR(32) | NOT NULL, UNIQUE |
| name | VARCHAR(100) | NOT NULL |
| is_active | Boolean | NOT NULL, default: `true` |
| created_at | DateTime (timezone-aware) | NOT NULL, default: current timestamp |

**Constraints:**
- `uq_hostel_wings_code`: wing code must be unique.
- `ck_hostel_wings_code_canonical`: code must be uppercase, trimmed and non-empty.
- `ck_hostel_wings_name_nonempty`: name must not be empty or whitespace-only.

**Relationships:**
- Each wing belongs to one hostel.
- One wing can contain multiple floors.
- Deleting a referenced hostel is restricted.

### 2.3 `hostel_floors`

Stores individual floors within hostel wings.

| Column | Data type | Constraints / Description |
|---|---|---|
| id | Integer | Primary key |
| wing_id | Integer | NOT NULL, FK → `hostel_wings.id`, ON DELETE RESTRICT, indexed |
| code | VARCHAR(32) | NOT NULL |
| name | VARCHAR(100) | NOT NULL |
| is_active | Boolean | NOT NULL, default: `true` |
| created_at | DateTime (timezone-aware) | NOT NULL, default: current timestamp |

**Constraints:**
- `uq_hostel_floors_wing_code`: floor code must be unique within its wing.
- `ck_hostel_floors_code_canonical`: code must be uppercase, trimmed and non-empty.
- `ck_hostel_floors_name_nonempty`: name must not be empty or whitespace-only.

**Relationships:**
- Each floor belongs to one hostel wing.
- One floor can be associated with multiple student residence records.
- Deleting a referenced wing is restricted.

### 2.4 `student_residences`

Stores a student's declared hostel floor and the verification status of their residence.

| Column | Data type | Constraints / Description |
|---|---|---|
| id | Integer | Primary key |
| student_id | Integer | NOT NULL, FK → `users.id`, ON DELETE RESTRICT |
| floor_id | Integer | NOT NULL, FK → `hostel_floors.id`, ON DELETE RESTRICT, indexed |
| status | VARCHAR(16) | NOT NULL, default: `pending` |
| remark | Text | Nullable |
| verified_by_id | Integer | Nullable, FK → `users.id`, ON DELETE RESTRICT |
| verified_at | DateTime (timezone-aware) | Nullable |
| submitted_at | DateTime (timezone-aware) | NOT NULL, default: current timestamp |
| updated_at | DateTime (timezone-aware) | NOT NULL, default: current timestamp; updated on modification |

**Constraints:**
- `uq_student_residences_student_id`: each student can have at most one residence record.
- `ck_student_residences_status`: status must be `pending`, `verified` or `rejected`.

**Indexes:**
- `ix_student_residences_floor_id` on `floor_id`.
- `ix_student_residences_status_submitted_at` on `(status, submitted_at, id)`.

**Relationships:**
- Each residence record belongs to one student.
- Each residence record refers to one hostel floor.
- `verified_by_id` identifies the user who verified or reviewed the residence.
- Student and verifier records are protected from deletion while referenced.

### 2.5 `staff_hostel_assignments`

Maps staff members to the hostels they are responsible for supporting.

| Column | Data type | Constraints / Description |
|---|---|---|
| id | Integer | Primary key |
| user_id | Integer | NOT NULL, FK → `users.id`, ON DELETE RESTRICT |
| hostel_id | Integer | NOT NULL, FK → `hostels.id`, ON DELETE RESTRICT |
| assigned_by_id | Integer | NOT NULL, FK → `users.id`, ON DELETE RESTRICT |
| created_at | DateTime (timezone-aware) | NOT NULL, default: current timestamp |

**Constraints:**
- `uq_staff_hostel_assignments_user_hostel`: the same staff member cannot be assigned to the same hostel more than once.

**Relationships:**
- Each assignment links one user to one hostel.
- `assigned_by_id` records the user who created the assignment.
- A staff member can have assignments to multiple hostels.
- Deleting a referenced user or hostel is restricted.

---
