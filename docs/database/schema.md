# CCMS Database Schema

This document describes the database tables, columns, keys, constraints and relationships used by the Campus Complaint Management System (CCMS).

The schema is based on the SQLAlchemy models and Alembic migrations.

## 1. Identity and Access Management

This section covers user accounts, departments, external login identities, OAuth transactions, OAuth handoff tickets, email verification tokens and password reset tokens.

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

### 1.7 `password_reset_tokens`

Stores hashed, time-limited password reset tokens associated with user accounts. This table is created directly by Alembic migration `0017_password_reset_tokens`.

| Column | Data type | Constraints / Description |
|---|---|---|
| id | Integer | Primary key, indexed |
| user_id | Integer | NOT NULL, FK → `users.id`, ON DELETE CASCADE, indexed |
| token_hash | VARCHAR(64) | NOT NULL, UNIQUE |
| expires_at | DateTime (timezone-aware) | NOT NULL, indexed |
| used_at | DateTime (timezone-aware) | Nullable |
| created_at | DateTime (timezone-aware) | NOT NULL, default: current timestamp |

**Constraints:**
- `uq_password_reset_tokens_token_hash`: token hash must be unique.

**Indexes:**
- `ix_password_reset_tokens_id` on `id`.
- `ix_password_reset_tokens_user_id` on `user_id`.
- `ix_password_reset_tokens_expires_at` on `expires_at`.

**Relationship:**
- Each password reset token belongs to one user.
- Deleting a user cascades to their password reset tokens.

**Implementation note:**
- The table is created by Alembic migration `0017_password_reset_tokens`.
- No corresponding SQLAlchemy model was found in the inspected model files.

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

## 3. Complaint Management

This section describes complaint records and their lifecycle history.

### 3.1 `complaints`

Stores complaints submitted by students and tracks their assignment, location, lifecycle and public-feed publication information.

| Column | Data type | Constraints / Description |
|---|---|---|
| id | Integer | Primary key, indexed |
| title | VARCHAR(120) | NOT NULL |
| description | Text | NOT NULL |
| department_id | Integer | NOT NULL, FK → `departments.id`, ON DELETE RESTRICT, indexed |
| created_by_id | Integer | NOT NULL, FK → `users.id`, ON DELETE RESTRICT, indexed |
| status | VARCHAR(30) | NOT NULL, default: `submitted`, indexed |
| is_public | Boolean | NOT NULL, default: `false` |
| hostel | VARCHAR(100) | Nullable; legacy location field |
| wing | VARCHAR(50) | Nullable; legacy location field |
| floor | VARCHAR(20) | Nullable; legacy location field |
| floor_id | Integer | Nullable, FK → `hostel_floors.id`, ON DELETE RESTRICT, indexed |
| visibility_scope | VARCHAR(24) | NOT NULL, default: `private`, indexed |
| feed_review_status | VARCHAR(16) | NOT NULL, default: `not_required`, indexed |
| publication_status | VARCHAR(24) | NOT NULL, default: `private`, indexed |
| feed_reviewed_by_id | Integer | Nullable, FK → `users.id`, ON DELETE RESTRICT |
| feed_reviewed_at | DateTime (timezone-aware) | Nullable |
| feed_review_note | Text | Nullable |
| created_at | DateTime (timezone-aware) | NOT NULL, default: current timestamp |
| updated_at | DateTime (timezone-aware) | NOT NULL, default: current timestamp; updated on modification |
| resolved_at | DateTime (timezone-aware) | Nullable |
| reopen_count | Integer | NOT NULL, default: `0` |

**Check constraints:**

- `ck_complaints_visibility_scope`: visibility scope must be `private`, `department_public` or `hmc_group_public`.
- `ck_complaints_feed_review_status`: feed review status must be `not_required`, `pending`, `approved`, `auto_approved` or `rejected`.
- `ck_complaints_publication_status`: publication status must be `private`, `pending_review`, `pending_mapping`, `published` or `rejected`.
- `ck_complaints_public_scope_consistency`: private complaints must have `is_public = false`; public scopes must have `is_public = true`.
- `ck_complaints_department_public_no_location`: department-public complaints cannot contain a floor reference or hostel, wing or floor text location.

**Lifecycle status note:**
- The `status` column defaults to `submitted` and is indexed.
- The inspected Alembic migrations do not define a database CHECK constraint restricting the allowed values of `status`.
- Status changes are recorded separately in the `complaint_status_history` table, including the previous status, new status, acting user, optional remark and timestamp.

**Index:**
- `ix_complaints_created_by_id_created_at` on `(created_by_id, created_at)`.

**Relationships:**
- Each complaint belongs to one department.
- Each complaint is created by one user.
- A complaint can have multiple status history records.
- A complaint can have multiple comments.
- A complaint can have one feedback record.
- A complaint can have multiple publication audit records and HMC audience records.
- A complaint may refer to one hostel floor.

**Deletion rule:**
- Complaint deletion is restricted when dependent records reference it. Its history and related records are retained for accountability.

