# CCMS Database Relationships and Complaint Lifecycle

## 1. Overview

The Campus Complaint Management System (CCMS) uses a relational database to manage user accounts, departments, hostel locations, complaints, complaint history and Hostel Management Committee (HMC) responsibilities.

The database uses primary keys to identify records and foreign keys to connect related tables. Foreign key constraints help maintain data consistency and protect important records from accidental deletion.

This document explains the major table relationships, foreign key deletion rules and complaint lifecycle.

## 2. Major Database Relationships

### 2.1 Identity and Department Relationships

- A department can be associated with multiple users.
- A user may belong to one department. The `department_id` in `users` references `departments.id`.
- If a department is deleted, the user's `department_id` is set to NULL.
- A user can create multiple complaints through `complaints.created_by_id`.
- A user can have multiple external login identities through `user_external_identities`.
- A user can have multiple OAuth handoff tickets.
- A user can have multiple email verification tokens and password reset tokens.
- A user can write multiple complaint comments and submit multiple complaint feedback records.

### 2.2 Hostel and Residence Relationships

The hostel location structure follows this hierarchy:

**Hostel → Hostel Wing → Hostel Floor**

- One hostel can contain multiple wings.
- One wing belongs to one hostel and can contain multiple floors.
- One floor belongs to one wing.
- A student can have at most one residence record in `student_residences`.
- Each residence record refers to one hostel floor.
- A residence record can identify the user who verified it through `verified_by_id`.
- Staff members can be assigned to multiple hostels through `staff_hostel_assignments`.

The foreign keys connecting hostels, wings and floors use `ON DELETE RESTRICT` to protect referenced location records.

### 2.3 Complaint Relationships

The `complaints` table is the central table for complaint management.

- Each complaint belongs to one department.
- Each complaint is created by one user.
- Each complaint may refer to one hostel floor.
- One complaint can have multiple status history records.
- One complaint can have multiple comments.
- One complaint can have at most one feedback record.
- One complaint can have multiple publication audit records.
- One complaint can have multiple HMC audience records.
- Each status history record identifies the user who changed the status.
- Each comment identifies its author.
- Each feedback record identifies the student who submitted it.
- Each publication audit record identifies the user who performed the action.

The related tables preserve the complaint's activity and accountability information.

### 2.4 HMC Relationships

- Each HMC group belongs to one hostel.
- An HMC group can have multiple floor assignments through `hmc_group_floors`.
- Each hostel floor can be assigned to only one HMC group.
- An HMC group can have multiple moderators through `hmc_group_moderators`.
- A moderator assignment identifies the assigned user and the user who created the assignment.
- Complaint HMC audience records associate complaints with HMC groups and preserve the source and decision details of those assignments. They do not determine public-feed visibility.

A valid HMC group is associated with one or two active floors. If two floors are assigned, they must belong to distinct wings of the same hostel and share the group's floor code. These are service-level validation rules.

## 3. Entity Relationship Overview

The following diagram shows the major relationships between the database entities.

```mermaid
flowchart TD
    DEPT[departments]
    USER[users]

    HOSTEL[hostels]
    WING[hostel_wings]
    FLOOR[hostel_floors]
    RES[student_residences]
    STAFF[staff_hostel_assignments]

    COMPLAINT[complaints]
    HISTORY[complaint_status_history]
    COMMENT[complaint_comments]
    FEEDBACK[complaint_feedback]
    AUDIT[complaint_publication_audit]
    AUDIENCE[complaint_hmc_audiences]

    HMC[hmc_groups]
    HMCFLOOR[hmc_group_floors]
    MOD[hmc_group_moderators]

    DEPT --> USER
    DEPT --> COMPLAINT
    USER --> COMPLAINT
    USER --> RES
    USER --> STAFF
    USER --> HISTORY
    USER --> COMMENT
    USER --> FEEDBACK
    USER --> AUDIT
    USER -->|assigned moderator| MOD
    USER -->|assigned by| MOD

    HOSTEL --> WING
    HOSTEL --> STAFF
    HOSTEL --> HMC
    WING --> FLOOR
    FLOOR --> RES
    FLOOR --> COMPLAINT
    FLOOR --> HMCFLOOR

    COMPLAINT --> HISTORY
    COMPLAINT --> COMMENT
    COMPLAINT --> FEEDBACK
    COMPLAINT --> AUDIT
    COMPLAINT --> AUDIENCE

    HMC --> HMCFLOOR
    HMC --> MOD
    HMC --> AUDIENCE
```

*Note: The arrows represent major relationships. The actual foreign key constraints and deletion rules are documented in `schema.md`.*

## 4. Foreign Key Deletion Rules

The database uses different deletion rules depending on the relationship.

| Deletion rule | Meaning | Examples |
|---|---|---|
| CASCADE | Deleting the parent also deletes dependent records. | User external identities, OAuth handoff tickets, HMC group floor assignments |
| RESTRICT | Prevents deletion of a record while dependent records reference it. | Complaints, hostel locations, complaint history and comments |
| SET NULL | Keeps the dependent record but clears its foreign key. | User's department when a department is deleted |

