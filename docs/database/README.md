# CCMS Database Documentation

## 1. Overview

The Campus Complaint Management System (CCMS) uses a relational database to manage users, departments, complaints, hostel structures, student residences, HMC groups, complaint publication, and related activities.

The backend uses SQLAlchemy ORM for database models and Alembic for schema migrations.

This directory contains the documentation and visual representation of the CCMS database schema.

## 2. Database Components

The database is organized into the following logical areas:

### 2.1 Identity and Access Management
- Users
- Departments
- Email verification
- OAuth identities and transactions
- Password reset tokens

### 2.2 Hostel and Residence Management
- Hostels
- Hostel wings
- Hostel floors
- Student residences
- Staff-hostel assignments

### 2.3 Complaint Management
- Complaints
- Complaint status history
- Complaint comments
- Complaint feedback

### 2.4 HMC Management
- HMC groups
- HMC group floor mappings
- HMC group moderators
- Complaint HMC audiences

### 2.5 Publication and Audit
- Complaint publication audit
- Complaint visibility and publication status
- HMC audience decisions

## 3. Database Technology

| Component | Technology |
|---|---|
| Database ORM | SQLAlchemy |
| Migration tool | Alembic |
| Database | PostgreSQL (production/staging); SQLite (local development/testing) |
| Backend | Python |

## 4. Migration History

The database schema is maintained through sequential Alembic migrations.

The current migration head identified during documentation preparation is:

`0017_password_reset_tokens`

The migration history begins with `0001_initial_sprint1_schema` and progresses through the following major changes:

| Migration | Description |
|---|---|
| 0001 | Initial Sprint 1 database schema |
| 0002 | History index and role constraint |
| 0003 | Google OAuth and email verification |
| 0004 | Restrict complaint deletion |
| 0005 | Email verification tokens |
| 0006 | Unique user-provider external identity mapping |
| 0007 | Complaint lifecycle and status history |
| 0008 | Hostel location hierarchy |
| 0009 | Student residences |
| 0010 | Complaint floor location |
| 0011 | Public feed and HMC visibility |
| 0012 | Complaint HMC audiences |
| 0013 | Complaint floor ID backfill |
| 0014 | Staff-hostel assignments |
| 0015 | Complaint comments |
| 0016 | Complaint feedback |
| 0017 | Password reset tokens |

## 5. Documentation Files

| File | Description |
|---|---|
| `schema.md` | Detailed database tables, columns, keys and constraints |
| `relationships-and-lifecycle.md` | Database relationships and complaint lifecycle |
| `CCMS-database-schema.svg` | Editable database ER diagram |
| `CCMS-database-schema.pdf` | PDF version of the ER diagram |

## 6. Schema Maintenance

Whenever database models or Alembic migrations change, this documentation and the ER diagram should be reviewed and updated to reflect the latest schema.

The migration history should be used as the reference for tracking database schema changes.