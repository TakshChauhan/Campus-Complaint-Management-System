# CCMS — Proposed Future Work

**Prepared by:** Krish and Yash
**Date:** 3 December 2026
**Purpose:** Record enhancements and Sprint 5 work that are not included in the current main-branch release scope.

## 1. Complaint attachments
Allow students to upload photos or documents with complaints. Requires file type and size validation, secure storage, and safe file serving.

## 2. Complaint reassignment
Allow authorised staff or administrators to reassign a complaint to another department, with a reason and an audit trail.

## 3. Status notifications
Provide email or in-app notifications when complaint status changes. Include message templates and appropriate user preferences.

## 4. Confidential complaint categories
Support complaint categories with restricted visibility, subject to institute policy and clearly defined access permissions.

## 5. Admin configuration
Allow authorised administrators to manage departments, complaint categories, and routing rules without relying on code or seed scripts.

## 6. Priority-based complaint handling
Add complaint priority and support staff filtering and search by priority. Date-range filtering is excluded because it has already been implemented.

## 7. ML category classification
Explore a department/category classifier as a separate future ML feature. The current ML component provides TF-IDF and cosine-similarity duplicate detection; it is not an implemented category classifier.

## 8. Sprint 5 deferred and release-excluded work

### 8.1 HMC comments
Extend the complaint comments feature to support HMC accounts with clearly defined permissions and access restrictions. The currently inspected comments implementation supports complaint owners and handling-department staff, but not HMC accounts.

### 8.2 More granular staff and HMC sign-up controls
Support separate sign-up codes for individual departments or HMC groups, or introduce an administrator approval workflow. The current implementation uses one shared code for staff accounts and one shared code for HMC accounts.

### 8.3 Password management
The password reset, forgot-password, and change-password implementation associated with PR #117 is not present in the inspected main-branch release.

### 8.4 Complaint comments
The owner and staff complaint-comments implementation associated with PR #115 is not present in the inspected main-branch release.

### 8.5 Dedicated complaint feedback API
The dedicated owner-only feedback GET/POST endpoints, service layer, schemas, and tests associated with PR #163 are not present in the inspected main-branch release. The complaint feedback data model is already present. The feedback UI delivered by PR #119 is already merged; this item refers only to the dedicated backend API.

## 9. Implemented items excluded from this backlog

- **Automatic complaint escalation:** Time-based HMC escalation has been implemented; it is not pending manual escalation work.
- **Date-range filtering:** Already implemented; it is not a pending priority-handling requirement.
- **Feedback after reopening:** Existing feedback persists across complaint reopening and re-resolution. A second rating is not allowed, so re-rating is not listed as deferred work.
- **Complaint rejection backend:** PR #144 has been merged and is not listed as pending work.
