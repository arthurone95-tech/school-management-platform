> HISTORICAL DOCUMENT (2026-12-09). It describes the project as it was then and is NOT the current plan or specification. Do not follow its instructions. See docs/README.md for the current documents.

# Results, Report Cards and Academics: Build Specification for the Agent

**Version 2.** Re-verified against `feature/dual-mode-assessment-framework` at commit **`dc64d26`**
(2026-11-29), which includes the owner's latest UI/UX and feature updates. This version replaces the first
one. Where the branch already has something, this spec says **reuse it** and does not ask for a second copy.

**Branch to work on:** `feature/dual-mode-assessment-framework`. Not `main`.

**Source being copied (reference only, never import or run it):** the YAW Academy portal
(`arthurone95-tech/YAW-ACADEMY`, plus the older `YAW-ACADEMY-Results-Only`): a single-school, Firebase,
browser-only app. Copy its **behaviour and rules**, not its code. Copies of its three result scripts are in
this repo under `reference files/`; read them when a rule below says "see YAW".

**How to work:** do the phases in Section 4 in order. Before touching any file, **open its current version
on the branch**: several files this spec touches were heavily changed recently
(`academics-client.tsx`, `results-client.tsx`, `assessment-client.tsx`, `classes-client.tsx`,
`globals.css`, `TerminalReportCard.tsx`). Edit only what a phase needs; follow the existing UI components,
class names and spacing already in `globals.css`; no new visual style. After each phase run
`npm run typecheck`, `npm run lint`, `npm test`, and add the tests that phase requires. If this spec conflicts
with `docs/DECISIONS.md` or `docs/SECURITY_AND_PRIVACY.md`, **stop and ask** instead of choosing.

---

## 0. Conflict check against recent work (read first)

| Area | State on the branch | What this spec does |
|---|---|---|
| Full-page student profile (`/dashboard/learners/profile`) | **Already built and merged** (commit `942559b`). | **Do not build or re-apply it.** Nothing here touches it. |
| Student portal | `/portal/sign-in`, `/portal/activate`, `/portal/account`, `/portal/notice-board`, layout and shell exist. **`/portal/home` is a placeholder** ("not available yet"). | Phase 5 builds the real home and results screens inside the existing portal shell. Do not recreate sign-in, activation or account. |
| Notice Board | **Built** (`notices` and `notice_audience_classes`, audiences everyone / teachers / students / classes, school-scoped RLS, staff page, portal page and API). | **Announcements are not built again.** The old "Phase 7" is removed. |
| Report cards table | **`public.report_cards` exists** (migration `20261124000018`): draft/confirmed, conduct, attitude, interest, teacher remarks, promoted to, headmaster remark and signature, fee arrears, next-term fee, total balance. The confirm endpoint is `POST/GET /api/staff/reports/confirm`. | **Extend this table. Do not create a second report table.** See Phase 2 and the security fixes in 3.2. |
| Headmaster sign-off | Built: school-level `sign_off_mode` (`stamp` or `draw`), headmaster name/title/signature, copied onto each report card when confirmed. `TerminalReportCard` already renders it. | **Reuse as is.** The head teacher's remark and signature belong to this flow; the class teacher never writes them. |
| `TerminalReportCard` | Updated: accepts sign-off props, `reportStatus`, `nextTermFee`, bills, early-years flag. | Feed it real data (Phase 3). Keep its props. |
| Custom framework page | Now has Subjects, Classes, **Assessment components shown read-only** ("changing weighting rules requires an approved grading decision") and Grading bands. | Phase 8 must respect that rule: see 5.1 and the open question there. |
| Academics page | Rewritten: years, terms (manual "Create a term"), calendar, exam schedules, timetable slots. | Phase 1c adds automatic terms on top; keep the existing screens. |

---

## 0.1 Non-negotiable rules (multi-tenant and security)

1. **School A can never see, change or infer anything about School B.** Every new table has
   `school_id uuid not null references public.schools(id)`, **composite foreign keys `(x_id, school_id)`
   to every parent**, and a unique `(id, school_id)` key, exactly as `assessments_class_school_fkey` and
   `notice_audience_classes_class_school_fkey` do.
2. **The tenant is derived on the server from the signed-in session, never from the request body.** Use
   `resolveSchoolAccess` / `access.schoolId` as `src/app/api/staff/results/ges/route.ts` does. A client may
   send a `classId`, `termId` or `learnerId`, but the server must prove each one belongs to the caller's
   school **and** that the caller may reach it, before any read or write.
3. **Row Level Security on every table**, written as the existing migrations do:
   `has_school_permission(school_id, '<permission>')` for capability and
   `can_access_class(school_id, class_id)` for class scope. Fail closed. No policy for `anon`. No hard
   deletes.
