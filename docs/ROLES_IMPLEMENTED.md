# Roles and Features — IMPLEMENTED

Source: `docs/ROLES.docx` ("Complete School Management System: Roles, Responsibilities and Features").
Method: each item in the source document was checked against the code, API routes, database migrations and approved decisions in `docs/DECISIONS.md`.

## Status key

- **Implemented** — a usable interface exists and is backed by a working API/data path.
- **Partial** and **Not built** items are **not** listed here. They are in `docs/ROLES_PENDING.md`.
- An item is not repeated across roles or modules. Where the same feature appears in two parts of the source document, it is listed once with a cross-reference.

---

## 1. Administrator / Headmaster

There is no `headmaster` role in code. The approved school-level administrator role is `school_administrator` (`docs/DECISIONS.md` D-021). The school-specific owner role is `school_owner` (`docs/DECISIONS.md` D-037); it holds every administrator permission plus `ownership.manage`.

### A. Dashboard and School Overview

- Log in to the administrative dashboard
- See the total number of registered students
- See the total number of teachers and staff
- Male, female and other student counts
- Active, inactive and not-placed student counts
- Enrolment by class
- A Notice Board preview of upcoming events, announcements and news, with a
  direct link to the full board
- The active or next examination window
- Today's attendance register completion
- A grading-framework setup prompt that clears only after an administrator
  explicitly selects GES or Full Custom
- Shortcuts to frequent functions (quick actions)

### B. Student Management

- Register students
- Edit student information
- School registration numbers
- Personal information: date of birth, gender, residential address
- Parent/guardian phone and email
- Assign students to classes
- Transfer students between classes
- Deactivate withdrawn students while preserving their history
- Export learner records (audited CSV export)
- Registration date and time shown on student profiles
- Internal student IDs displayed and searchable
- Class placement, attendance and assessment histories on student profiles
- Printable student profiles and student lists
- Search/filter by name, ID, class, gender and status

### C. Teacher and Staff Management

- Assign teachers to subjects
- Assign teachers to classes
- Employment/account status (active or inactive)
- Activate and deactivate staff accounts
- Registration date and last sign-in shown on staff records
- Printable staff lists

### E. Academics — Academic Year and Term Management

- Create and edit academic years
- Create terms
- Set opening and closing dates
- Vacation periods
- Activate the current year and term
- Close completed terms
- Examination periods
- View previous years and historical records
- Academic calendars
- Student academic histories — see Administrator → Student Management
- Schedule school activities — see Other System Features → Events
- Prevent unauthorized changes to closed periods

### E2. Examination Management (internal examinations)

- Set the term's examination dates (the timetable follows them automatically)
- Add exam timetable slots
- Assign subjects
- Assign venues/rooms
- Assign exam supervisors
- Exam timetables (schedules and slots)
- Manage exam records
- Monitor marks submission and track completion — see Administrator → Results

### F. Assessment and Grading Management

- Select the grading framework (GES/NaCCA or custom)
- Configure custom grading bands
- Manage subjects under the custom framework
- Compulsory and optional subjects
- Create and edit class names in the custom framework
- Remove/deactivate classes
- Edit subject names and codes
- Grading scales
- Grade descriptions and remarks

### G. Results

- Monitor marks submission
- View submitted marks
- Identify missing marks
- Class performance reports
- Export performance data
- Generate report cards (custom and GES)
- Print/download results

### H. Attendance Management

- View daily attendance and attendance by class
- View attendance by individual student on the student profile
- Late arrivals
- Absent students
- Authorized (excused) absences
- Correct attendance with authorization and audit
- Export attendance data

### I. Parent and Student Account Management

- Create student portal accounts
- Activation codes and invitation links
- Secure credential generation
- Activation status
- Last sign-in information for student and staff accounts
- Staff-issued portal activation and reset codes

### K. School Settings

- Edit school name
- Upload school logo
- School address and contact details
- Read-only academic-level summary
- Explanation that authority comes from the permission catalogue, not a role label

### M. Security and System Administration

