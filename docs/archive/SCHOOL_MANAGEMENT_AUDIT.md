> HISTORICAL DOCUMENT (2026-11-24). It describes the project as it was then and is NOT the current plan or specification. Do not follow its instructions. See docs/README.md for the current documents.

# Full Project Audit — School Management Platform

Audit date: 2026-11-24  
Repository: `C:\PROJECTS\school-management-platform`  
Branch: `phase-2-admin`  
Audit scope: read-only fact gathering plus creation of this report file. No application code was modified.

---

## 1. Project Overview and Current Branch / Git Status

### 1.1 Purpose

The application is a multi-tenant school management platform intended initially for community schools in Ghana. It is a web-first Next.js application backed by Supabase/PostgreSQL. Schools share one application deployment and one Supabase project initially, but each school operates in an isolated logical workspace through Row Level Security, permission-gated server routes, and school-scoped data.

The product covers administration, enrolment, classes, staff, subjects, academic years/terms, attendance, assessments, results, grading, academics/events, data import/export, and a student portal. Several larger modules are intentionally pending or deferred.

### 1.2 Git status

- Current branch: `phase-2-admin`
- Working tree at audit time was not completely clean:
  - ` D docs/ROLES.docx` — `docs/ROLES.docx` is deleted in the working tree (not staged).
  - ` M docs/ROLES_PENDING.md` — pending-feature list was modified locally (not staged).
- Recent commits:
  - `cba905f` — Record live application of migration repairs
  - `ecfad26` — Integrate role feature work and repair migrations
  - `e066063` — Resolve stale feature labels in navigation and landing page
  - `d0bb6e9` — Clarify school code validation message on signup
  - `ffe586d` — Fix: auto-confirm email in school signup
  - `3186eae` — Feature: email verification in school signup
  - `f08e68b` — Feature: functional school signup page
  - `d82dc5e` — Phase 6: add consistent not-found page
- Earlier history includes Phase 0 through Phase 6 work, student portal/report cards, GES assessment work, academics, attendance, assessments, data exchange, and school signup.
- Tracked files: 299.
- This audit adds one new untracked file: `SCHOOL_MANAGEMENT_AUDIT.md`.

### 1.3 Stack and tooling

From `package.json`:

- Next.js: `16.4.6`
- React / React DOM: `19.3.0`
- Supabase SSR: `^0.12.7`
- Supabase JS: `^2.117.3`
- TypeScript: `^5`
- Vitest: `^4.1.11`
- ESLint: `^9`
- ESLint config Next: `16.4.6`
- Prettier: `^3.9.10`
- PGlite (test database): `^0.5.8`

Scripts:

- `dev`, `build`, `start`
- `lint`, `typecheck`, `test`, `test:watch`
- `seed:demo`, `format`, `format:check`

---

## 2. Database Schema and Migrations

### 2.1 Migration files in application order

All files are in `supabase/migrations`. The local database test harness applies them in filename sort order.

1. `20261011000001_enrolment_foundation.sql`
2. `20261011000002_portal_signup_guard.sql`
3. `20261012000003_staff_auth_roles.sql`
4. `20261015000004_staff_invitations.sql`
5. `20261016000005_phase3_administration.sql`
6. `20261017000006_phase4_attendance.sql`
7. `20261017000007_phase4_attendance_scope.sql`
8. `20261017000008_phase4_attendance_fixture_cleanup.sql`
9. `20261018000009_phase4_assessments.sql`
10. `20261018000010_phase5_data_exchange.sql`
11. `20261101000011_assessment_mode.sql`
12. `20261104000012_ges_assessment_results.sql`
13. `20261104000013_school_profile_and_storage.sql`
14. `20261105000014_academics_foundation.sql`
15. `20261106000015_subject_compulsory_flag.sql`
16. `20261106000016_assessment_components.sql`
17. `20261122000017_subject_compulsory_restore.sql`

### 2.2 Migration repair history

