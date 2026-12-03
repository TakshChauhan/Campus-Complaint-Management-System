# Integrating the pending Sprint 5 team PRs

This tree is GitHub `main` plus our own changes (patches 01–06 and the HMC complaint handling patches 08–10; see `patches/README.md` in the release ZIP). Update of 30 November 2026, evening: patches 01 and 02 are now on `main` as #138 and #139 (`main` = `d7e3f47`, which also has Dhaval's search fix `d5ac28d`), and patch 03 is open as #140. These open team PRs are **not** in this tree:

#109, #115, #116, #117, #118, #119, #121, #122, #123, #124, #125.

They were checked on GitHub on 30 November 2026; none had been merged.

Each PR should be reviewed and merged on its own. This page says what happens when each one is merged **after** our PRs. It also says exactly what to do where git reports a conflict or where a test needs a small change.

## Rehearsal

All of this was rehearsed locally and nothing was pushed. Starting from `main` plus patches 01–07, every team PR was merged at its GitHub head (as of 30 Nov 2026), in the order below. These results were checked on the result of that rehearsal:

- Backend tests: 1070 passed, 8 skipped (PostgreSQL-only).
- Frontend tests: 279 passed, with TypeScript and the production build clean.
- PR #121's browser GUI suite: 18/18.

The evidence is in `verification/test-results/rehearsal/` of the release ZIP.

### After patches 08–10 (HMC complaint handling)

The HMC patches were added after the rehearsal above. Several team PRs were also updated on GitHub on 30 November (new head commits). Each team PR, at its new head, was checked again with `git merge-tree` against `main` (`d7e3f47`) + 03–06 + 08–10:

- No team PR adds an Alembic migration, so `0018_hmc_complaint_handling` stays the only head.
- #109, #116, #117, #118, #119, #121, #122, #123, #124 and #125 conflict in exactly the same files as before, and the same rule applies: keep both sides. The HMC lines only show up inside those blocks in `admin.ts` (#116: keep our optional `handling_level`/`escalated_at`/`hmc_group_label`/`escalation_reason` fields), `API_CONTRACT.md` (#117: keep our `/hmc-member` and `/hmc-groups` index rows) and `pages.css` (#123).
- **#115 has one new conflict, in `backend/app/services/staff_service.py`.** Take #115's version (`load_department_complaint` and the `_get_department_complaint` alias), but keep our `db` argument: `return _detail(complaint, db)`. Without `db`, the staff detail loses the "Escalated by HMC" fields. This merge was rehearsed with #115's new head `7b2b309`: the backend suite passed (1063 passed, 8 skipped). The resolution is `patches/after-team-prs/conflict-resolutions/pr115-after-hmc-resolution.diff`.
- If patch 07 is approved after 08–10, use `patches/07-proposed-feedback-backend.after-08-10.diff`. The original 07 conflicts with 08 only in `router.py` and `API_CONTRACT.md` (keep both).
- #115's comment routes refuse HMC accounts (students and department staff only). HMC members therefore cannot read or write comments. This is safe, but it may be worth adding later.

## Recommended order