- Create administrator accounts
- Assign administrator roles
- Restrict access to sensitive records (server-side permissions and RLS)
- Suspend staff accounts
- Change your own password (staff policy: at least 10 characters)
- View your school's plan, learner limit and licence state (Plan & usage page)
- Read-only/grace warning banner on the dashboard overview
- Privacy & data controls: export one learner's data, erase an inactive learner's personal data, configure the retention window and see learners past it
- Accept the current Terms and Data Processing agreements (still available in read-only mode)
- Read-only audit log viewer showing actor, action, target and changed field names
- Read-only access-rights summary for the signed-in staff member

---

## 2. Teachers

### A. Teacher Login and Dashboard

- Log in with an assigned account
- Personal dashboard
- Assigned classes on the dashboard
- Assigned subjects on the dashboard
- Recent assessments and pending marking counts
- Today's class attendance summary

### B. Class Management

- View assigned classes
- View student registration numbers
- Print class lists for authorized classes

### C. Attendance Management

- Take daily class attendance
- Mark present, absent or late
- Add attendance remarks
- Edit records within the authorized correction period
- Submit attendance records
- View previous attendance records

### D. Teaching and Lesson Management

- View assigned subjects

### E. Assessment and Examination Management

- Create class exercises, assignments, quizzes and tests (custom assessments)
- Record continuous assessment marks
- Record exam marks
- Edit marks before submission
- View submitted marks
- Grading calculations
- Grades

### J. What Teachers Must Not Access — enforced

The following restrictions are enforced through server-side permission checks and database row-level security:

- The entire school administration dashboard
- Registering or removing students
- Deleting student accounts
- Changing official registration numbers
- School-wide academic settings
- Grading framework and band configuration
- Creating or deleting administrator accounts
- Staff employment records
- Confidential staff records
- Other teachers' private information
- Other classes' confidential records
- Publishing finalized results without approval
- Changing locked results
- System security settings
- Information belonging to another school

---

## 3. Students / Parents

Parent/Guardian access is deferred under D-021. Only the student authentication flow is built.

### A. Login and Account Access

- Open the school portal
- Log in using assigned credentials (school code, username and password)
- Activate an account using the school's activation code
- Create their own password during activation
- Change their own password after signing in (learner policy: at least 8 characters)

### K. Restrictions — enforced

- Students cannot access the administrator or staff dashboard
- Students cannot access school settings

---

## 4. Other System Features and Modules

### F. Events and Calendar

- Academic calendar (academic years and terms) — see also Administrator → Academics
- School events list
- Create, edit and delete school events with dates and event types

### H. Analytics and Reporting

- Basic school metrics dashboard — see also Administrator → Dashboard

### J. Timetable Management

- Exam timetables (internal examinations) — see Administrator → Examinations

### N. Backup, Security and System Administration

- Data export — see Administrator → Student Management and Results

---

## 5. Platform Owner (platform-level role)

The `platform_owner` role is not a school role: it is configured by the server-side `PLATFORM_OWNER_USER_IDS` user-id allow-list and requires MFA at AAL2. It does not grant access to learner personal data through the app.

- Open the owner console at `/owner`
- List every school workspace
- Create a school and invite its first school owner (the only school-creation path; public sign-up is removed)
- Set or change a school's plan, learner limit, subscription status, expiry and read-only state, with a recorded licence history entry
- Record payment reference, amount paid and a note with the licence change

---

## Notes

- The landing page describes student sign-in without claiming result viewing. Student sign-in is built; **viewing results in the student portal is not** (see the pending file).
- The sidebar links directly to the implemented **Examinations** screen. Grading configuration lives in Settings under **Assessment and Grading Framework**, assessment recording stays in Results, invitations are managed from Staff, and **History** appears only for users with `audit.read`. The dashboard now shows a grading setup banner rather than a **Getting started** checklist (D-035).
- **History** shows important administrative changes by default: student records, staff and assignments, classes, subjects, academic years and terms, calendar events, notices, examinations and grading configuration. Routine attendance marks and individual assessment results stay in the append-only audit trail but are hidden from the default view, and they do not count toward the dashboard's **Recent activity** summary. **Show all activity** reveals the complete trail for a user with `audit.read`.
- In **Examinations**, the timetable-slot form asks for the class before the subject. Subject choices are the active subjects linked to that class (or the class's GES subjects when they exist as school subjects), and the form explains when the school has no subjects set up. Changing the class clears the selected subject.
- **Academic levels** in School settings is collapsible, so the settings page stays focused on the profile, sign-off and grading framework until an administrator opens the level list.