- Migration 15 adds `subjects.is_compulsory` and then drops it in the same file. That made the column absent on every environment that applied it.
- Migration 17 is a forward-only repair that restores `subjects.is_compulsory boolean not null default true`. It was added instead of editing already-applied migration 15.
- Migration 16 was repaired in place because its original SQL was invalid and could never have been applied. The repaired version creates `assessment_components`, enables RLS, adds four policies, grants, and an updated-at trigger.
- Both repaired migrations were applied live to `school-management-dev` and recorded in `supabase_migrations.schema_migrations`.

### 2.3 Tables

The migrations define 22 application tables:

- `schools`
- `school_members`
- `role_permissions`
- `learners`
- `learner_class_placements`
- `classes`
- `subjects`
- `staff_invitations`
- `audit_events`
- `academic_years`
- `terms`
- `staff_assignments`
- `attendance_sessions`
- `attendance_records`
- `assessments`
- `assessment_results`
- `grade_bands`
- `learner_portal_credentials`
- `academic_events`
- `exam_schedules`
- `exam_timetable_slots`
- `assessment_components`

### 2.4 Key schema characteristics

- Tenant root: `schools`.
- Membership: `school_members` links users to schools with role and status.
- Permission catalogue: `role_permissions` stores role-to-permission grants.
- Learners and placements are school-scoped and use composite foreign keys to prevent cross-school placement.
- Attendance uses sessions and records, with class/date/subject uniqueness.
- Assessments use assessments and results, with a trigger enforcing score ceilings.
- GES mode adds `assessments.framework`, plus `class_score`, `exam_score`, and generated `total_score` on results.
- Academics adds years, terms, events, exam schedules, and timetable slots.
- Assessment components are school-defined and permission-gated.
- Audit events record changes.

### 2.5 RLS and isolation model

- RLS is enabled on protected school data.
- Policies are permission-gated through `has_school_permission`.
- Writes for enrolment, administration, attendance, assessments, and academics generally run on the caller's session client so RLS remains the enforcement boundary.
- Service-role access is server-only.
- Cross-school IDs are generally returned as `404` or rejected by composite foreign keys, avoiding existence probing.
- Many records are retired by deactivation (`is_active`, status changes) rather than deleted.
- Attendance has no delete path for authenticated users; only `service_role` has delete.
- Assessment results have no delete path.

### 2.6 Permissions

Permission keys found in migrations:

- `academic.manage`, `academic.read`
- `assessment.manage`, `assessment.read`
- `assignment.manage`, `assignment.read`
- `attendance.correct`, `attendance.read`, `attendance.record`, `attendance.report`
- `audit.read`
- `class.manage`, `class.read`
- `grade.manage`, `grade.read`
- `learner.create`, `learner.export`, `learner.import`, `learner.read`, `learner.update`
- `member.manage`
- `report.export`, `report.read`
- `result.read`, `result.record`
- `school.manage`
- `subject.manage`, `subject.read`

Roles used in the code and migrations include `school_administrator` and `teacher`. Administrators hold most permissions; teachers hold a deliberately narrow set for attendance, assessments, and results.

### 2.7 Storage

- Bucket referenced by code and schema comments: `school-assets`.
- Used for school logo uploads.
- School profile stores `logo_url` as a public URL from that bucket.
- The bucket itself is not created by a migration in this repository; it is referenced as an existing Supabase Storage bucket.

---

## 3. Backend APIs and Server Logic

### 3.1 API route inventory

There are 59 route handler files under `src/app/api`.

Staff/auth/public/admin routes:

- `admin/create-school`
- `admin/portal-credentials`
- `admin/provision-school`
- `portal/activate`
- `portal/sign-in`
- `signup`
- `staff/academic-events` and `update`
- `staff/academics/status`
- `staff/academic-years` and `update`
- `staff/assessment-components`
- `staff/assessments` and `update`
- `staff/assignments` and `delete`
- `staff/attendance/options`, `register`, `report`, `sessions`
- `staff/audit`
- `staff/classes` and `update`
- `staff/context`
- `staff/exam-schedules` and `update`
- `staff/exam-timetable-slots` and `update`
- `staff/export`
- `staff/grade-bands` and `update`
- `staff/import/learners`
- `staff/invitations`, `accept`, `preview`, `revoke`
- `staff/invite`
- `staff/learners`, `detail`, `placement`, `status`, `update`
- `staff/me`
- `staff/members` and `status`
- `staff/reports/academic`
- `staff/results` and `results/ges`
- `staff/school`, `school/assessment-mode`, `school/update`
- `staff/sign-in`, `sign-out`
- `staff/subjects` and `update`
- `staff/terms` and `update`

### 3.2 Server logic areas

Key server/helper areas:

- `src/lib/server/school-access.ts` — session, active membership, and permission resolution.
- `src/lib/server/enrolment.ts` — learner registration and placement.
- `src/lib/server/audit.ts` — audit viewer support.
- `src/lib/server/dashboard-overview.ts` — administrator overview loader.
- `src/lib/enrolment/requests.ts` — enrolment validation.
- `src/lib/administration/requests.ts` — administration validation.
- `src/lib/academics/requests.ts`, `ges-requests.ts` — academics and GES validation.
- `src/lib/attendance/requests.ts` — attendance validation.
- `src/lib/dataexchange/csv.ts` — CSV parsing/serialization and safety.
- `src/lib/staff/*` — invitations, roles, membership.
- `src/lib/school/ges-calculator.ts` — GES 50/50 calculation engine.
- `src/lib/domain/*` — identifiers, usernames, activation, display helpers.
- `src/lib/portal/*` — portal requests and rate limiting.
- `src/lib/supabase/*` — environment and client handling.

### 3.3 Authorization and tenant isolation

- Staff context is loaded server-side.
- Permission checks use the permission catalogue, not only role names.
- RLS remains the database-level boundary.
- School identity comes from the caller's active membership, not untrusted client input.
- Service-role credentials are server-only.
- Data exports require distinct export permissions and are audited.
- Learner detail is returned one learner at a time; sensitive fields are not included in list responses.

### 3.4 Closed-period and state locks

- Attendance correction windows are enforced in server code: teachers can edit same-day registers; administrators can correct earlier ones.
- Assessments cannot be dated in the future.
- Results are records, not deletable state.
- Classes, subjects, and assessments are retired by deactivation rather than deleted.
- Learners are deactivated rather than deleted.
- Grade bands cannot be inserted in a way that splits an existing percentage range.

### 3.5 Calculation and grading logic

- Custom framework:
  - School-defined grade bands.
  - Unweighted arithmetic mean for class summaries.
  - School with no bands sees percentages only.
- GES framework:
  - `ges_standard` or `custom` assessment mode on `schools`.
  - GES assessments store class score and exam score, with generated total.
  - GES calculator handles 50/50 weighting and rankings.
  - Terminal report card path for GES schools.
- Attendance:
  - Statuses: present, absent, late, excused.
  - Sessions keyed by class, date, and optional subject.
  - Academic year/term derived from date when available.
- Academic summaries remain limited; weighting and richer reporting are unresolved or pending.

---

## 4. Frontend Pages, Components and Navigation

### 4.1 Routes

Public and auth routes:

- `/`
- `/sign-in`
- `/signup`
- `/join`
- `/owner`
- `/portal/sign-in`
- `/portal/activate`
- `/portal/home`

Dashboard routes:

- `/dashboard`
- `/dashboard/academics`
- `/dashboard/attendance`
- `/dashboard/classes`
- `/dashboard/data`
- `/dashboard/events`
- `/dashboard/invitations`
- `/dashboard/learners`
- `/dashboard/results`
- `/dashboard/school`
- `/dashboard/school/assessment`
- `/dashboard/staff`

### 4.2 Sidebar navigation

Implemented navigation items:

- Dashboard
- Students
- Classes
- Staff
- Attendance
- Results
- Grading
- Academics
- Examinations
- Events
- Import / export
- Invitations
- Settings

Coming soon:

- Accounts
- Communication
- Security

The sidebar is permission-aware and collapsible, with mobile open/close behavior.

### 4.3 Main UI areas

- Dashboard overview with bounded metrics.
- Learners: list, search, detail, correction, status, placement, printable list.
- Classes: create, rename, activate/deactivate, list active/inactive.
- Staff: members, assignments, status changes, audit/access views.
- Attendance: class/date/subject register, correction, reports.
- Results: custom assessment and mark sheet; GES 50/50 sheet and terminal report card.
- Grading: school-defined grade bands on settings/assessment pages.
- Academics: academic years, terms, events, exam schedules, timetable slots.
- School settings: profile, calendar, assessment mode, subjects, grade bands.
- Data: CSV import and export.
- Invitations: create, preview, revoke, accept.
- Events: academic events page.
- Portal: sign-in, activation, home with attendance summary and published results.

### 4.4 Leftover, unused, or duplicate areas

Observed from lint and code:

- Many client components accept sidebar props that are unused (`Link`, `roleLabel`, `email`, `role`, `schoolName`, sign-out handlers). These are warnings, not errors.
- `reference files/` contains old JavaScript reference implementations and is linted, producing warnings.
- Some UI sections are still placeholders or partial: school-wide analytics, teacher self-service, student portal depth, parent access, communications, accounts, security.
- GES calculation routing is implemented, but documentation previously flagged completion/verification concerns; current code and build pass.
- Some report-card and academic summary features are partial.

### 4.5 Responsive/accessibility observations

- Semantic page structure with `<main id="main">` and one `<h1>` per dashboard page.
- Sidebar has mobile toggle, backdrop, collapse state, and ARIA labels.
- Forms use native inputs and date/time pickers.
- GES disclosure uses native `<details>` elements.
- `img` is used for logo preview instead of `next/image`, producing a lint warning.
- No visual/browser QA was performed in this audit; responsive claims are based on source inspection only.

---

## 5. Plans, Docs, TODOs and Pending / Deferred Items

### 5.1 Documentation inventory

Key documents:

- `README.md` (root, if present)
- `AGENTS.md`
- `AGENT_WORKFLOW.md`
- `AUTOMATION_WORKFLOW.md`
- `docs/PRD.md`
- `docs/FEATURE_SPECIFICATIONS.md`
- `docs/SYSTEM_ARCHITECTURE.md`
- `docs/DATABASE_DOCUMENTATION.md`
- `docs/API_DOCUMENTATION.md`
- `docs/SECURITY_AND_PRIVACY.md`
- `docs/UI_UX_DOCUMENTATION.md`
- `docs/DEPLOYMENT_AND_OPERATIONS.md`
- `docs/ROADMAP_AND_TESTING.md`
- `docs/PHASE0_RISK_REGISTER.md`
- `docs/ENROLMENT_PERMISSION_MODEL.md`
- `docs/DECISIONS.md`
- `docs/ROLES_IMPLEMENTED.md`
- `docs/ROLES_PENDING.md`
- `docs/ASSESSMENT_FRAMEWORK_SPEC.md`
- `docs/AUTONOMOUS_SESSION_REPORT.md`
- `docs/GO_LIVE_CHECKLIST.md`
- `docs/PRODUCTION_READINESS.md`
- `supabase/README.md`

### 5.2 Confirmed decisions

`docs/DECISIONS.md` records decisions D-001 through D-034. Major confirmed decisions include:

- D-001 to D-010: target market, shared codebase/deployment/database, independent workspaces, future dedicated infrastructure, web-first, low-connectivity, incremental implementation, security/privacy.
- D-012/D-015: Supabase backend direction.
- D-014: no paid SMS provider assumption.
- D-016: WCAG 2.2 AA target.
- D-017: no multi-school membership in first release.
- D-018: Phase 2 workflow is student enrolment with class placement.
- D-019/D-020: enrolment field, identifier, account, and student sign-in model.
- D-021: teacher has no permissions initially; administrator-only access.
- D-022/D-023: registration numbers and audit/deactivation rules.
- D-024 to D-034: staff invitations, enrolment, administration, attendance, assessments, data exchange, dual assessment framework, GES results.

### 5.3 Deferred or decision-dependent items

From `ROLES_PENDING.md` and decisions:

- Enrolment by year group (classes have no year-group field).
- Pending administrative tasks.
- Compare academic performance across classes.
- Photographs, multiple guardians, health/emergency details.
- Parent/guardian access (deferred under D-021).
- Link parents to children.
- Communication/announcements modules.
- Accounts, fees, payroll, library, transport, inventory, health, discipline modules.
- Teacher attendance, staff attendance, early departures.
- Attendance percentages and absenteeism thresholds (formula decisions required).
- Result approval/rejection and locking (product decision required).
- Weighting under D-031.
- Student portal depth: timetable, upcoming lessons/exams, assignments, homework, materials, syllabus, reports, change password, account recovery.
- Backups/restore, 2FA, IP restrictions, security settings, suspicious activity detection, session revocation.
- PDF/Excel export and column selection.
- Offline functionality (explicitly not default; requires approved scope).

### 5.4 Implemented vs pending

- `docs/ROLES_IMPLEMENTED.md` (184 lines) lists completed features.
- `docs/ROLES_PENDING.md` (364 lines) lists remaining work:
  - 222 `Not built`
  - 57 `Partial`
  - 9 `Not verified`
- The pending file is a feature-coverage audit against `ROLES.docx`, not a list of failed work. Many items are large future modules or require decisions/providers.

### 5.5 Documentation inconsistencies and ambiguities

- Some documents are still labeled initial/proposed while later sections describe implemented systems.
- `docs/GO_LIVE_CHECKLIST.md` may be stale: it references older environment variable names and a platform-owner console not available in code.
- D-031 and D-032 were made autonomously and are flagged for owner confirmation.
- D-033 contains an "Exception to AGENTS.md section 3 for UI phases only" stating multi-tenant security controls are suspended for in-progress UI workflows, while also saying data isolation and RLS remain enforced server-side. This wording is ambiguous and should be clarified.
- D-033 also says the calculation-routing portion still requires completion, while D-034 records GES calculation/report-card integration as implemented. These statements need reconciliation.
- `docs/ROLES.docx` is deleted in the working tree, while `ROLES_PENDING.md` was locally edited. These changes are not committed.
- The pending doc's final "Features explicitly not needed or ruled out" section was removed in the local modification.

### 5.6 TODO/search notes

No exhaustive TODO list was generated, but the codebase contains intentional placeholders and "coming soon" navigation entries. Important deferred areas are documented in `ROLES_PENDING.md` and decisions rather than scattered code TODOs.

---

## 6. Test and Build Health

### 6.1 Current verification performed for this audit

- `npm run typecheck` — passed.
- `npm run lint` — passed with 0 errors and 63 warnings.
- `npm test` — passed: 26 test files, 420 tests.
- `npm run build` — passed: Next.js production build completed successfully.

### 6.2 Test inventory

Unit tests under `src` (21 files):

- `lib/dates.test.ts`
- `lib/academics/ges-requests.test.ts`
- `lib/academics/requests.test.ts`
- `lib/administration/requests.test.ts`
- `lib/attendance/requests.test.ts`
- `lib/dataexchange/csv.test.ts`
- `lib/domain/activation.test.ts`
- `lib/domain/display.test.ts`
- `lib/domain/identifiers.test.ts`
- `lib/domain/username.test.ts`
- `lib/enrolment/requests.test.ts`
- `lib/portal/rate-limit.test.ts`
- `lib/portal/requests.test.ts`
- `lib/school/ges-calculator.test.ts`
- `lib/server/credentials.test.ts`
- `lib/staff/invitation-status.test.ts`
- `lib/staff/invitations.test.ts`
- `lib/staff/membership.test.ts`
- `lib/staff/requests.test.ts`
- `lib/staff/roles.test.ts`
- `lib/supabase/env.test.ts`

