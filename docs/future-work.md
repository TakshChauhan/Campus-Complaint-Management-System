# CCMS — Proposed Future Work

**Prepared by:** Krish and Yash
**Date:** 2 December 2026  
**Purpose:** Record requirements and improvements that were identified during planning but are not confirmed as part of the delivered Release 1.0 scope.

> This is a candidate backlog, not a claim that every item below has been rechecked against the final code. Confirm implementation and acceptance evidence before treating an item as pending.

## 1. Complaint attachments
Allow students to upload photos or documents with complaints. Requires file type and size validation, secure storage and safe file serving.

## 2. Complaint reassignment
Allow authorised staff or administrators to reassign a complaint to another department, with a reason and an audit trail.

## 3. Complaint escalation
Escalate complaints that remain unresolved beyond defined time limits. Requires configurable thresholds and a scheduled process.

## 4. Status notifications
Provide email or in-app notifications when complaint status changes. Include message templates and appropriate user preferences.

## 5. Confidential complaint categories
Support complaint categories with restricted visibility, subject to institute policy and clearly defined access permissions.

## 6. Admin configuration
Allow authorised administrators to manage departments, complaint categories and routing rules without relying on code or seed scripts.

## 7. Priority-based complaint handling
Add complaint priority and support staff filtering/search by priority and date range.

## 8. ML category classification
Explore a department/category classifier as a separate future ML feature. The current ML component is TF-IDF and cosine-similarity duplicate detection; it should not be described as an implemented category classifier.

## 9. Verification before release submission
For every candidate above:
- Check the latest main branch and merged PRs.
- Check the relevant requirement and acceptance criteria.
- Mark it as implemented, partially implemented, deferred or out of scope.
- Attach PR, test or stakeholder evidence where available.

