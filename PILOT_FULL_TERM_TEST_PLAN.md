# Full-Term Pilot Test Plan

**Purpose:** exercise the whole platform the way a real school would for one full term, as a real user, before advertising it.
**Applies to:** the `integration` branch deployed on Vercel (or `http://localhost:3000`).
**Owner / tester:** the platform owner.
**Companion report file:** the tester writes findings separately (see "How to report" below).

> This is a manual acceptance plan, not an automated test. A checkbox is ticked only when the expected result was actually observed.

---

## How to use this document

- Work top to bottom. Each task has an ID like `P3-T12`.
- Do one user's tasks before switching to another user, as far as possible. The phases are ordered so the administrator's work is finished before the teacher's, and the teacher's before the student's.
- For every task record one of: **Pass**, **Fail**, **Blocked** (could not test), or **Not tested**.
- When something fails, write the task ID, what you expected, what happened, the exact message, the page URL, the device/browser, and a screenshot if possible.
- Do not "work around" a failure silently. A workaround is itself a finding.
- Test at least once on a phone-sized screen and once on a laptop/desktop. Say which was used for each phase.

### Suggested report template

```md
## Finding F-001
- Task: P3-T12
- Result: Fail
- Expected: ...
- Actual: ...
- Message shown: "..."
- URL / page: ...
- Device / browser: ...
- Screenshot: ...
- Severity: blocker / major / minor / cosmetic
- Can I continue? yes / no
```

### Severity guide

| Severity | Meaning |
|---|---|
| Blocker | Cannot continue the phase; data loss or a security problem. |
| Major | A core workflow is wrong or unusable, but a workaround exists. |
| Minor | A small feature is wrong; the main workflow still works. |
| Cosmetic | Looks wrong but behaves correctly. |

---

## Phase 0 - Environment and starting state

| ID | Task | Expected result | Result |
|---|---|---|---|
| P0-T01 | Confirm the deployed app is the latest `integration` commit. | The sign-in page shows the Staff/Student switch and the new design. | ☐ |
| P0-T02 | Confirm the database is empty (owner console Overview). | 0 schools, 0 active learners, 0 read-only, 0 grace, 0 at limit. | ☐ |
| P0-T03 | Open `/owner` without a session. | Owner sign-in card appears (not the staff sign-in). | ☐ |
| P0-T04 | Confirm the platform-owner account has an authenticator enrolled. | After sign-in, the six-digit code step appears. | ☐ |
| P0-T05 | Confirm `PLATFORM_OWNER_USER_IDS` is set in Vercel and the app was redeployed after it changed. | Owner console opens after the code; otherwise "Not permitted". | ☐ |
| P0-T06 | Decide the test school's details for this run. | Written down: school name, owner email, owner name, phone, address. | ☐ |

**Notes for Phase 0:**

---

## Phase 1 - Platform owner creates the school

Sign in at `/owner` with the owner account and authenticator code.

| ID | Task | Expected result | Result |
|---|---|---|---|
| P1-T01 | Overview loads. | Stats are all zero; "Needs attention" says every school is active; no errors. | ☐ |
| P1-T02 | Sidebar order. | Overview, Create school, Schools, Licence history - in that order. | ☐ |
| P1-T03 | Open **Create school**. | Form has name, owner email, owner first/last name, plan, learner limit, status, expiry, read-only. **No school-code field.** | ☐ |
| P1-T04 | Submit with a missing required field. | A clear validation message; nothing is created. | ☐ |
| P1-T05 | Create the test school with plan "Pilot (free)", limit e.g. 3, status active, no expiry. | Success message includes a **generated school code** and an owner activation link (shown once). | ☐ |
| P1-T06 | Copy the school code and activation link somewhere safe. | Both captured. The code is 4-10 characters, A-Z/2-9, no I/O/0/1/S. | ☐ |
| P1-T07 | Go to **Schools**. | The new school appears with its code, learner counts and an Active badge. | ☐ |
| P1-T08 | Type the first letters of the school name in the search box. | The list filters live as you type; clearing restores it. | ☐ |
| P1-T09 | Search by school code. | The same school is found. | ☐ |
| P1-T10 | Use each filter: All, Read-only, Expiring within 60 days, Grace period, At learner limit, Expired/suspended/cancelled. | Each shows only matching schools; "Showing X of Y" is correct. | ☐ |
| P1-T11 | Open the school from the list. | Detail shows code, plan, status, expiry, access mode, learner records, phone, location, school id. | ☐ |
| P1-T12 | Change the plan using the **dropdown** (not free text). | Options select correctly. | ☐ |
| P1-T13 | Set learner limit to 3 and save. | "Licence updated and recorded in the history." The capacity meter shows 0 of 3. | ☐ |
| P1-T14 | Set read-only on and save, then off and save. | Each change is reflected; history records each save. | ☐ |
| P1-T15 | Open **Licence history**. | The entries appear newest first with school, plan, limit, expiry, note. | ☐ |
| P1-T16 | Open the owner activation link in a private window. | The join/activation page opens and accepts the link (see Phase 2). | ☐ |