Database tests under `tests/database` (5 files):

- `administration.test.ts`
- `assessments.test.ts`
- `attendance.test.ts`
- `dataexchange.test.ts`
- `enrolment-foundation.test.ts`

Live tests under `tests/live` (15 files):

- `01-auth-mechanics.mjs`
- `02-seed.mjs`
- `03-portal-flow.mjs`
- `04-rls-isolation.mjs`
- `05-signup-guard.mjs`
- `06-refresh-session.mjs`
- `07-concurrent-refresh.mjs`
- `08-no-secrets-in-bundle.mjs`
- `09-staff-auth.mjs`
- `10-staff-dashboard.mjs`
- `11-enrolment.mjs`
- `12-administration.mjs`
- `13-administration-settings.mjs`
- `14-attendance.mjs`
- `15-results.mjs`

### 6.3 Lint warnings

Lint reports 63 warnings, 0 errors. Most warnings are unused variables/imports in dashboard client components and the `reference files/` directory. There are also `no-img-element` and `no-location-assign-relative-destination` warnings. These do not block the build.

### 6.4 Known test/environment limitations

- Live tests require a configured dev Supabase project and environment variables.
- Live migration application previously failed with HTTP 401 when using a service-role key; it now succeeds with a scoped Management API token.
- Authenticated browser QA was not performed because no staff test session was available.
- Live import/export endpoints are not covered by a live suite.
- Some database tests boot PGlite and take longer than unit tests.

---

## 7. Open Questions and Ambiguities

1. **D-033 wording:** The statement that multi-tenant security controls are suspended for in-progress UI workflows conflicts with the project's fundamental isolation requirement and should be clarified or removed.
2. **D-033/D-034 status:** D-033 says GES calculation routing still needs completion, while D-034 records it as implemented. The actual code has GES calculator, GES result route, and terminal report card, and the build passes, but the documentation should be reconciled.
3. **D-031 and D-032:** Autonomous decisions on school-defined grading and bulk import/export still require owner confirmation.
4. **Grading rules:** Weighting, position/rank in custom mode, class/exam weighting, term-grouped summaries, and moderation workflows are unresolved.
5. **Attendance rules:** Attendance percentage formula, absenteeism thresholds, teacher/staff attendance, early departures, and timezone handling are unresolved.
6. **Result workflow:** Approval/rejection, locking, publishing, and correction workflows are unresolved.
7. **Student portal:** The portal has sign-in, activation, and home, but timetable, homework, materials, syllabus, assignments, and account recovery are not implemented.
8. **Parent/guardian access:** Deferred under D-021 and requires a privacy/access decision.
9. **Communications:** No announcements, messaging, or notification provider is implemented.
10. **Large modules:** Fees, payroll, library, transport, inventory, health, discipline, admissions, and accounts are not implemented.
11. **Storage bucket:** `school-assets` is referenced in code but not created by a migration in this repository; operational setup must be documented/verified.
12. **Uncommitted changes:** `docs/ROLES.docx` is deleted and `docs/ROLES_PENDING.md` is modified. Their intended disposition should be confirmed.

---

## Summary

The application is a substantial, tested, multi-tenant school management platform with implemented administration, enrolment, attendance, assessments, results, grading, academics, data exchange, events, invitations, and a basic student portal. The database has 22 application tables, 17 migrations, extensive RLS policies, and a permission catalogue. Typecheck passes, lint passes with 63 warnings, all 420 automated tests pass, and the production build passes. Remaining work is concentrated in pending/deferred modules and decision-dependent workflows, not in the core implemented slices.