### 4.1 Data Retention

- Complaint records are protected from deletion when dependent records reference them.
- Complaint history and related records are retained for accountability.
- User accounts have an `is_active` field that supports deactivation without deleting the account.
- Important hostel and floor records are protected when referenced by other records.

## 5. Complaint Lifecycle

The complaint lifecycle is managed through the `complaints` and `complaint_status_history` tables.

### 5.1 Complaint Submission

1. A student submits a complaint.
2. A new record is stored in the `complaints` table.
3. The complaint is associated with its creator through `created_by_id`.
4. The complaint is associated with a department through `department_id`.
5. The initial `status` value defaults to `submitted`.

### 5.2 Status Tracking

Whenever a complaint status changes, the system can record the change in `complaint_status_history`.

Each history record contains:

- `complaint_id`: complaint being updated.
- `from_status`: previous status, which may be NULL.
- `to_status`: new status.
- `actor_id`: user who performed the change.
- `remark`: optional explanation.
- `created_at`: date and time of the change.

The complaint's current status is stored in `complaints.status`, while the history table maintains the record of status changes.

**Database constraint note:** The inspected Alembic migrations do not define a database CHECK constraint restricting the allowed values of `complaints.status`. The column has a default value of `submitted` and is indexed.

### 5.3 Resolution and Reopening Information

The `complaints` table includes:

- `resolved_at`: records the resolution timestamp.
- `reopen_count`: records the number of times a complaint has been reopened.

These fields support tracking resolution and reopening information.

## 6. Public Complaint Publication Lifecycle

Complaint lifecycle status and public-feed publication status are separate concepts.

### 6.1 Publication-Related Fields

| Field | Purpose |
|---|---|
| `is_public` | Indicates whether the complaint is marked for public visibility. |
| `visibility_scope` | Defines the intended visibility scope. |
| `feed_review_status` | Tracks the public-feed review state. |
| `publication_status` | Tracks the publication state. |
| `feed_reviewed_by_id` | Identifies the user who reviewed the complaint. |
| `feed_reviewed_at` | Records when the review took place. |
| `feed_review_note` | Stores an optional review note. |

### 6.2 Visibility Scopes

The database supports three visibility scopes:

- `private`: complaint remains private.
- `department_public`: complaint is intended for department-level public visibility.
- `hmc_group_public`: complaint is intended for HMC-group-level visibility.

The database enforces consistency between `visibility_scope` and `is_public`.

### 6.3 Feed Review Status

The supported feed review values are:

- `not_required`
- `pending`
- `approved`
- `auto_approved`
- `rejected`

### 6.4 Publication Status

The supported publication values are:

- `private`
- `pending_review`
- `pending_mapping`
- `published`
- `rejected`

The publication status is stored separately from the complaint's operational lifecycle status.

### 6.5 HMC Audience Management

The `complaint_hmc_audiences` table records HMC group audience assignments associated with complaints.

It supports two audience sources:

- `responsible_group`: identifies the HMC group recorded as responsible for the complaint.

- `shared_floor`: records an additional HMC group association resulting from a moderator decision.

The table records the complaint, HMC group, source of the audience assignment, deciding user, optional note and creation timestamp.

These records preserve audience assignment and decision information. They do not determine whether a resident can view a complaint in the public feed.

Current public-feed visibility is based on the resident's verified hostel location and the complaint's location. The public-feed visibility logic does not read `complaint_hmc_audiences` rows.

### 6.6 Publication Audit

The `complaint_publication_audit` table maintains an audit trail of public-feed actions.

It records:

- Complaint involved.
- User who performed the action.
- Action performed.
- Previous publication status.
- New publication status.
- Optional note.
- Timestamp.

This supports accountability for publication review, unpublishing and audience-related actions.

## 7. Supporting Complaint Tables

The complaint management system also uses the following supporting tables:

| Table | Purpose |
|---|---|
| `complaint_status_history` | Stores complaint status changes. |
| `complaint_comments` | Stores user comments on complaints. |
| `complaint_feedback` | Stores complaint ratings and optional feedback. |
| `complaint_publication_audit` | Stores public-feed action history. |
| `complaint_hmc_audiences` | Records HMC group audience assignments and their associated decision details; it does not determine public-feed visibility. |

## 8. Summary

The CCMS database is organized around connected relational entities.

- User and department tables manage accounts and complaint ownership.
- Hostel, wing and floor tables maintain the campus location hierarchy.
- Student residence and staff assignment tables manage hostel-related responsibilities.
- Complaint tables store submissions, status history, comments and feedback.
- HMC tables manage hostel-floor responsibilities, moderator assignments and complaint audience records.
- Publication audit records maintain accountability for public-feed actions.
- Public-feed visibility is determined by the resident's verified hostel location and the complaint's location, rather than by `complaint_hmc_audiences` records.

Primary keys, foreign keys, unique constraints and deletion rules help maintain consistency and protect important complaint and location records.