**Notes for Phase 1:**

---

## Phase 2 - School owner sets up the school

Use the activation link from P1-T06 in a new/private browser window.

| ID | Task | Expected result | Result |
|---|---|---|---|
| P2-T01 | Open the activation link. | The join page asks for a password (minimum 10 characters for staff). | ☐ |
| P2-T02 | Try a password shorter than 10 characters. | Refused with the staff rule explained. | ☐ |
| P2-T03 | Set a valid password. | Account activates and you are signed in as the school owner. | ☐ |
| P2-T04 | Check the dashboard header/sidebar. | The school name and "School owner" role appear. | ☐ |
| P2-T05 | Agreement gate. | Terms and data-processing acceptance is required before the dashboard. | ☐ |
| P2-T06 | Try to reach a dashboard page directly before accepting. | You are blocked by the agreement gate. | ☐ |
| P2-T07 | Accept both agreements. | Dashboard opens; the acceptance is recorded (check Privacy & Terms). | ☐ |
| P2-T08 | Open **Settings → School profile**. | Name, address, phone, email, logo can be edited. | ☐ |
| P2-T09 | Upload a school logo. | Logo uploads, previews, and persists after reload (signed URL, not a public URL). | ☐ |
| P2-T10 | Save the school profile changes. | Saved and visible after reload. | ☐ |
| P2-T11 | Open **Academics**. | Create an academic year (e.g. 2026/2027) and mark it current. | ☐ |
| P2-T12 | Add three terms with opening/closing dates and vacation dates. | Terms save; invalid overlapping terms are refused with a clear message. | ☐ |
| P2-T13 | Provision GES classes (Settings/Classes). | Classes for the levels you need (Creche, KG1, KG2, B1-B9) are created, or create them manually. | ☐ |
| P2-T14 | Create or review subjects for each class. | Subjects appear and can be assigned to classes. | ☐ |
| P2-T15 | Open **Staff**. | Only the owner is listed. | ☐ |
| P2-T16 | Invite an administrator (email + role School administrator). | An activation link is produced (shown once). Copy it. | ☐ |
| P2-T17 | Check that a re-invite replaces the old link or is refused. | Old link is no longer usable; a clear message is shown. | ☐ |
| P2-T18 | Open **Plan & usage**. | Plan, learner usage meter and status show; no error. | ☐ |
| P2-T19 | Open **Privacy & Terms** → data controls. | Export, erasure and retention controls are visible. | ☐ |
| P2-T20 | Change your owner password from **Account**. | Old password stops working, new one works. | ☐ |
| P2-T21 | Create a notice for everyone, with an attachment. | Notice saves; attachment opens through a signed link. | ☐ |

**Notes for Phase 2:**

---

## Phase 3 - Administrator (headmaster) runs the school

Activate the administrator link from P2-T16 in a private window, then sign in.

### 3A - Staff and accounts

| ID | Task | Expected result | Result |
|---|---|---|---|
| P3-T01 | Activate the administrator account with a password of 10+ characters. | Signed in with role School administrator. | ☐ |
| P3-T02 | Open **Staff**. | Owner and the new administrator are listed; roles are clear. | ☐ |
| P3-T03 | Invite 2-3 teachers. | Activation links are shown once; re-inviting behaves clearly. | ☐ |
| P3-T04 | Suspend one teacher, then restore them. | The status changes and is reflected in the list; a suspended teacher cannot act. | ☐ |
| P3-T05 | Try to reach `/owner` as the administrator. | Refused (owner console is platform-only). | ☐ |