4. **Teachers reach only their own classes**, through `staff_assignments` and `can_access_class`. That is
   the only gate. Never add a second way to decide it.
5. **Learners never read tables directly.** They get data only through `SECURITY DEFINER` functions
   (`set search_path = ''`, `revoke all ... from public, anon`, `grant execute ... to authenticated`)
   that resolve the learner from the signed-in portal account and return only that learner's own
   **confirmed** data, and never another learner's name, id or marks.
6. **Never put a learner id in a URL path or query string** (`docs/SECURITY_AND_PRIVACY.md`). A term id may
   be in a URL.
7. **Audit trail** (`audit_events`, existing pattern): confirm and unconfirm of a report card, any edit to a
   confirmed report, promotion applied, framework mode change, framework activation.
8. **Switching the assessment mode never converts or deletes data.**
9. **The server is the authority** for calculations, using the pure functions in
   `src/lib/school/ges-calculator.ts` (and the custom calculator in Phase 8). The browser may reuse the same
   functions for live totals only.

---

## 1. How YAW Academy works (the knowledge to copy)

### 1.1 The people and how they are linked

- Three roles: **administrator**, **teacher**, **student**.
- A student belongs to **one class** at a time (`students.class`).
- A teacher has `assignedClasses`, which in practice always holds **exactly one class** (the admin screen
  stores it as a one-item array). So a teacher is a **class teacher**: they enter **every subject** for
  **every student** in their one class. There are no per-subject teachers.
- The teacher's roster is "active students whose class equals my class". Deactivated students are excluded
  from rosters but their records are kept.
- A student's dashboard shows their **class teacher's name and phone**, found by looking up the teacher
  whose assigned class equals the student's class.
- The administrator sees **everything** and can also enter or correct results. Nobody can delete results.

### 1.2 How academics works (why the admin does almost nothing)

- **Terms are fixed:** `Term 1`, `Term 2`, `Term 3`. The admin never creates them.
- **Academic year is automatic:** the dropdown is generated from today's date as `YYYY-YYYY`
  (current year and next year for teachers; the last five years for admin filters). Nobody creates a year.
- A result is identified by the four values **student + class + academic year + term**. One result per
  combination; saving again edits it.
- The school calendar (term start, mid-term break, end of term, vacation, key events such as exams, sports
  day, PTA, graduation) is a **static page**, edited by hand once a year. No exam scheduling module exists.
  "Examinations" is only an announcement category and an exam **score** field.
- "Next term begins" is a required date on every report card, typed by the teacher.

### 1.3 What the teacher types, and what the system does

The teacher opens "Enter results" and picks: **academic year, term, class** (only their own; auto-selected
when they have one), **student** (active only). If a result already exists for that combination, it loads
for editing; otherwise a blank form appears. A confirmation popup shows student, class, year, term and
"promoted to" before the save is committed.

| Level | Teacher types | System does automatically |
|---|---|---|
| **Basic 1–6 and JHS 1–3** | Per subject: **class score (0–50)** and **exam score (0–50)**, one decimal allowed (step 0.5). | Subject **total** = class + exam. **Remarks** from the total. Out-of-range input is flagged live; the exam/class box clamps to 50. Subjects with both scores blank or 0 are not saved. Subject **positions** and overall **class position** are calculated. Grand total on the card. |
| **Nursery 1–2, KG 1–2** | One rating per learning area: **VG** (Very Good), **G** (Good), **NH** (Needs Help). | Nothing numeric. No totals, no positions. |
| **Crèche** | One rating (VG/G/NH) per developmental item, under six fixed section headings (Practical, Health, Emotion and Social Development, Cognitive and Language Development, Music/Art/Creativity, Environmental Studies (oral)). Headings are not rated. | Nothing numeric. No positions. |
| **All levels** | Attendance (days present, total school days), conduct, attitude, interest (free text), class teacher's remarks, head teacher's remarks, **promoted to** (see 1.6), **next term begins** (required), bills: school fees, arrears, motivational fees, maintenance fees, first aid. | Bills **total** is the sum of the five. Report date. A short report id. |

Subject lists are fixed per class level in one place (`school-data.js`): Nursery has 7 learning areas;
KG1 has 7; KG2 adds Religious & Moral Education (8); Basic 1–3 have 8 subjects; Basic 4 adds French;
Basic 5–6 add French and ICT (10); JHS has 10 (English, Mathematics, Integrated Science, Social Studies,
Ghanaian Language, RME, ICT, Career Technology, French, Creative Arts). The new repo already has these
in `src/lib/school/subjects.ts`; keep that file as the only source.

