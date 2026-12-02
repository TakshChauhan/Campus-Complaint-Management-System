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