1. Our PRs: patches 01 → 06 (07 is a proposal; see below), then 08 → 09 → 10 (HMC complaint handling; migration 0018 needs Rushil's review first).
2. #115, then #123 (comments: backend before UI).
3. Patch 07 (feedback API), only if Yash and Rushil approve it. Then #119 and #116, which need that API.
4. #121, then #124 (GUI tests).
5. #109, #118 → #125, #122 (docs and tests, any order).
6. #117 when it is approved.

Run CI after every merge.

## Per PR

| PR | Merges cleanly onto our changes? | What to do |
| --- | --- | --- |
| #109 design diagrams | yes | nothing |
| #115 comments backend | conflicts in `backend/app/api/v1/router.py` and `docs/API_CONTRACT.md` (and `staff_service.py` once 08 is in; see above) | **router.py:** keep both sets of lines (our `admin_complaints` router, and the feedback router if patch 07 is in, **and** #115's two comments routers). **API_CONTRACT.md:** keep #115's section 7.16 and place it before our "7.16–7.18 Reserved" list; delete the "7.16 … added by PR #115" bullet from that list. |
| #123 comments UI | conflicts in `frontend/src/pages/StaffDashboard.tsx` and `frontend/src/pages/pages.css` | **StaffDashboard.tsx:** keep our redesigned file. Add `import { ComplaintComments } from '../components/ComplaintComments';`. Replace the line `{/* Comments (PR #123) mount here … */}` with `<section className="ws-detail__section"><ComplaintComments key={complaintDetail.id} complaintId={complaintDetail.id} audience="staff" headingLevel={3} /></section>`. Do **not** keep #123's old `firstName` import or its old queue markup; the redesign replaced them. **pages.css:** keep our file and append #123's "Complaint comments (S5-06)" CSS block at the end. #123's student `ComplaintDetailPage.tsx` change merges cleanly. |
| Patch 07 feedback API | applies cleanly after 01–06 | Proposal for Yash and Rushil. After #115 is merged, its local `load_owned_complaint` helper can be replaced by the one #115 adds to `complaint_service.py`. |
| #119 feedback form | yes | It needs the feedback API (patch 07, or an approved equivalent). Without it, the form gets 404. |
| #116 admin rating summary | conflicts in `frontend/src/api/admin.ts`, `frontend/src/pages/AdminDashboard.tsx` and `frontend/src/types.ts` | **types.ts:** keep both type blocks (#119's and #116's). **admin.ts:** keep our admin-search functions **and** #116's `getFeedbackMetricsApi`; make sure `getAdminComplaintApi` still ends with `}`. **AdminDashboard.tsx:** keep our redesigned file. Add #116's `feedback` state, its `getFeedbackMetricsApi` call, and the "Student ratings" panel in place of the `{/* Student ratings (PR #116) … */}` line. The exact panel and the `.rating-bars` CSS for `pages.css` are in `patches/after-team-prs/conflict-resolutions/pr116-resolution.diff`. **Also:** #116's copy of `frontend/src/test/adminMetrics.test.tsx` brings back broken characters (`â€”`, `âˆ’`), and 2 tests fail. Apply `patches/after-team-prs/after-116-restore-real-characters-in-test.diff`. |
| #121 GUI tests | yes, but 4 tests need updating for the redesign | Apply `patches/after-team-prs/after-121-adapt-gui-tests.diff`. It updates the admin assignments URL (`/admin/staff`), the residence queue URL (`/staff/residences`) and the staff page heading. It also makes `auth.setup.ts` wait for the stored token: since the session fix, the token is written inside a cross-tab lock a moment after navigation. Without that wait, about one run in four starts signed out. |
| #124 comments GUI test | yes | It is stacked on an older #121; rebase it on #121 first. It passed in the rehearsal. |
| #118, #125 user manual | yes | Our patch 06 changes only two paragraphs of `docs/user-manual.md` (menu names and the HMC feed rule). They merged cleanly. |
| #122 load tests | yes | Never point it at Render, Vercel or Supabase. |
| #117 password recovery | conflicts in `backend/app/api/v1/endpoints/users.py`, `backend/app/schemas/user.py`, `docs/API_CONTRACT.md` and `frontend/src/pages/ProfilePage.tsx` | **users.py:** one import line with `ChangePasswordRequest, ChangePasswordResponse, UserProfileUpdate, UserSafeResponse`, plus #117's `change_current_user_password` import. **schemas/user.py:** keep our `UserProfileUpdate` **and** #117's two password classes. **API_CONTRACT.md:** replace our "7.19 Reserved — password recovery" section with #117's section 7.19; keep 7.20 and 7.21. **ProfilePage.tsx:** imports are the union (`PasswordField` and `TextField`, plus our `getMyHostelScopeApi`). Close our "Sign-in & connected accounts" panel with `</Panel>`, then add #117's "Change Password" panel after it. See `conflict-resolutions/pr117-resolution.diff`. |

## Still missing after all PRs

- **Reject (S5-03/S5-04):** no PR exists yet (Dhaval and Nishtha).
- **Student feedback API:** exists only as our proposed patch 07 until it is approved.