### 3B - Classes, subjects and assignments

| ID | Task | Expected result | Result |
|---|---|---|---|
| P3-T06 | Create (or confirm) classes from Creche to B9 as needed. | Classes are listed with the right GES levels. | ☐ |
| P3-T07 | Create subjects and link them to classes. | Each class shows its subjects. | ☐ |
| P3-T08 | Assign teacher 1 to a class and a subject. | Assignment appears on the teacher's record. | ☐ |
| P3-T09 | Assign teacher 2 to a **different** class. | Separate assignment; teacher 2 does not appear in teacher 1's class. | ☐ |
| P3-T10 | Remove one assignment. | It disappears; the teacher loses that class scope. | ☐ |

### 3C - Learners

| ID | Task | Expected result | Result |
|---|---|---|---|
| P3-T11 | Enrol a learner (full details, class placement). | Learner appears in the list and profile with class and registration number. | ☐ |
| P3-T12 | Try a duplicate registration number. | Refused with a clear duplicate message. | ☐ |
| P3-T13 | Try an invalid field (e.g. bad date or missing guardian phone). | Field-level errors; nothing is saved. | ☐ |
| P3-T14 | Enrol at least 3 learners, spread across the classes the teachers are assigned to. | All appear, paged list (25 per page) works. | ☐ |
| P3-T15 | Deactivate a learner. | They become inactive but their history stays. | ☐ |
| P3-T16 | Try to enrol one learner beyond the plan limit (limit was 3). | The next learner is refused with the learner-limit message. | ☐ |
| P3-T17 | Raise the limit in the owner console, then retry. | The learner can now be enrolled. | ☐ |
| P3-T18 | Bulk import learners from CSV. | Rows are reported per line; invalid rows are refused without creating partial learners. | ☐ |
| P3-T19 | Export learners to CSV. | File downloads, is bounded, and the export is recorded in history. | ☐ |

### 3D - Attendance, results and report cards

| ID | Task | Expected result | Result |
|---|---|---|---|
| P3-T20 | Open **Attendance**. | Classes/subjects available; a register can be opened for today. | ☐ |
| P3-T21 | Open a register and mark present/absent/late/excused. | Marks save and can be corrected (with audit). | ☐ |
| P3-T22 | View the attendance report. | Counts match the register; no other class's data appears. | ☐ |
| P3-T23 | Open **Results** for a class. | Assessments can be created; marks can be recorded. | ☐ |
| P3-T24 | Enter a mark above the maximum. | Refused by validation (the database also enforces the maximum). | ☐ |
| P3-T25 | Generate report cards for a class. | Cards are produced for learners with results. | ☐ |
| P3-T26 | Confirm one report card with the headmaster signature. | Status becomes Confirmed; the signature prints. | ☐ |
| P3-T27 | Try to edit a confirmed report card. | Refused ("confirmed report is read-only"). | ☐ |
| P3-T28 | Print/preview a report card. | Print layout is readable and the signature appears. | ☐ |

### 3E - Academics, timetable and scheme of work

| ID | Task | Expected result | Result |
|---|---|---|---|
| P3-T29 | Open **Academics** → examination settings. | Examination window can be set; an invalid window is refused. | ☐ |
| P3-T30 | Create an exam timetable and slots. | Slots appear with subject, date, room. | ☐ |
| P3-T31 | Publish the timetable. | Status changes to published; it is visible to the right users. | ☐ |
| P3-T32 | Open the **Scheme** area as an administrator. | You either see the expected admin view or a clear redirect/informational state. | ☐ |

### 3F - Notices, data and history