### 1.4 The exact calculation rules

- **Subject total** = class score + exam score, shown to one decimal. Maximum 100.
- **Remarks by total** (YAW code): 80 and above High Proficiency; 70 and above Proficient; 50 and above
  Approaching Proficient; below 50 Emerging. *(YAW main printed the words "Proficiency / Approaching
  Proficiency"; the Results-Only copy and the new spec use "Proficient / Approaching Proficient".
  Keep the new spec's wording.)*
- **Grand total** = sum of the subject totals. **Average** (student dashboard) = sum of subject totals ÷
  number of subjects that have a score.
- **Subject position:** rank the learner's total for that subject among all learners of the **same class,
  academic year and term**, highest first, **competition ranking** (ties share a position and the next
  position is skipped: 1, 2, 2, 4).
- **Overall class position:** rank by the sum of subject totals, same ranking rule, same grouping.
- Positions are shown with ordinal suffixes (1st, 2nd, 3rd, 11th, 12th, 13th, 21st…).
- Creche and early-years reports have **no** positions.
- Class position is **not** a manual field. It is always computed.

### 1.5 The report card (what is printed and shown)

One A4 "terminal report sheet" per learner per term, in four layouts:

1. **Crèche:** header, student info, development assessment table (item, VG, G, NH tick columns),
   grading key (VG = Very Good, G = Good, NH = Need Help), conduct and behaviour, remarks, next-term bills,
   signatures.
2. **Nursery/KG:** header, student info, learning areas table with VG/G/NH tick columns, grading key,
   conduct and evaluation, teacher remarks, next-term bills, signatures.
3. **Primary (Basic 1–6)** titled "PRIMARY SCHOOL TERMINAL REPORT SHEET".
4. **JHS** titled "JUNIOR HIGH SCHOOL TERMINAL REPORT SHEET". Same layout as primary.

Primary and JHS layout, top to bottom: school name and a faint watermark ("Official Report Card");
level title; term, academic year, date; student info table (name, class, **position in class**, **next term
begins**); **subjects table** with columns Subject, Class Score (50%), Exams Score (50%), Total Score (100%),
Position, Remarks and a **GRAND TOTAL** row; a combined table with the **grading system** on the left and
**bills** (five lines plus TOTAL) on the right; conduct and evaluation (attendance "x out of y days",
promoted to, conduct, attitude, interest); class teacher's remarks and head teacher's remarks boxes;
signature lines for class teacher and headmaster; footer "Official document from <school>. Report ID: xxxxxxxx".
The new repo's `src/components/reports/TerminalReportCard.tsx` already follows this; the gap is the
**data** that feeds it (Section 3).

### 1.6 Promotion

The teacher picks "Promoted to": **Same class (repeat)**, the **next class** in the fixed order
(Crèche → Nursery 1 → Nursery 2 → KG 1 → KG 2 → Basic 1 … Basic 6 → JHS 1 → JHS 2 → JHS 3), or
**Graduated** (JHS 3 only). The form rejects any other choice. In YAW the student's class was changed
**immediately when the teacher saved**. (Do not copy that: see Phase 6.)

### 1.7 How students see their results

- Student dashboard: the **last ten results** as cards: term, year, class, **average %**, date, **position**.
- Student "My results" page: filters (academic year, term), sorting, summary statistics, a **performance
  chart**, a list, and "view report card" which shows the level-correct report card.
- They can **print** a report card (A4), **download** it as CSV, and print or download all of theirs.
- YAW showed a result **the moment the teacher saved it** (no publish step).

### 1.8 How the administrator sees results

- "School results" page with filters: **class, academic year, term, search by student name**.
- Results grouped by student, with statistics and a per-class grid.
- Open any learner's report card in a pop-up, **print one**, **print all**, **export to Excel/CSV**.
- The admin can also create and edit users (students, teachers with their one class), deactivate and
  reactivate them.

### 1.9 Announcements, events and exams in YAW

- **Announcement:** title, message, **audience** (public, student, teacher), **category** (General, Events,
  Holidays, PTA Meetings, Examinations, Sports, Academic, Urgent), author, date.
- Admin **and** teachers can create; only admin can edit or delete. Students see "student" and "public"
  items; teachers see "teacher" and "public"; the public website shows "public" only.
- Events and exam dates are shown on the static calendar, not stored per school.

### 1.10 YAW weaknesses: do NOT copy these

1. Class position was saved only for the learner being saved, so earlier learners' positions went stale.
   (The Results-Only copy fixed this by recomputing the whole class after each save. We compute at read time.)
2. Missing subjects counted as **0** in rankings. We do not rank unmarked subjects.
3. The teacher typed attendance by hand although attendance existed.
4. Promotion changed the class instantly on a teacher's save.
5. Results visible to students immediately, with no review.
6. All security lived in browser code and Firestore rules for one school.
7. Head teacher's remarks were typed by the class teacher.
8. Bills were five hard-coded lines.

---

## 2. Target behaviour in the multi-tenant app

When the school's assessment mode is **GES / NaCCA standard** (`ges_standard`), the system behaves as
Section 1 describes, with the improvements in Section 4. The GES settings stay **read-only** for the school.

When the mode is **Fully custom** (`custom`), the school defines its own structure (Phase 8) but uses the
**same entry sheet, same calculation pipeline shape, same positions logic, same report-card component, same
confirmation and portal flow** as GES. Only the numbers (components, weights, bands, subjects) differ.

The relationships (identical in both modes):

- **Administrator** (`school_administrator`): configures the framework, sees every class's report cards,
  confirms report cards (the existing headmaster sign-off: remark plus stamp or signature), can unconfirm,
  applies promotions.
- **Teacher** (`teacher`): sees only the classes assigned to them in `staff_assignments`; enters every subject
  for those classes (the class-teacher model, same as YAW); writes the class teacher's remarks and report
  details. Cannot reach any other class or school, and cannot write the headmaster's remark or sign-off.
- **Learner (student):** signs in at the existing portal, sees only their own **confirmed** report cards,
  their class teacher's name, notices (already built), upcoming events and their class's exam timetable.

---

## 3. Audit of the branch today

### 3.1 Already built and correct: reuse, do not rewrite

- `schools.assessment_mode` and its API and toggle; `ges-calculator.ts` (+ tests) matching YAW's rules;
  `subjects.ts`; `ges-framework.ts`; migration 0012 (`class_score`, `exam_score`, generated `total_score`,
  GES/custom separation trigger).
- `getGesSheet` / `submitGesScores` and `GET/POST /api/staff/results/ges`: tenant from session, mode check,
  permission check, roster through the class-scoped `class_roster` function, default term by date, next-term
  start derived from the next term.
- Teacher score-entry screen `ges-results.tsx`; `TerminalReportCard.tsx` (with sign-off rendering).
- `report_cards` table and `/api/staff/reports/confirm`; headmaster sign-off configuration and storage.
- Academics (years, terms, calendar, exam schedules, timetable slots).
- Notice Board (staff and portal). Portal sign-in, activation, account.
- Full-page student profile. Staff profile pages.

### 3.2 Problems found in what exists (fix these in Phase 2)

| # | Problem | Why it matters |
|---|---|---|
| S1 | `report_cards` uses single-column foreign keys (`learner_id`, `class_id`, `term_id` each reference only their own table). Nothing in the database stops a row with `school_id = A` pointing at School B's learner, class or term. | Breaks rule 1 at the database level. The API checks the learner, but the DB must also refuse it. |
| S2 | `report_cards_select_permitted` lets **any user with `assessment.read`** read **every** report card in the school, including remarks, conduct and fees of classes the teacher does not teach. | Breaks rule 4 (teacher class scope) inside a school. |
| S3 | Insert/update on `report_cards` is limited to `school.manage` or `report.read`, so a class teacher cannot save conduct, attitude, interest, remarks or promotion, and **no code writes those columns today** (the confirm route writes only the headmaster remark, signature and fees). | The report-details half of the report card is unreachable (gap G1). |
| S4 | `/api/staff/reports/confirm` `GET` takes a `learnerId` in the query string. | Breaks rule 6. Change to `POST` with the id in the body. |
| S5 | `reference files/` (YAW scripts) are committed on the branch. | Remove before merging to the main line. |

### 3.3 Gaps (the work)

| # | Gap | Evidence |
|---|---|---|
| G1 | Teacher cannot enter conduct, attitude, interest, attendance, class teacher's remarks, promotion decision, next-term fees; the report card is fed `bills={{}}` and nothing else. | S3 above, `ges-results.tsx`. |
| G2 | **Portal home is a placeholder.** Learners cannot see report cards or results. | `src/app/portal/home/page.tsx`. |
| G3 | **No administrator report-card browser** (per learner, print one, print class, export). | `results-client.tsx`. |
| G4 | **GES class provisioning is not implemented**: switching to GES only sets a flag. | `ges-framework.ts` line 87 is text only. |
| G5 | **Subjects are matched by class NAME** with a fallback to the Basic list. "Primary 4" or "Class 4A" silently gets the wrong subjects. `classes` has no level or order. | `subjects.ts`; `classes` table. |
| G6 | **Academic year and terms are entirely manual** (create the year, then each term). YAW needed no setup. | `academics-client.tsx`. |
| G7 | **Custom mode has no outcome**: no component weights used anywhere, no term total, no positions, no report card, no class-to-subject mapping. | `assessment-client.tsx`, no custom calculator. |
| G8 | **Promotion is not modelled**: `promoted_to` is free text; no class order, no apply step. | `report_cards`; `classes`. |

---

## 4. Build instructions, in order

### Phase 1: Foundation (levels, provisioning, automatic terms)

**1a. Class level key.** Migration: add to `public.classes`
`ges_level text null check (ges_level in ('creche','nursery1','nursery2','kg1','kg2','basic1','basic2','basic3','basic4','basic5','basic6','jhs1','jhs2','jhs3'))`
and `sort_order integer null`; partial unique index on `(school_id, ges_level) where ges_level is not null and is_active`.
Add `getSubjectsForLevel(level)` to `subjects.ts`. The GES sheet uses `classes.ges_level` when set and falls
back to name matching only when it is null. In GES mode the school settings card lists any active class with
no level and gives a dropdown per class to set one (this is how a school with existing classes joins GES
without renaming). The existing Classes screen may show the level read-only; do not redesign it.

**1b. Provisioning.** SQL function `provision_ges_classes(target_school_id uuid)`, `SECURITY DEFINER`,
requires `school.manage` for that school, idempotent: creates only the missing standard classes with their
`ges_level` and `sort_order` (Crèche, Nursery 1, Nursery 2, Kindergarten 1, Kindergarten 2, Basic 1 to
Basic 6, JHS 1 to JHS 3); never edits or removes an existing class; writes an `audit_events` row. Run it
when the admin switches to GES (confirm dialog: "This adds the standard classes your school does not have yet.
Existing classes are not changed.") and expose a button "Add missing GES classes".

**1c. Automatic terms.** On the existing Academics screen, when an academic year is created, automatically
create **Term 1, Term 2, Term 3** inside it with default dates (Term 1: first Monday of September to mid
December; Term 2: early January to late March; Term 3: mid April to late July; these are YAW's 2026/27 dates),
all editable afterwards with the existing term editor. Derive the current term from today's date; the admin
never ticks "current". Offer "Create next academic year" near the end of the last term, copying the
structure forward. Keep the existing manual "Create a term" form for exceptions. Teachers never see setup.

### Phase 2: Report details on the existing `report_cards` (closes G1, S1 to S4)

One migration that **alters** `public.report_cards`; it must not drop data.

1. **Composite foreign keys (S1).** Add unique `(id, school_id)` on `learners`, `classes`, `terms` if missing
   (they exist), drop the three single-column FKs on `report_cards` and add
   `(learner_id, school_id)`, `(class_id, school_id)`, `(term_id, school_id)`. Add a unique
   `(id, school_id)` on `report_cards`. Backfill/validate existing rows first; any row that does not match
   its school is a bug to report, not to hide.
2. **Class-scoped read (S2).** Replace `report_cards_select_permitted` with: `report.read`, **or**
   `can_access_class(school_id, class_id)`. A user holding only `assessment.read` no longer reads every
   report card.
3. **Teacher writes (S3).** Keep the table's insert/update policies for `school.manage`/`report.read`.
   Teachers write through a `SECURITY DEFINER` function
   `save_report_details(target_school_id, target_learner_id, target_term_id, ...)` that: requires
   `result.record`, requires `can_access_class` on the learner's **current** class, refuses if the report is
   `confirmed`, and writes **only** these columns: `conduct`, `attitude`, `interest`, `teacher_remarks`,
   `promotion_decision`, `next_term_begins`, attendance overrides, fee lines. It can never touch
   `status`, `headmaster_*`, `signature_*`, `sign_off_*`, `confirmed_*`. It upserts on
   `(school_id, learner_id, term_id)`, setting `class_id` and `academic_year_id` itself from the learner's
   placement and the term (not from the caller).
4. **New columns** on `report_cards`:
   `attendance_present_override integer null`, `attendance_total_override integer null`
   (non-negative, present <= total), `next_term_begins date null` (null means use the next term's start date),
   `promotion_decision text null check (promotion_decision in ('promote','repeat','graduate'))`,
   `framework text null` and `framework_snapshot jsonb null` (see 5.6). Length limits: conduct, attitude,
   interest <= 100 characters; remarks <= 500. Keep the existing `promoted_to text` column for history; the
   report card displays the next class name derived from `promotion_decision` and class order, falling back
   to `promoted_to` for old rows.
5. **Fees.** Keep the existing columns `fee_arrears`, `next_term_fee`, `total_balance` as the source and map
   them to `TerminalReportCard`'s `bills` prop (`arrears`, `nextTermFee`, `total`). Open the current
   `TerminalReportCard` first and match its bill lines exactly; do not add a second billing structure.
6. **Confirmation = the publish gate.** The existing **confirmed** status (headmaster remark and
   stamp/signature) is the point at which a learner may see the report. Do **not** add a separate publish
   flag. Add an administrator action **Confirm whole class** (and **Unconfirm**) on top of the per-learner
   confirm so the administrator does not have to open every report. Confirming copies the sign-off snapshot
   as it does today, and now also writes `framework` and `framework_snapshot`. A confirmed report is read-only
   to teachers; only an administrator may edit or unconfirm it, and each such change writes an audit event.
7. **S4:** change `GET /api/staff/reports/confirm?learnerId=` to `POST` with the learner id in the body;
   update its caller; keep the response shape.

**Automatic attendance.** Add a `SECURITY DEFINER` function `term_attendance(school, learner, term)`
returning `(present, total)` from `attendance_records` and `attendance_sessions` for that learner's class
and that term (sessions carry `term_id`). Count `present` and `late` as attended; exclude `excused` days from
the total (a school decision to confirm; keep it in one constant). The report shows the override if set,
otherwise the computed values; if no attendance exists, show "-" and let the teacher type the override.

**Teacher form (in `ges-results.tsx`).** After the score table add a "Report details" section: attendance
(auto-filled, editable), conduct, attitude, interest, class teacher's remarks, promotion decision (only the
valid choices for the learner's `ges_level`: JHS 3 offers Graduate instead of Promote; early years offer
Promote and Repeat), next term begins (pre-filled, editable), fees. **No head teacher field** (that is the
administrator's confirm step). Saving uses the same confirm-then-save pattern as the score sheet and calls
one new endpoint `POST /api/staff/results/ges/report`.

### Phase 3: One report assembler (single source of truth)

Create `src/lib/server/term-report.ts` with `getTermReport({supabase, schoolId, learnerId, termId})`
returning everything `TerminalReportCard` needs: school name, learner, registration number, class, term,
year, subject rows (class score, exam score, total, grade, remarks, subject position), grand total, class
position, attendance, conduct, attitude, interest, class teacher's remarks, headmaster remark and sign-off,
promotion text, next term begins, fees, report status. The teacher preview, the administrator view and the
portal all use it (the portal through the SQL function in Phase 5) so the three views cannot disagree.

**Positions are computed at read time and never stored**, from the assessment results of the same class and
term using `rankScores` (competition ranking; unmarked results omitted). Overall position ranks the sum of
subject totals among learners with at least one marked subject. Early-years classes have no positions.
Replace `bills={{}}` in `ges-results.tsx` with real data. The grading table printed on the card must read:
80 to 100 High Proficiency, 70 to 79 Proficient, 50 to 69 Approaching Proficient, 0 to 49 Emerging (the
A1 to F9 column may also be shown).

### Phase 4: Administrator report-card browser (closes G3)

On the existing Results page, for users with `report.read`, add a **Report cards** tab (follow the existing
tab and table components): filters (class, academic year, term, learner name search, status
draft/confirmed); a table with average, position, status; **View report card** (popup using the assembler);
**Print one**; **Print whole class** (one A4 page per learner); **Export class to CSV** (learner, each subject
total, grand total, average, position); **Confirm class** and **Unconfirm**. The class list shows only that
school's classes. Open the current `results-client.tsx` first; it changed recently.

### Phase 5: Student portal results (closes G2)

Build the real `/portal/home` and a results area **inside the existing portal layout and shell** (the same
look as sign-in and account; keep the print styles already in `home/page.tsx`).

- **Home:** learner name, class, class teacher's **name** (phone hidden unless a school setting enables it,
  default off), latest **confirmed** term card summary (average, position), recent notices (use the existing
  Notice Board portal route), upcoming events, their class's exam timetable.
- **My results:** filters (academic year, term), list of **confirmed** terms with average and position, a
  performance chart across terms, **view report card** (the exact `TerminalReportCard`), **Print (A4)**,
  **Download CSV**.
- **Data access** follows the existing portal pattern (learner resolved from the verified auth user via
  `learners.auth_user_id`, `portal_access_state = 'active'`, no school or learner id accepted from the
  request) but results are read through `SECURITY DEFINER` functions `portal_my_reports()` and
  `portal_my_report(term_id)` that return only `status = 'confirmed'` rows for that learner and compute class
  position inside the function **without returning any other learner's data**. Add
  `portal_my_events()` and `portal_my_exam_timetable()` limited to the learner's school and current class.
- A learner session must not open `/dashboard`; a staff session must not open `/portal`.

### Phase 6: Promotion (closes G8)

The teacher only **records a decision** (Phase 2); the class never changes on a teacher save. Administrator
action **Apply promotions** (Classes or Results page, available after the final term): lists learners whose
**confirmed** final-term report says promote, repeat or graduate; on confirm, for each "promote" learner end
the current placement and start one in the next class (next `sort_order` / `ges_level` in the same school)
through the **existing placement-change code path** so class history is kept; "graduate" uses the existing
status change; "repeat" does nothing. If the next class does not exist the row is flagged and skipped. One
audit event per batch. Idempotent: applying twice changes nothing the second time.

### Phase 7: Events and exams for learners and teachers (small)

Announcements are already done by the Notice Board; **build nothing for them**. Only ensure teachers can read
the school calendar and exam schedules for their classes, and learners through the functions in Phase 5, by
reusing `academic_events`, `exam_schedules` and `exam_timetable_slots`. No new events system.

### Phase 8: Custom framework (see Section 5)

Build the guided setup and the custom calculation engine described in Section 5, after the owner answers the
open question in 5.1.

### Phase 9: Tests and clean-up

Section 6 lists the required tests. Remove `reference files/` before merge (S5).

---

## 5. Custom framework: is the current setup convenient? (No) and what to build

### 5.1 Verdict on what exists, and one open question

The custom page now has Subjects, Classes, Assessment components and Grading bands, which is better than
before, but it is still configuration without an outcome: the weights are **shown for reference only**
(the page says changing weighting rules "requires an approved grading decision") and nothing reads them;
there is no class-to-subject mapping; a teacher still has to create each assessment by hand per subject; and
there is **no term total, no positions and no report card** in custom mode. Switching mode, creating a year,
and setting up each term are three separate places.

**Open question for the owner (the agent must ask before Phase 8):** the read-only weights are a deliberate
product rule. Is "approved grading decision" satisfied by an administrator with `school.manage` activating a
new framework version? This spec assumes **yes**: weights are editable only in a *draft* version and take
effect only when activated (5.6), never silently. If the owner says no, keep weights read-only and stop after
the calculator and report card.

### 5.2 What the administrator should experience

One guided page at `/dashboard/school/assessment`, shown as steps with a progress indicator, each saved as a
draft, ending in **Review and activate**. Reuse the existing page header, cards and form components.

1. **Start point:** **Start from the GES template (recommended)**, which copies GES subjects, the 50/50 split
   and bands into editable custom data, or **Start blank**.
2. **Classes and subjects:** a grid, rows = classes, columns = subjects; tick which class takes which subject,
   compulsory or optional, and "copy this class's subjects to…". Needs `class_subjects(school_id, class_id,
   subject_id, is_compulsory)` (composite FKs). The existing Subjects/Classes sections feed it.
3. **Score components and weights:** rows of component name, **maximum score**, **weight %** (example: Class
   Test 20, Group Work 10, Exam 70), a running **sum that must equal 100%**, presets (50/50, 40/60, 30/70), and
   a **live example** ("15/20, 8/10, 52/70 gives 74.9, Proficient").
4. **Grading bands and remarks:** editable table of lower bound, grade label, remark. Presets: GES A1 to F9,
   the four GES proficiency bands, A to F. Validation: starts at 0, no gaps or overlaps, reaches 100.
5. **Report card options:** show class position, subject positions, remarks, attendance, fees; signature
   labels; "show teacher phone to learners". (Sign-off mode already lives in school settings; link to it.)
6. **Review and activate:** a checklist that must all pass: weights sum to 100, bands valid, every active
   class has at least one subject, an academic year with terms exists. Teachers use nothing until activation.
   After activation the framework is read-only for any term that already has a confirmed report; changes make
   a **new version** that applies to future terms only.

### 5.3 Data model (custom mode)

- Extend `assessment_components` (already has composite unique key and RLS under `academic.manage`) with
  `max_score numeric not null default 100 check (max_score > 0)` and `sort_order integer`.
- Add `class_subjects` (above) and a `school_report_settings` row per school for step 5.
- Add `framework_versions(school_id, version, status draft|active|retired, config jsonb, activated_at,
  activated_by)`; exactly one active version per school (partial unique index).
- Link a custom mark to its component: nullable `assessments.component_id` and a unique key
  `(school_id, class_id, subject_id, term_id, component_id)` for custom term sheets. The mark stays in
  `assessment_results.score`.

### 5.4 Custom calculation (same shape as GES)

For a learner and subject in a term: `contribution = score / max_score * weight` for each active component;
**subject total = sum of contributions** (0 to 100, one decimal). As in GES the total is **null until every
component is marked**. Grade and remark come from the active bands. Subject positions, overall position and
grand total reuse `rankScores`. Put the engine in `src/lib/school/custom-calculator.ts` (pure, unit tested,
same style as `ges-calculator.ts`). `assessment_mode` selects which calculator the server uses.

### 5.5 Custom entry sheet and report card

The teacher's sheet is the **same screen as GES**: rows = learners of the teacher's class, columns = the
components of each subject, live totals, grade, remark, positions, then the same "Report details" section. The
report uses the same `TerminalReportCard` with column headings generated from the school's components (for
example "Class Test 20%"). The teacher no longer creates assessments by hand; the server creates the component
assessments for the class and term on first use, exactly as `submitGesScores` does for GES subjects.

### 5.6 Freezing history

When an administrator **confirms** a report card, store `framework` and `framework_snapshot` (components,
weights, bands, subject list, report options) on it. A confirmed report is **always rendered from its
snapshot**, so editing the framework or switching mode can never change a past report card.

---

## 6. Required tests (database and API level, using two schools)

Fixtures: **School A** and **School B**, each with an administrator, two teachers (one per class), two classes
and two learners with portal accounts. Each item needs an automated test that fails if the rule breaks.

- Admin of A cannot read, write or confirm anything of B (report cards, results, classes, terms, notices).
- **A `report_cards` row with `school_id = A` and a learner, class or term of B is rejected by the database
  itself** (the composite foreign keys), not only by the API.
- Teacher of A class 1 cannot read or write class 2 of A, nor anything of B, by any endpoint or table; a user
  with only `assessment.read` cannot read report cards of classes they are not assigned to.
- Sending a B `classId`, `termId` or `learnerId` from an A session returns nothing and leaks nothing.
- A teacher cannot change `status`, `headmaster_remark`, signature or sign-off columns; `save_report_details`
  refuses a confirmed report and a learner outside the teacher's class.
- A learner reads only their own **confirmed** report; a draft returns nothing; another learner's report
  returns nothing; the response contains no other learner's name, id or marks even though the position was
  computed from them.
- A learner cannot read any table directly. A learner session cannot open `/dashboard`; a staff session
  cannot open `/portal`.
- Scores outside 0 to 50 are rejected by the API and the database trigger; custom weights that do not sum to
  100 cannot be activated.
- Positions: `[100, 90, 90, 80]` ranks `1, 2, 2, 4`; unmarked results get no position; positions stay correct
  after a later learner is saved.
- Switching GES and custom keeps both sets of results; a confirmed report is unchanged after a framework edit.
- `provision_ges_classes` is idempotent and does not touch existing classes.
- Applying promotions twice changes nothing the second time; class history is preserved.
- Attendance on the report equals the attendance module's counts for that term.
- `/api/staff/reports/confirm` no longer accepts a learner id in the query string.

---

## 7. Acceptance checklist (the agent must demonstrate each)

1. Admin picks **GES**: classes Crèche to JHS 3 exist, the year creates its three terms automatically, the
   GES settings are not editable.
2. A teacher with one class sees only that class's active learners, enters scores for every subject, sees live
   totals, grades, remarks and positions, fills the report details, and cannot touch the headmaster fields.
3. The administrator confirms the class (headmaster remark and stamp/signature); a learner then signs in at
   `/portal`, sees only their own confirmed report card exactly as previewed, prints it (A4) and downloads CSV.
4. The administrator opens any report card of their school, prints one or the whole class, exports CSV,
   unconfirms, and applies promotions at year end.
5. Switching to **custom**: the guided setup produces a working framework; a teacher enters component scores;
   the same report card renders with the school's components and bands.
6. All tests in Section 6 pass, plus `npm run typecheck`, `npm run lint`, `npm test`.

---

## 8. Decisions made in this specification (the owner may change them)

1. **The existing headmaster confirmation is the publish step.** No separate publish flag (YAW had none); a
   "Confirm whole class" action keeps the administrator's workload small.
2. **Attendance** is computed from the attendance module; the teacher can override; excused absences are
   excluded from the total (to be confirmed).
3. **Promotion** is recorded by the teacher and **applied by the administrator** at year end.
4. **Head teacher's remark and signature** are written only through the existing confirm flow.
5. **Fees** follow the existing `report_cards` columns (arrears, next-term fee, total balance).
6. **Teacher phone** is hidden from learners by default.
7. **Class-teacher model** is kept: a teacher assigned to a class enters all its subjects.
8. **Custom weights** become editable only in a draft framework version activated by `school.manage`
   (needs the owner's answer to the open question in 5.1).
