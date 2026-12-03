# CCMS — Proposed Future Work

**Prepared by:** Krish and Yash  
**Date:** 3 December 2026  
**Purpose:** Record enhancements and Sprint 5 deferred work that are outside the current main-branch release scope.

## 1. Complaint attachments
Allow students to upload photos or documents with complaints. Requires file type and size validation, secure storage, and safe file serving.

## 2. Complaint reassignment
Allow authorised staff or administrators to reassign a complaint to another department, with a reason and an audit trail.

## 3. Automatic, time-based escalation
Add automatic, time-based escalation when an HMC-level complaint remains unresolved past a configurable SLA threshold. (Manual HMC → Hostel staff escalation is already implemented.)

## 4. Status notifications
Provide email or in-app notifications when complaint status changes. Include message templates and appropriate user preferences.

## 5. Confidential complaint categories
Support complaint categories with restricted visibility, subject to institute policy and clearly defined access permissions.

## 6. Admin configuration
Allow authorised administrators to manage departments, complaint categories, and routing rules without relying on code or seed scripts.

## 7. Priority-based complaint handling
Add complaint priority and support staff filtering and search by priority. (Date-range filtering via `date_from` / `date_to` is already implemented.)

## 8. ML category classification
Explore a department/category classifier as a separate future ML feature. The current ML component provides TF-IDF and cosine-similarity duplicate detection; it is not an implemented category classifier.

## 9. Sprint 5 deferred work

### 9.1 HMC comments
Extend the complaint comments feature to support HMC accounts (`role = "hmc"`) with clearly defined permissions and access restrictions.

### 9.2 More granular staff and HMC sign-up controls
Support separate sign-up codes per department or HMC group, or introduce an administrator approval workflow. The current implementation uses one shared code for staff accounts and one shared code for HMC accounts.

### 9.3 Re-rating after complaint reopening
Allow students to update or submit a new feedback rating/comment after a resolved complaint is reopened and re-resolved. Currently, feedback is single-submission per complaint and persists across reopens.

### 9.4 Any unmerged Sprint 5 PRs
Any Sprint 5 feature PRs (`#115`/`#175` comments, `#117` password reset, `#144` rejection, `#163` feedback API) not yet merged into the final release branch remain deferred until merged.