| ID | Task | Expected result | Result |
|---|---|---|---|
| P3-T33 | Create a News notice, an Announcement and an Event (with date/venue). | Each category enforces its own rules; bad combinations are refused. | ☐ |
| P3-T34 | Target an announcement to teachers only. | Only teachers see it; students do not. | ☐ |
| P3-T35 | Target a notice to selected classes. | Only learners in those classes see it in the portal. | ☐ |
| P3-T36 | Upload a notice attachment (image and PDF). | Both open through short-lived signed links. | ☐ |
| P3-T37 | Open **History**. | Important changes are listed with actor, action, target; "Show all activity" reveals more. | ☐ |
| P3-T38 | Open **Help & Support** and submit a technical issue report. | Report is stored; notification is attempted; a clear confirmation appears. | ☐ |
| P3-T39 | Open **Data → export** for attendance and results. | CSV files download and are audited. | ☐ |
| P3-T40 | Open **Privacy & data controls** → export one learner. | JSON export contains the learner's record, placements, attendance and results, and no credential hashes. | ☐ |
| P3-T41 | Set the retention window (e.g. 36 months) and save. | Saved; reload shows the same value. | ☐ |
| P3-T42 | Open **Contact us** from the sidebar. | The dashboard sidebar stays visible (does not disappear). | ☐ |

**Notes for Phase 3:**

---

## Phase 4 - Teacher experience

Sign in as teacher 1 in a private window.

| ID | Task | Expected result | Result |
|---|---|---|---|
| P4-T01 | Sign in with the teacher account. | Teacher dashboard opens; assigned classes and subjects are shown. | ☐ |
| P4-T02 | Check the sidebar. | **No** Contact us, **no** Plan & usage. | ☐ |
| P4-T03 | Open attendance for the assigned class and take today's register. | Works; marks save. | ☐ |
| P4-T04 | Try to open another teacher's class by URL or by changing the class selector. | Refused / not listed; no other class's learners appear. | ☐ |
| P4-T05 | Open results/assessments for the assigned class. | Can create an assessment and record marks. | ☐ |
| P4-T06 | Try to change grading bands or school-wide settings. | Refused or not visible. | ☐ |
| P4-T07 | Create a scheme of work for the assigned class/subject. | Strands and weekly entries save. | ☐ |
| P4-T08 | Read a notice targeted to teachers. | Visible. | ☐ |
| P4-T09 | Read a notice targeted to students only. | Not visible. | ☐ |
| P4-T10 | Open a learner's profile. | Detail is limited to what the teacher may see; no school-wide settings. | ☐ |
| P4-T11 | Change your teacher password. | Old password stops working. | ☐ |
| P4-T12 | Try `/dashboard/staff` and `/dashboard/school`. | Refused or redirected; no administration controls. | ☐ |

Sign in as teacher 2 and confirm they see their own class only.

| ID | Task | Expected result | Result |
|---|---|---|---|
| P4-T13 | Teacher 2 sees only their assigned class. | No overlap with teacher 1's class. | ☐ |

**Notes for Phase 4:**

---

## Phase 5 - Student portal

Generate a portal activation code for one learner (Staff → learner → portal account), then use the portal.

| ID | Task | Expected result | Result |
|---|---|---|---|
| P5-T01 | Open `/portal/sign-in` and try signing in before activation. | Clear refusal; no account details leak. | ☐ |
| P5-T02 | Activate the learner account with the one-time code and set a password. | Password must be at least 8 characters; weak/common passwords are refused. | ☐ |
| P5-T03 | Sign in with school code + username + password. | Portal home opens. | ☐ |
| P5-T04 | Check the portal sidebar. | Home, Notice Board, Results, Timetable only. No Plan & usage, no Contact us. | ☐ |
| P5-T05 | Check the Notice Board. | Only notices addressed to the learner (everyone/students/their class) appear. | ☐ |
| P5-T06 | Check Results before a report is confirmed. | Nothing (or a clear "not yet published" state); drafts never appear. | ☐ |
| P5-T07 | After the administrator confirms a report card, check Results again. | The confirmed report is readable. | ☐ |
| P5-T08 | Check the Timetable. | Published exam timetable entries for the learner's class appear. | ☐ |
| P5-T09 | Change the learner password. | Old password stops working; new one works. | ☐ |
| P5-T10 | Try `/dashboard` and `/owner`. | Both refused; the learner reaches only the portal. | ☐ |
| P5-T11 | Mark the school read-only (owner console), then open the learner's confirmed report. | The confirmed report is still readable. | ☐ |

