# CCMS User Manual

Campus Complaint Management System (CCMS) for Dhirubhai Ambani University. This manual explains how students, staff and administrators use the web app.

> **About the screenshots.** They were taken from a local run of the app with the Sprint 3 demo seed and a few extra demo staff accounts, at a 1280 × 800 window. Staging (S4-10) was not ready when this was written. Names, emails and complaints in them are demo data. The staff screens show the hostel-scoped dashboard from S4-14.

## Contents

1. [Roles at a glance](#1-roles-at-a-glance)
2. [Getting started](#2-getting-started)
3. [Students](#3-students)
4. [Staff](#4-staff)
5. [Administrators](#5-administrators)
6. [Complaint statuses](#6-complaint-statuses)
7. [Privacy](#7-privacy)
8. [Troubleshooting](#8-troubleshooting)

## 1. Roles at a glance

| Role | Who | What they can do |
| --- | --- | --- |
| **Student** | Anyone who registers with a university email | Raise complaints, track and reopen their own complaints, comment on them, declare their hostel residence, read the campus feed |
| **Staff** | Department staff, created by the CCMS team | Work on complaints in their own department and answer students' comments; Hostel staff also verify residence declarations for their assigned hostels |
| **Admin** | Campus administrators | View campus-wide metrics and service status, search every complaint, manage Hostel staff assignments, and spot uncovered hostels |

The left-hand menu changes with your role:

- **Student:** **Dashboard** (`/dashboard`), **Campus Feed** (`/feed`), **Raise Complaint** (`/complaints/new`), **My Complaints** (`/complaints`).
- **Staff:** **Complaint Management** (`/staff`), **Campus Feed** (`/feed`); Hostel-department staff also see **Residence Verification** (`/staff/residences`).
- **Admin:** **Dashboard** (`/admin`), **Complaint Management** (`/admin/complaints`), **Staff & Hostel Management** (`/admin/staff`), **Campus Feed** (`/feed`).

Your name, initials, and role sit in the account block at the bottom of the left-hand menu; select it to open **Profile** (`/profile`). **Sign out** is directly below. *(Existing screenshots below reflect the earlier menu layout before the navigation redesign.)*

## 2. Getting started

### 2.1 Create a student account

1. Open the app and choose **Create a student account** on the sign-in page.
2. Enter your name, your university email (it must end in `@dau.ac.in`) and a password.
3. Open the verification link sent to your email, enter the password you chose when registering, and submit the form. Opening the link alone does not activate the account.
4. If the email did not arrive or the link expired, use **Resend verification email** on the sign-in page. If you did not register the account or do not know the registration password, use **Forgot password? / Reset password** on the sign-in page. Only follow a reset link sent to your own inbox.

Staff and administrator accounts are not self-registered. The CCMS team creates them.

### 2.2 Sign in

![Sign-in page](user-manual/images/01-sign-in.jpg)

Enter your university email and password and choose **Sign in**. When Google sign-in is enabled on your deployment, a **Sign in with Google** button also appears. You land on your role's home page. If you opened a link to a page before signing in, CCMS takes you back there afterwards, provided your role may open it.

To sign out, use **Sign out** at the bottom of the left-hand menu.

## 3. Students

### 3.1 Dashboard

![Student dashboard](user-manual/images/02-student-dashboard.jpg)

The dashboard shows how many complaints you have submitted and your most recent ones. Use **Raise new complaint** to report an issue, or **View my complaints** for your full history.

### 3.2 Raise a complaint

![Raise a complaint with a hostel location](user-manual/images/03-raise-complaint.jpg)

1. Write a **title** (3–120 characters) and a **description** (10–2000 characters). Say what is wrong, exactly where, and since when.
2. Choose the **department**. If you are unsure, **Suggest a department** proposes one from keywords in your text. The suggestion is advice only; you make the final choice.
3. For **Hostel** complaints, pick the **hostel building**, **wing / block** and **floor**. All three are required, and the wing and floor lists only show options for the hostel you picked.
4. Choose the **visibility**:
   - **Private**: only you and the staff handling it can see it.
   - **Public**: shared on the campus feed. Your name, email and roll number are never shown.
5. While you type, CCMS may warn that **similar complaints** already exist. Under the HMC policy, suggestions for hostel complaints come only from your own complaints, campus-wide department complaints, and published complaints on your verified floor's HMC group. Read them first: if one describes your issue, you may not need a new complaint.
6. Choose **Submit complaint**.

![Complaint submitted](user-manual/images/04-complaint-submitted.jpg)

You get a **complaint reference** (for example `CMP-8`). Keep it: staff use it to find your complaint. **Copy reference** copies it to the clipboard.

### 3.3 My Complaints

![My complaints](user-manual/images/05-my-complaints.jpg)

Lists every complaint you have submitted, newest first. You can:

- **Search** by reference, title or description.
- Filter by **department**.
- **Sort** newest or oldest first.

Select a complaint to open it.

### 3.4 Complaint details and reopening

![Complaint details](user-manual/images/06-complaint-detail.jpg)

The detail page shows the description, department, visibility, hostel location, current status and the full **status history**, including the remarks staff added at each step.

If a complaint was **resolved** but the problem came back, you can **reopen** it from this page:

- within **7 days** of it being resolved, and
- at most **twice** per complaint.

Add a short remark explaining what is still wrong. The complaint returns to the department as **Reopened**.

### 3.5 Campus feed

![Campus feed](user-manual/images/07-campus-feed.jpg)

The campus feed lists **published public complaints** across campus departments and hostels. Student identities (names, emails, and roll numbers) are strictly protected and never displayed on public feeds.

**Filtering complaints:**
- **Department filter:** Browse complaints for **All Departments** or filter by a specific department (e.g. IT Services, Library, Maintenance, or Hostel).
- **Status filter:** Filter complaints by status (**Submitted**, **In Progress**, **Resolved**, **Reopened**) or view all statuses together.
- **My Hostel Feed (students, HMC group policy):** Hostel-located complaints visible to a verified student come **only from their own HMC group** — their canonical wing pair on their floor (for example, *My Hostel Feed — Wings A–B · Floor 2*), derived from their verified residence. The Sprint 4 hostel/wing/floor selector was removed (`scope`, `hmc_group_id`, `group_id`, and `floor_id` query overrides are ignored). If your residence is undeclared, **Pending**, or **Rejected**, Campus Feed fails closed and displays a notice linking to **Profile**; if your floor has no mapped HMC group yet, hostel complaints remain unavailable. Campus-wide non-hostel department complaints remain visible.
- **Staff and Admin hostel selector:** For staff and administrators, selecting the **Hostel** department reveals a **Hostel dropdown** to filter complaints by a specific hostel building. When viewing **All Departments** or any other department, this selector is hidden.
- **Clear all filters:** Quickly reset all active filters and return to the default page 1 feed view.

**Pagination and 100-item limit:**
- Navigate between pages using **Previous** and **Next** buttons, with the current position displayed as **Page X of Y** (10 complaints per page). Changing any filter resets navigation to page 1.
- In the **All Departments** view, the feed displays up to the **100 most recent complaints** across all departments combined. When more than 100 complaints exist, a notice informs you: *"Showing the 100 most recent complaints. Use filters to narrow the list."* Next is disabled on page 10.

**Publication rules (HMC policy):**
A public complaint about a hostel location (regardless of department, including an IT complaint on a hostel floor) is HMC-scoped and publishes automatically only when submitted by a verified resident for their own HMC group. A public hostel-located complaint about another group, another hostel, or a floor with no HMC group waits for Hostel staff or an administrator to approve or reject it; once approved, it is visible only to that affected floor's HMC group. Public complaints for non-hostel departments with no hostel location publish directly to the campus-wide feed, and private complaints never appear in any feed.

### 3.6 Profile and hostel residence

![Profile with a verified residence](user-manual/images/08-profile-residence.jpg)

Open **Profile** (`/profile`) from your account block at the bottom of the left-hand menu:

- **Personal information (all roles):** View your full name, university email, role, and department (plus **Assigned hostels** for Hostel staff). Choose **Edit profile** to update your **Full name** (2–100 characters) and **Save changes**; email, role, and department remain read-only.
- **Hostel residence (students):** Declare and track your verified room so hostel complaints route cleanly and unlock your floor's HMC group on **Campus Feed**:
  1. Choose **Declare residence** (or **Change residence**) and pick your hostel, wing and floor.
  2. Choose **Save residence**. Its status becomes **Pending** until Hostel staff for that hostel review it.
  3. When they approve it, the status becomes **Verified**. If they reject it, their remark is shown; correct your residence and save it again.

Changing a verified residence sends it back to **Pending** (pausing HMC group feed access until re-verified), and the earlier decision no longer applies.

- **Sign-in & connected accounts:** Shows whether your university email is verified and lets you link Google sign-in when enabled on your deployment.

### 3.7 Comments: talk to staff about a complaint

Open a complaint from **My Complaints**. Under **Status History** there is a **Comments** section where you and the staff handling the complaint can write to each other.

1. Type your message in **Add a comment** (up to 1000 characters; the counter shows how many you have used).
2. Choose **Post comment**. Your message appears at the bottom of the thread, marked **You**.
3. Replies from staff are marked **Staff** with the staff member's name. Messages are shown oldest first. Reload the page to see new replies.

Comments stay open in every status, including **Resolved** and **Rejected**, so you can ask why a complaint was closed. A comment cannot be edited or deleted once it is sent. If posting fails, your text is kept so you can try again.

## 4. Staff

### 4.1 Complaint Management

![Staff overview for a staff member with two hostels](user-manual/images/09-staff-dashboard.jpg)

**Your staff account** shows your department. You see only complaints for **your department**.

**Hostel department staff** work only on the hostels assigned to them:

- The header **Assigned hostels** line (and your **Profile**) lists the hostels you cover, with **Complaints** (`/staff`) and **Residence requests** (`/staff/residences`) tabs matching the **Complaint Management** and **Residence Verification** sidebar links.
- Both queues contain only your assigned hostels.
- **Filter by hostel** lists only your hostels. **All my hostels** shows all of them together.
- Hostel assignments are set by an administrator. If yours look wrong, contact an administrator.

Staff in other departments (IT Services, Library and so on) see their whole department's queue and no hostel filter.

### 4.2 Work on a complaint

![Complaint details for staff](user-manual/images/10-staff-complaint-detail.jpg)

1. Use **Search complaints** (by reference such as `CMP-8`, title, description, or location) along with **Filter by status**, date range, sort order, and **Filter by hostel** (Hostel staff) to narrow the queue (choose **Clear filters** to reset). Results stay strictly within your department and assigned hostels, shown 20 per page.
2. Select a complaint to see its details, location and status history. Reopened complaints are marked **Reopened complaint**.

![Updating a complaint's status](user-manual/images/11-staff-status-update.jpg)

3. Under **Update complaint status**, choose the next status: a **Submitted** or **Reopened** complaint moves to **In progress**, and an **In progress** complaint moves to **Resolved**.
4. Enter a **remark** (required, up to 2000 characters). The student sees it in the status history.
5. Choose **Save status update**. The queue and history refresh.

If CCMS says a complaint is **not in your assigned hostels**, your hostel assignments changed after the queue loaded. Choose **Refresh** to reload the queue.

**Comments.** In the complaint details, above **Update complaint status**, staff can read and answer the student's comments. Messages from the student are marked **Student** with their name; your own are marked **You**. Use comments for questions and updates; the status remark is still required for each status change. Comments cannot be edited or deleted.

### 4.3 Verify residence declarations (Hostel staff)

![Residence verification queue](user-manual/images/12-staff-residence-queue.jpg)

Open **Residence Verification** (`/staff/residences`, or switch to the **Residence requests** tab). The **Residence verification queue** lists students' residence declarations for your hostels; approving a declaration grants the student verified access to that floor's HMC group in **Campus Feed**.

1. Use the status filter to see **Pending verification**, **Verified** or **Rejected** declarations.
2. For a pending declaration, check the student's hostel, wing and floor.
3. Choose **Approve residence**, or **Reject residence** with a remark explaining why (required for rejection).

If another staff member decided it first, CCMS tells you it has already been decided; refresh the queue.

### 4.4 No hostels assigned yet

![Hostel staff with no assigned hostels](user-manual/images/13-staff-no-hostels.jpg)

A Hostel staff member with no assigned hostels sees **No hostels assigned to you yet**, and both queues are empty. Ask an administrator to assign your hostels, then sign in again or reload the page.

## 5. Administrators

![Admin overview](user-manual/images/14-admin-dashboard.jpg)

The admin workspace is split into focused sidebar destinations:

- **Dashboard** (`/admin`): **Admin metrics & system overview**, showing **Complaint statistics by status**, **Resolution performance (rolling 30 days)**, **Complaints by department** / active departments, **Hostel coverage gaps**, and **Service status** (use **Check again** to refresh).
- **Complaint Management** (`/admin/complaints`): Search across **all** departments by complaint reference, title, description, location, or student name/email, filter by department, status, or hostel, and inspect read-only complaint details and status history.
- **Staff & Hostel Management** (`/admin/staff`): Assign hostels to Hostel-department staff (section 5.1).
- **Campus Feed** (`/feed`): Browse published public complaints across all departments and hostels (hostel filter available under the **Hostel** department).

### 5.1 Assign hostels to Hostel staff

Open **Staff & Hostel Management** (`/admin/staff`). The **Staff Hostel Assignments** panel lists every staff member with their email, department and **Currently assigned** hostels.

1. Find the Hostel-department staff member and tick the hostels they look after under **Assign hostels** (untick a hostel to remove it).
2. Choose **Save assignments**. A confirmation appears above the list, and **Currently assigned** updates (`No hostels` when none remain).
3. Open or reload **Dashboard** / **System overview** if you want the **Hostel coverage gaps** panel to refresh after your change.

Only staff in the active **Hostel** department can have hostels (non-Hostel rows show that hostel assignment applies to Hostel staff only, and saving for anyone else via the API returns "User must be staff in the active Hostel department"). A Hostel staff member with no hostels sees "No hostels assigned to you yet" until you assign at least one.

### 5.2 Hostel coverage gaps

The **Hostel coverage gaps** panel on admin **Dashboard** (`/admin`) lists active hostels that have open **Hostel-department** complaints mapped to a hostel floor (`Submitted`, `In progress` or `Reopened`) but no active **Hostel-department** staff member assigned, with the number of open complaints for each. Only assigning an active Hostel-department staff member closes a gap.

Unassigned Hostel staff cannot see or work on those complaints from their staff queue until assigned (though published public complaints may still be visible in the **Campus feed** to the affected HMC group). Assign staff to those hostels in **Staff Hostel Assignments** (section 5.1), then return to or reload **Dashboard** (`/admin`) to refresh the list. When every hostel with open complaints has assigned staff, the panel shows "No coverage gaps. All hostels with open complaints have assigned staff."

## 6. Complaint statuses

| Status | Meaning | Who changes it |
| --- | --- | --- |
| **Submitted** | New, waiting for staff | Set when a student submits |
| **In progress** | Staff are working on it | Staff, with a remark |
| **Resolved** | Staff consider it fixed | Staff, with a remark |
| **Reopened** | The student says the problem is back (within 7 days, at most twice) | Student, then staff move it to In progress again |

Residence declarations are **Pending**, **Verified** or **Rejected**.

## 7. Privacy

- Public complaints never show the student's name, email or roll number.
- Hostel-located public complaints follow **HMC group isolation**: verified students see only published complaints mapped to their own canonical wing-pair/floor HMC group; unverified students and unmapped floors fail closed without exposing other groups or hostels.
- Private complaints are visible only to the student and the staff handling them.
- Staff see only their own department's complaints; Hostel staff see only their assigned hostels. Items outside your scope behave as if they do not exist.
- Comments are seen only by the student who raised the complaint and the staff handling it. They never appear in the campus feed, and they show the author's name and role, never an email address.

## 8. Troubleshooting

| Problem | What to do |
| --- | --- |
| Cannot sign in after registering | Open the verification link and submit your registration password, or request a fresh email. If the account was registered by someone else, recover it through **Reset password** on the sign-in page. |
| "Use your university email" when registering | Register with your `@dau.ac.in` address |
| No wing or floor options when raising a Hostel complaint | Pick the hostel building first, then the wing |
| Cannot reopen a resolved complaint | Reopening is allowed only within 7 days of resolution and at most twice |
| Staff: "No hostels assigned to you yet" | Ask an administrator to assign your hostels |
| Staff: "not in your assigned hostels" | Your assignments changed; choose **Refresh** |
| Admin: "User must be staff in the active Hostel department" | Hostels can only be assigned to staff in the Hostel department (section 5.1) |
| Admin: a hostel appears under **Hostel coverage gaps** | Assign at least one Hostel staff member to it (section 5.1) |
| Campus Feed: "Hostel complaints require a verified student residence" | Declare your hostel, wing, and floor on **Profile** (section 3.6) and wait for Hostel staff approval |
| Staff/Admin search shows "No matching complaints" | Use **Clear filters**; staff search is scoped strictly to your department and assigned hostels |
| "Comments aren't available for this complaint" | The complaint is not yours, or (for staff) not in your department or assigned hostels |
| A page shows "Couldn't load …" | Check your connection and use **Try again**; if it continues, contact the CCMS team |