### 3.2 `complaint_status_history`

Stores the history of status changes made to complaints.

| Column | Data type | Constraints / Description |
|---|---|---|
| id | Integer | Primary key |
| complaint_id | Integer | NOT NULL, FK → `complaints.id`, ON DELETE RESTRICT, indexed |
| from_status | VARCHAR(30) | Nullable; previous status |
| to_status | VARCHAR(30) | NOT NULL; new status |
| actor_id | Integer | NOT NULL, FK → `users.id`, ON DELETE RESTRICT |
| remark | Text | Nullable |
| created_at | DateTime (timezone-aware) | NOT NULL, default: current timestamp |

**Relationships:**
- Each history record belongs to one complaint.
- Each history record identifies the user who performed the status change.
- One complaint can have multiple history records.
- The history records are ordered by their IDs in the complaint relationship.

**Purpose:**
- Maintains an audit trail of complaint status changes.
- Records the previous status, new status, acting user, optional remark and timestamp.

---

### 3.3 `complaint_comments`

Stores comments added by users to complaint discussions.

| Column | Data type | Constraints / Description |
|---|---|---|
| id | Integer | Primary key |
| complaint_id | Integer | NOT NULL, FK → `complaints.id`, ON DELETE RESTRICT |
| author_id | Integer | NOT NULL, FK → `users.id`, ON DELETE RESTRICT |
| body | Text | NOT NULL; must contain 1–1000 characters after trimming whitespace |
| created_at | DateTime (timezone-aware) | NOT NULL, default: current timestamp |

**Check constraint:**
- `ck_complaint_comments_body_length`: trimmed comment body must contain between 1 and 1000 characters.

**Index:**
- `ix_complaint_comments_complaint_created_id` on `(complaint_id, created_at, id)`.

**Relationships:**
- Each comment belongs to one complaint.
- Each comment is written by one user.
- A complaint can have multiple comments.
- A user can write multiple complaint comments.

### 3.4 `complaint_feedback`

Stores student ratings and optional feedback comments for complaints.

| Column | Data type | Constraints / Description |
|---|---|---|
| id | Integer | Primary key |
| complaint_id | Integer | NOT NULL, UNIQUE, FK → `complaints.id`, ON DELETE RESTRICT |
| student_id | Integer | NOT NULL, FK → `users.id`, ON DELETE RESTRICT |
| rating | SmallInteger | NOT NULL; value must be between 1 and 5 |
| comment | Text | Nullable; maximum length 500 characters |
| created_at | DateTime (timezone-aware) | NOT NULL, default: current timestamp |

**Check constraints:**
- `ck_complaint_feedback_rating`: rating must be between 1 and 5.
- `ck_complaint_feedback_comment_length`: comment must be NULL or contain at most 500 characters.

**Relationships:**
- Each feedback record belongs to one complaint.
- Each feedback record is submitted by one student.
- The unique constraint on `complaint_id` allows at most one feedback record per complaint.
- A user can submit feedback for multiple complaints.

---

### 3.5 `complaint_publication_audit`

Stores an append-only audit trail of public-feed review, unpublishing and audience-related actions.

| Column | Data type | Constraints / Description |
|---|---|---|
| id | Integer | Primary key |
| complaint_id | Integer | NOT NULL, FK → `complaints.id`, ON DELETE RESTRICT |
| actor_user_id | Integer | NOT NULL, FK → `users.id`, ON DELETE RESTRICT |
| action | VARCHAR(24) | NOT NULL; action performed |
| previous_status | VARCHAR(24) | NOT NULL |
| new_status | VARCHAR(24) | NOT NULL |
| note | Text | Nullable |
| created_at | DateTime (timezone-aware) | NOT NULL, default: current timestamp |

**Indexes:**
- `ix_complaint_publication_audit_complaint_id` on `complaint_id`.
- `ix_complaint_publication_audit_actor_user_id` on `actor_user_id`.

**Relationships:**
- Each audit record belongs to one complaint.
- Each audit record identifies the user who performed the action.
- A complaint can have multiple publication audit records.

**Purpose:**
- Maintains an audit trail of public-feed actions.
- Records the action, previous status, new status, actor, optional note and timestamp.

### 3.6 `complaint_hmc_audiences`

Records HMC group audience assignments associated with complaints, including the source of each assignment and the user responsible for the decision. These records describe audience assignment metadata and do not determine public-feed visibility.

| Column | Data type | Constraints / Description |
|---|---|---|
| id | Integer | Primary key |
| complaint_id | Integer | NOT NULL, FK → `complaints.id`, ON DELETE RESTRICT |
| hmc_group_id | Integer | NOT NULL, FK → `hmc_groups.id`, ON DELETE CASCADE |
| source | VARCHAR(24) | NOT NULL; identifies the audience assignment source |
| decided_by_id | Integer | NOT NULL, FK → `users.id`, ON DELETE RESTRICT |
| note | Text | Nullable |
| created_at | DateTime (timezone-aware) | NOT NULL, default: current timestamp |

