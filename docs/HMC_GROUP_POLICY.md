# HMC groups — visibility and complaint handling (final, November 2026)

This document records the final hostel visibility rule for CCMS, why it changed from Sprint 4, and how to set it up on a database. The API details are in [`API_CONTRACT.md`](API_CONTRACT.md) sections 7.8, 7.8.1, 7.10, 7.11 and 8.

## 1. What changed

| | Sprint 4 "Model 2" (S4-09) | Final release |
| --- | --- | --- |
| What a verified student sees in the hostel feed | Every published complaint in **their whole hostel**, optionally narrowed with `scope=wing` or `scope=floor` | Only complaints on the floors of **their own HMC group**: their wing pair on their floor |
| `scope` query parameter | `hostel`, `wing`, `floor` | Removed (ignored if sent) |
| Auto-publish | Report anywhere in the reporter's own hostel | Report about the reporter's **own group** only |
| Report about another wing pair or floor in the same hostel | Auto-published | Goes to review; once approved it is shown to the **affected group** |
| HMC group tables | Kept but not read | Read for visibility and auto-publish |
| Reviewers | Admins and Hostel-department staff | Unchanged |
| Staff/admin feed | Every hostel, `hostel_id` filter | Unchanged |

The change was asked for because a hostel-wide feed shows a student complaints from wings and floors they never use, while an HMC group is the unit that actually handles those issues.

## 2. The groups

The pairs are fixed and come from the DAU hostel structure in `backend/app/scripts/data/dau_hostels.csv`. They are defined once in `backend/app/services/hmc_pairs.py`.

| Hostel | Wing pairs | Floors | Groups | Mappings |
| --- | --- | --- | --- | --- |
| OHM — Old Hostel for Men | A–B, C–D, E–F, G–H | Ground, Floor 1, Floor 2 | 12 | 24 |
| NHM — New Hostel for Men | L–R, M–P | Ground, Floor 1, Floor 2, Floor 3 | 8 | 16 |
| HFW — Hostel for Women | J–K | Ground, Floor 1, Floor 2 | 3 | 6 |
| **Total** | | | **23** | **46** |

Group names look like `Old Hostel for Men Floor 2 HMC Wings A-B`. The Campus Feed shows the short label `My Hostel Feed — Wings A–B · Floor 2`.

## 3. The rules

1. **Membership comes from the verified residence.** A student's group is the group mapped to their verified residence floor. The client never sends a group id; `hmc_group_id`, `group_id`, `floor_id` or `scope` in the query change nothing.
2. **Fail closed.** No residence, a `pending` or `rejected` residence, an inactive verifier, an inactive floor/wing/hostel, a floor with no mapping, an inactive group, or an invalid group (more than two floors, mixed floor levels, floors from another hostel, or not one of the DAU pairs) all give **no** hostel complaints. The feed returns `403 residence_not_verified` or `403 hmc_group_unavailable`, and item details return `404`.
3. **Residence change.** Changing the residence sets it back to `pending`, so access stops until Hostel staff verify the new floor. Then the student sees the new group only.
4. **Publication.**
   - Private complaints never appear in any feed.
   - A public complaint with no hostel location and a non-Hostel department goes to its campus-wide department feed.
   - A public complaint with a hostel location is HMC-scoped **whatever its department** (an IT complaint about a hostel floor is still HMC-scoped). It never enters a department feed.
   - It auto-publishes only when the reporter's own valid group is the group of the complaint's floor.
   - Otherwise (another group, another hostel, a floor with no group, no verified residence) it waits in the review queue. An admin or Hostel-department staff member approves or rejects it. Once approved, it is visible to the group of the complaint's floor.
   - Unpublish and the publication audit rows are unchanged.
5. **My Complaints** always shows the student's own complaints, whatever their publication state.
6. **Duplicate suggestions** follow the same rule: own complaints, campus-wide department complaints, and published complaints on the floors of the student's own group.

## 4. Setting it up on a database

No Alembic migration is needed. The Sprint 3 tables `hmc_groups` and `hmc_group_floors` are reused, and the head stays `0017_password_reset_tokens`.

Run these from `backend/` with `DATABASE_URL` pointing at the target database. On a shared or production database, take a backup first and run the dry runs before anything else.

```bash
# 1. Hostel structure (skip if hostels, wings and floors are already loaded).
python scripts/import_hostel_structure.py app/scripts/data/dau_hostels.csv            # dry run
python scripts/import_hostel_structure.py app/scripts/data/dau_hostels.csv --apply    # asks you to type APPLY

# 2. HMC groups and wing-floor mappings.
python scripts/init_hmc_groups.py            # dry run: prints the plan and every conflict, changes nothing
python scripts/init_hmc_groups.py --apply    # creates only what is missing
python scripts/init_hmc_groups.py            # run again: should say 0 to create, 23 groups and 46 mappings already correct
```

What `init_hmc_groups.py` guarantees:

- It never creates, renames or deactivates hostels, wings or floors.
- It never overwrites or deletes an existing group or mapping. If a floor is already mapped to a different group, a group name is used for another floor, or an existing group is inactive or has extra floors, it lists the conflict and exits with code 2 without changing anything. Fix those rows by hand, then run the dry run again.
- It never creates, changes or verifies a student residence. Students still declare their residence and Hostel staff verify it.
- Running it again changes nothing.

## 5. Existing data (no backfill)

Visibility is computed when a feed is read, so no complaint rows are rewritten.

- Complaints already published under Model 2 stay published. From now on, students see them only if they are on a floor of their own group.
- A published complaint on a floor without a valid group is visible only to admins and Hostel staff until the floor is mapped.
- Legacy complaints with only text locations stay `pending_mapping` and are never shown to students.
- Old `complaint_hmc_audiences` rows are not read.

If an old cross-wing complaint was auto-published under Model 2 and should not be visible to its floor's group, a moderator can unpublish it (7.11.3).

## 7. Complaint handling: HMC first, then Hostel staff

This was agreed with the team lead on 30 November 2026. It matches how DAU hostels work: each wing pair on each floor has a Hostel Management Committee (HMC) member, who is a student using an official committee email. Each hostel has Hostel staff (the supervisor) above them.

| Who | What they do |
| --- | --- |
| HMC account (role `hmc`, the committee email) | Sees only Hostel complaints of the wing pair(s) it is linked to, **including private ones**. Updates the status, or **escalates to Hostel staff with a reason**. After escalating, it can still read the complaint but cannot change it |
| Hostel staff | See a Hostel complaint only after it is escalated, or straight away when its wing pair has no active HMC account. They link and unlink HMC accounts on the **HMC Members** page, for their own hostels only. They also keep residence verification and publication moderation |
| Admin | Sees everything. Creates HMC accounts and can manage links for every hostel |
| Student | Raises complaints as before. The complaint page shows "Handled by: HMC — Wings A–B · Floor 2", "Escalated to hostel staff" or "Hostel staff" |

Rules:

- There is **no automatic escalation.**
- Complaints of other departments, for example IT about a hostel room, never go to HMC.
- A reopened complaint stays at the level it was resolved at.
- An HMC account has no access to staff, student or admin routes; it is refused there by default because its role is new.
- If an HMC account is deactivated or unlinked and no active member is left, that wing pair's open HMC complaints appear for Hostel staff immediately.
- The Campus Feed visibility rules (sections 1–5) are unchanged. They decide who can **see** a published complaint; this section decides who **handles** it.

### Setting it up (sign-up with a code, agreed 2 December 2026)

1. Run migrations `0018` and `0019` (`alembic upgrade head`).
2. The admin opens **Staff & Hostel Management → Staff sign-up codes** and generates the **HMC members** code. The code is shown once.
3. Each HMC member opens the sign-up page, chooses **Staff**, then **HMC member**, fills in their own DAU email and password, picks **hostel, wing pair and floor**, and enters the code. They can sign in right away and are linked to that wing pair.
4. Hostel staff can check or remove links on the **HMC Members** page. The admin generates a new code (the old one stops working) or turns HMC sign-up off when the committee is complete.

An HMC member's DAU email becomes an HMC account. One email is one account, so they cannot raise complaints as a student with that same email.

The older way, an admin creating committee accounts from the command line, still works:

```bash
# 1. Migration 0018 (adds role 'hmc' and the complaint handling columns; existing complaints stay with staff)
alembic upgrade head

# 2. One account per committee email (an admin runs this; the password is read from CCMS_NEW_USER_PASSWORD or a prompt)
python -m app.scripts.create_staff_user --role hmc --email hmc.ohm.ab2@dau.ac.in --name "HMC OHM A-B Floor 2"

# 3. Hostel staff (or an admin) link each account to its wing pair on the "HMC Members" page.
```

Each committee email is one shared login for the position. When the committee changes, change the password. Actions are recorded against the committee account, not the person.

## 6. Tests

- `backend/tests/test_hmc_final_policy.py` — the real DAU CSV: 23 groups / 46 mappings, idempotency, dry run, conflicts never overwritten, residences untouched, every pair (including NHM L–R and M–P and HFW J–K), same/paired/different floor, different pair, different hostel, pending/rejected/missing residence, residence change and re-verification, missing or inactive mapping, a hostel-located IT complaint, private complaints, client-chosen group ids, and the group endpoint.
- `backend/tests/test_sprint3_visibility_matrix.py`, `test_sprint3_public_feeds.py`, `test_sprint3_privacy.py`, `test_sprint3_acceptance.py` — updated from the Sprint 4 hostel-wide expectations to the group rule. Their privacy and identity assertions are unchanged.
- `frontend/src/test/campusFeed.test.tsx` — the scope toggle tests were replaced by group label and notice tests.
- `backend/tests/test_hmc_escalation.py` — routing (HMC, no member, other departments, inactive account), private complaints, HMC scope and `404`, HMC refused on staff, student and admin routes, status update, escalation, read-only after escalation, reopen, member link and unlink, Hostel staff not seeing HMC-level complaints.
- `frontend/src/test/hmcEscalation.test.tsx` and `e2e/session/tests/hmc-escalation.spec.ts` — the same flow in the UI and in a real browser.