**Notes for Phase 5:**

---

## Phase 6 - Cross-cutting checks

| ID | Task | Expected result | Result |
|---|---|---|---|
| P6-T01 | Second school: create another school and owner, add a learner. | Both schools work independently. | ☐ |
| P6-T02 | As school A's owner, try to open school B's learner by id (API or URL). | Refused; nothing from B is returned. | ☐ |
| P6-T03 | As school A's owner, check notices/agreements/retention. | No row from school B is visible. | ☐ |
| P6-T04 | As school A's staff, request a school B file path. | Refused; signed URL is not issued. | ☐ |
| P6-T05 | Put school A in read-only mode. | A normal write is refused, but CSV export, learner export, erasure and agreement acceptance still work. | ☐ |
| P6-T06 | Turn the network off, then try owner staff/student sign-in. | The message says it is a connection problem, not "wrong password". | ☐ |
| P6-T07 | Enter a wrong password 6 times. | Responses slow down / lockout appears; the message is clear. | ☐ |
| P6-T08 | Try a short/common password and a password containing the email/username. | Refused with the rule explained. | ☐ |
| P6-T09 | Open the app on a phone-sized screen. | Sidebar collapses to the mobile toggle; forms and tables remain usable; no sideways scrolling. | ☐ |
| P6-T10 | Use keyboard only: Tab through sign-in, a form and the sidebar. | Focus is visible; every control is reachable; the mobile nav opens/closes. | ☐ |
| P6-T11 | Slow/offline: interrupt an upload or a save. | A clear error is shown and typed information is not silently lost. | ☐ |

**Notes for Phase 6:**

---

## Phase 7 - Data rights and lifecycle

| ID | Task | Expected result | Result |
|---|---|---|---|
| P7-T01 | Deactivate a learner. | Inactive, history kept. | ☐ |
| P7-T02 | Erase that learner's personal data (registration number confirmation + "ERASE"). | Fields overwritten, portal credentials removed, audit event with no personal data. | ☐ |
| P7-T03 | Try to erase an active learner. | Refused ("not inactive"). | ☐ |
| P7-T04 | Try to erase the same learner twice. | Refused ("already erased"). | ☐ |
| P7-T05 | Check the learner's old name/email/phone anywhere (list, profile, reports, audit). | None of it appears. | ☐ |
| P7-T06 | Bulk-erase past retention (with confirmation phrase). | Only learners past the window are considered; a report of erased/failed is shown. | ☐ |
| P7-T07 | Try an erasure while the school is read-only. | Still allowed (data rights are not blocked by licensing). | ☐ |
| P7-T08 | Try an erasure while the school is at its learner limit. | Still allowed (the limit never blocks erasure). | ☐ |

**Notes for Phase 7:**

---

## Phase 8 - Closeout

| ID | Task | Expected result | Result |
|---|---|---|---|
| P8-T01 | Compile every finding into the report file, sorted by severity. | Every failure has a task ID and reproduction steps. | ☐ |
| P8-T02 | List what was **not** tested and why. | Honest gaps are recorded. | ☐ |
| P8-T03 | Decide go/no-go. | No blocker or major issue remains open, or the decision is explicitly deferred. | ☐ |

### Phase summary

| Phase | Tasks | Passed | Failed | Blocked | Notes |
|---|---|---|---|---|---|
| 0 Environment | 6 | | | | |
| 1 Platform owner | 16 | | | | |
| 2 School owner | 21 | | | | |
| 3 Administrator | 42 | | | | |
| 4 Teacher | 13 | | | | |
| 5 Student portal | 11 | | | | |
| 6 Cross-cutting | 11 | | | | |
| 7 Data rights | 8 | | | | |
| 8 Closeout | 3 | | | | |

---

## Known limitations to expect (not bugs)

- Custom grading is paused; only the GES framework is available unless the owner enables a school's custom flag with the service role.
- The Supabase Free plan is not a production configuration.
- The 60-month retention default is a placeholder pending legal review.
- Public privacy/terms wording still needs lawyer review.
- Email delivery depends on `RESEND_API_KEY`; without it reports are stored but not emailed.
- The offline experience is deliberately limited and per-workflow; do not expect the whole app to work offline.