**Check constraint:**
- `ck_complaint_hmc_audiences_source`: source must be `responsible_group` or `shared_floor`.

**Unique constraint:**
- `uq_complaint_hmc_audiences_complaint_group`: a complaint and HMC group combination must be unique.

**Index:**
- `ix_complaint_hmc_audiences_hmc_group_id` on `hmc_group_id`.

**Relationships:**
- Each audience record belongs to one complaint.
- Each audience record refers to one HMC group.
- `decided_by_id` identifies the user responsible for the audience decision.
- A complaint can have multiple HMC audience records.

**Purpose:**
- Records the HMC groups associated with a complaint's audience assignment.
- `responsible_group` identifies the HMC group recorded as responsible for the complaint.
- `shared_floor` records an additional HMC group association resulting from a moderator decision.
- These records preserve the source and decision details of audience assignments; they do not grant viewing access through the public feed.
- Current public-feed visibility is determined using the resident's verified hostel location and the complaint's location. The public-feed visibility logic does not read `complaint_hmc_audiences` rows.

---

## 4. HMC Management

This section describes HMC groups, their assigned hostel floors and the staff members authorized to moderate them.

### 4.1 `hmc_groups`

Stores HMC groups responsible for managing hostel floors.

| Column | Data type | Constraints / Description |
|---|---|---|
| id | Integer | Primary key |
| name | VARCHAR(100) | NOT NULL, UNIQUE |
| hostel_id | Integer | NOT NULL, FK → `hostels.id`, ON DELETE RESTRICT, indexed |
| floor_code | VARCHAR(32) | NOT NULL; shared floor-level code |
| is_active | Boolean | NOT NULL, default: `true` |
| created_at | DateTime (timezone-aware) | NOT NULL, default: current timestamp |

**Constraints:**
- `uq_hmc_groups_name`: HMC group name must be unique.
- `ck_hmc_groups_floor_code_canonical`: floor code must be uppercase, trimmed and non-empty.
- `ck_hmc_groups_name_nonempty`: group name must not be empty or whitespace-only.

**Index:**
- `ix_hmc_groups_hostel_id` on `hostel_id`.

**Relationships:**
- Each HMC group belongs to one hostel.
- An HMC group can have multiple floor assignments.
- An HMC group can have multiple moderators.

**Service-level validation:**
- A valid group is associated with one or two active floors.
- When two floors are assigned, they must belong to distinct wings of the group's hostel.
- All assigned floors must share the group's `floor_code`.

### 4.2 `hmc_group_floors`

Maps canonical hostel floors to the HMC groups responsible for them.

| Column | Data type | Constraints / Description |
|---|---|---|
| id | Integer | Primary key |
| hmc_group_id | Integer | NOT NULL, FK → `hmc_groups.id`, ON DELETE CASCADE |
| floor_id | Integer | NOT NULL, UNIQUE, FK → `hostel_floors.id`, ON DELETE RESTRICT |
| created_at | DateTime (timezone-aware) | NOT NULL, default: current timestamp |

**Constraints:**
- `uq_hmc_group_floors_floor_id`: each hostel floor can be assigned to only one HMC group.

**Index:**
- `ix_hmc_group_floors_hmc_group_id` on `hmc_group_id`.

**Relationships:**
- Each floor assignment belongs to one HMC group.
- Each floor assignment references one hostel floor.
- An HMC group can have multiple floor assignments.
- Deleting an HMC group cascades to its floor assignments.
- Deleting a referenced hostel floor is restricted.

### 4.3 `hmc_group_moderators`

Records the users assigned as moderators for an HMC group. This assignment represents an HMC group-level moderator association and does not itself grant permission to review or approve complaint publication.

Publication review authorization is determined by `can_moderate_hostel()`, which allows active administrators and active staff members belonging to the Hostel department.

| Column | Data type | Constraints / Description |
|---|---|---|
| id | Integer | Primary key |
| hmc_group_id | Integer | NOT NULL, FK → `hmc_groups.id`, ON DELETE CASCADE |
| user_id | Integer | NOT NULL, FK → `users.id`, ON DELETE CASCADE |
| assigned_by_user_id | Integer | NOT NULL, FK → `users.id`, ON DELETE RESTRICT |
| created_at | DateTime (timezone-aware) | NOT NULL, default: current timestamp |

**Constraints:**
- `uq_hmc_group_moderators_group_user`: the same user cannot be assigned as moderator to the same HMC group more than once.

**Index:**
- `ix_hmc_group_moderators_user_id` on `user_id`.

**Relationships:**
- Each moderator assignment belongs to one HMC group.
- `user_id` identifies the assigned moderator.
- `assigned_by_user_id` identifies the user who created the assignment.
- An HMC group can have multiple moderators.
- Deleting an HMC group or assigned moderator user cascades to the assignment.
- Deleting the user who created the assignment is restricted.

---
