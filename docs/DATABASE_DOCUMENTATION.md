# Database Documentation

**Project:** School Management Platform\
**Document status:** Initial functional requirements\
**Version:** 1.2

## 1. Purpose

This document defines the database design principles, tenant-isolation requirements, data integrity rules, and migration standards for the school management platform.

It describes the required logical model. It does **not** declare a finalized database schema. The implementation agent must validate the proposed entities and relationships against the PRD, feature specifications, system architecture, and security requirements before creating migrations.

## 2. Database Technology

The proposed database is PostgreSQL through Supabase.

Before implementation, verify the supported PostgreSQL version, Supabase capabilities, and current platform limitations.

The database is the authoritative source for persistent application data. Client-side state and cached data must never override database authorization or integrity rules.

## 3. Multi-Tenant Data Model

The platform will initially use one shared production database for multiple schools.

Each school must have an isolated logical workspace. Users must only access school records permitted by their active membership and role.

### 3.1 Core logical entities

The following entities are candidates for the initial model. They must be refined during schema design.

- **Schools:** school identity, status, contact information, and school-level configuration.
- **User profiles:** application-level user information associated with an authenticated identity.
- **School memberships:** relationship between users and schools, including membership status and school-specific roles.
- **Academic years:** academic periods configured by each school.
- **Terms:** terms belonging to the appropriate academic year and school.
- **Classes:** school-defined class groups, with appropriate academic-year relationships.
- **Subjects:** subjects configured for the school's curriculum.
- **Class enrollments:** relationships between learners and classes.
- **Staff assignments:** relationships between staff, classes, subjects, or other responsibilities.
- **Learner records:** learner-specific information that the platform is authorized to store.
- **Attendance records:** learner attendance by date, class, and applicable session.
- **Assessment records:** assessment definitions, results, and relevant academic periods.
- **Fees and payment records:** financial obligations and transactions, if included in the enabled modules.
- **Announcements and notifications:** school-scoped communication records.
- **Audit events:** security-relevant and administrative activity records.
- **File metadata:** references to uploaded documents, including ownership and storage location.

Not every entity must be implemented in the first release. Follow the approved roadmap and build only what is needed for the selected end-to-end workflow.

Implemented so far: **schools**, **school memberships**, **academic years**, **terms**, **classes**, **subjects**, **class enrollments** (placements), **staff assignments**, **learner records**, **attendance sessions and records**, **grade bands**, **assessments and results**, the learner portal account/credential stores, **role permissions** and **audit events** (migrations `20261011000001`–`20261015000004`, plus `20261016000005` for academic years, terms, subjects and staff assignments, `20261017000006`–`0008` for attendance, and `20261018000009`–`00010` for assessments, results and data exchange — D-028 to D-032; the last two are **applied and recorded (2026-10-31)**).

The Notice Board adds **notices** and **notice audience classes** in migration `20261129000002`. A notice belongs to one school and stores its category, title, description, optional image/PDF attachment, publication date, status and audience. Category constraints keep News free of event fields and priority escalation, allow optional dates/venue on Announcements, and require dates and a venue on Events. Selected-class audiences are stored as school-scoped rows with composite foreign keys back to the notice and the class. `notice.manage` is administrator-only; `notice.read` is granted to administrators and teachers. Students receive no staff permission and are matched through their verified learner identity and current class placement.

Assessment framework selection uses two columns on **schools**: `assessment_mode` stores the active framework and keeps its safe `ges_standard` default for result calculations, while nullable `assessment_mode_selected_at` records when an administrator first chose a framework explicitly. Migration `20261209000002_assessment_mode_selection.sql` adds the timestamp. A null timestamp means no choice has been made, so neither setting is selected and the dashboard setup prompt remains visible; `assessment_mode` alone cannot make that distinction because it is always populated.

## 4. Tenant Ownership and Isolation

### 4.1 Ownership requirements

Every school-owned record must have a clearly defined school ownership path.

For most tenant-owned tables, prefer an explicit, non-null `school_id` where it improves authorization clarity, query safety, indexing, and auditability.

Where ownership is inherited through a parent relationship, document how the database enforces the relationship and how authorization determines the owning school.

### 4.2 Cross-school integrity

The database must prevent relationships between records belonging to different schools.

For example, a class enrollment must not connect a learner from School A to a class from School B.

Use appropriate foreign keys and, where needed, composite unique constraints and composite foreign keys to enforce tenant-consistent relationships.

Application-level checks alone are insufficient for critical tenant-isolation guarantees.

### 4.3 School membership

A user's membership in one school does not grant membership in another school.

Membership must be represented explicitly. A user may belong to multiple schools only if the product supports that arrangement and each school is independently authorized.

Membership status and role must be checked when granting access. Revoked, suspended, or inactive memberships must not continue to authorize access.

Migration `20261129000010_school_owner.sql` records the school's owner in `schools.owner_user_id` and represents that account with an active `school_owner` membership (D-037). The role inherits every `school_administrator` permission and adds `ownership.manage`. RLS and a trigger prevent authenticated clients from reassigning ownership or changing the owner membership's status, role or existence. Trusted server provisioning remains the only write path for creating ownership.

### 4.4 School selection

A school ID submitted by a browser or mobile client is untrusted input.

The server must validate the authenticated user's membership and permission for the requested school. Database policies must independently enforce applicable access restrictions.

## 5. Authentication and Database Authorization

Use Supabase Auth for authentication if the proposed stack is confirmed.

Authentication establishes identity; it does not automatically establish school membership or permission to access a record.

### 5.1 Row-Level Security

Enable PostgreSQL Row-Level Security (RLS) on all exposed tables containing private or tenant-owned data.

For each table, define and test policies for the operations that are actually required:

- `SELECT`
- `INSERT`
- `UPDATE`
- `DELETE`

Policies must enforce school ownership, membership status, role permissions, and record-specific constraints where applicable.

Do not enable broad policies merely to make the frontend work.

Tables used only by trusted server-side processes must still have deliberate access controls and must not become publicly accessible through an exposed API.

### 5.2 Service-role credentials

Supabase service-role credentials can bypass ordinary RLS protections. They must never be placed in browser code, mobile bundles, public environment variables, or client-accessible responses.

Use elevated database access only in trusted server-side environments. Validate identity, membership, and authorization explicitly before executing privileged operations.

### 5.3 Database functions

Database functions that read or modify sensitive data must have deliberate execution permissions and a reviewed security model.

Where a function uses elevated privileges, validate inputs, restrict execution grants, and ensure it cannot be used to bypass school isolation.

`public.can_read_notice(uuid)` is a `SECURITY DEFINER` visibility helper used by the notices select policy. It accepts only a notice id, derives identity from `auth.uid()`, checks publication status and date, and applies audience rules using the caller's school membership or active learner placement. Execution is granted only to `authenticated`; audience rows remain directly readable only by administrators, so the helper does not widen access to selected-class metadata.

## 6. Data Integrity

Use database constraints rather than relying exclusively on frontend validation.

Where appropriate, implement:

- Primary keys.
- Foreign keys.
- `NOT NULL` constraints.
- Unique constraints.
- Check constraints.
- Appropriate numeric precision for financial values.
- Valid date and time relationships.
- Tenant-consistent relationships.
- Unique constraints preventing duplicate records where duplicates are invalid.

**Implemented for the enrolment slice (D-028).** The rules the new writes depend on are database constraints, not only application checks: `classes_school_name_key` makes a class name unique **per school** and is exact-match, so it also covers deactivated classes (the application additionally rejects a name differing only in case); `learners_school_registration_key` and `learners_school_username_key` make the registration number and username unique per school; the partial unique index `placements_one_current_per_learner` permits at most one open placement per learner while allowing any number of ended ones; the composite foreign keys `placements_learner_school_fkey` and `placements_class_school_fkey` keep a placement, its learner and its class in one school; and `learners.status` is constrained to `active`/`inactive`. A class is retired by deactivation: `learner_class_placements` references `classes` `ON DELETE RESTRICT`, so a class any learner was placed in cannot be deleted.

**Implemented for the Phase 3 administration slice (D-029).** The four remaining Phase 3 areas add database-enforced rules: `academic_years_school_name_key` makes a year label unique per school and the partial unique index `academic_years_one_current_idx` permits at most one current (`is_current`) year per school; `terms_school_year_name_key` makes a term label unique within its year; `subjects_school_name_key` makes a subject name unique per school; the composite foreign keys `terms_year_school_fkey`, `staff_assignments_member_school_fkey`, `staff_assignments_class_school_fkey` and `staff_assignments_subject_school_fkey` keep a term, its year, and an assignment's member, class and subject in one school; `staff_assignments_target_check` requires at least one of class/subject; `academic_years_period_check` and `terms_period_check` reject an end before the start; and the unique index `staff_assignments_unique_idx` (with `coalesce` over the nullable subject) rejects a duplicate assignment. A subject is retired by deactivation (`is_active`), never deleted, and a membership status change is the constraint-checked `active`/`suspended`/`revoked` state — never a hard delete.

**Implemented for the attendance slice (D-030).** `attendance_sessions_one_per_class_date_subject_idx` permits one register per class, date and subject, normalising the nullable `subject_id` with `coalesce`; `attendance_records_one_per_learner` permits one status per learner per register; `attendance_records_status_check` restricts the status to `present`/`absent`/`late`/`excused`; and the composite foreign keys `attendance_sessions_class/subject/year/term_school_fkey` and `attendance_records_session/learner_school_fkey` keep a register and its marks inside one school. **The database holds the teacher class scope, not just the permission:** `can_access_class(school, class)` is true only for a holder of `attendance.report` or an active membership with a `staff_assignments` row for that exact class, and it is the predicate behind every policy on both tables, so a teacher cannot read or write another class's attendance even within their own school. `can_access_attendance_session` applies the same test through a session's class, and `class_roster` returns only id, registration number and name for the current active placements of a class the caller may access — this is how a teacher marks a register without holding `learner.read`. **Attendance is a record, not a state:** there is no delete policy on either table and `anon`/`authenticated` hold no `DELETE` grant, so no session can delete attendance at any permission level; `DELETE` is granted to `service_role` alone for non-production fixture cleanup (migration `0008`). Every insert and update is written to `audit_events` by the `audit_row_change` trigger.

Define expected behavior for duplicate attendance submissions, repeated payment callbacks, conflicting updates, and simultaneous edits.

For financial records, use appropriate exact numeric types rather than floating-point arithmetic for currency amounts. Define currency explicitly where relevant.

Do not assume that a record can be safely deleted merely because the user interface offers a delete button. Apply the approved retention, audit, and relationship rules (interim retention framework: D-023).

## 7. Indexing and Query Performance

Create indexes based on expected query patterns and measured performance.

Likely candidates include:

- `school_id` on tenant-owned tables.
- Foreign-key columns used in joins.
- School-scoped class and academic-year lookups.
- Learner attendance by learner, class, and date.
- Assessment results by assessment and learner.
- Membership lookups by user and school.
- Timestamps used for chronological lists.
- Unique identifiers used for idempotency.

Avoid creating every possible index without justification. Excessive indexes increase write costs and storage use.

Review query plans and performance using realistic data volumes before optimizing prematurely.

## 8. Migrations and Schema Changes

All production schema changes must be represented by version-controlled database migrations.

Migrations must be:

- Ordered and reproducible.
- Reviewed before production application.
- Safe for existing data or accompanied by an explicit data-migration plan.
- Tested against a non-production database.
- Compatible with the relevant application deployment strategy.

While a Supabase project is unavailable, migration SQL is also verified locally by applying it to a WASM PostgreSQL (PGlite) and asserting the tenant-isolation and audit guarantees under simulated `anon`, `authenticated` and `service_role` sessions (`docs/PHASE0_RISK_REGISTER.md` 10.3). Local verification proves policy logic only; it does not replace testing against a real non-production Supabase project.

As of 2026-10-31 the migrations below are applied to and verified **live** against the non-production dev project `school-management-dev` and recorded in `supabase_migrations.schema_migrations`:

- `20261011000001_enrolment_foundation.sql` — the enrolment slice described in this document: `schools`, `classes`, `learners`, `school_members`, `learner_class_placements`, `learner_portal_accounts`, `learner_portal_credentials`, `role_permissions`, `audit_events`, with RLS, policies, the audit trigger and the portal/credential stores.
- `20261011000002_portal_signup_guard.sql` — a `public.before_user_created(jsonb)` Auth Hook that allows account creation only when the platform server has stamped `app_metadata.provisioned_by = 'school-platform'`, plus the enabling project settings (`disable_signup = true`, hook URI `pg-functions://postgres/public/before_user_created`). The hook is invoked by GoTrue on the sign-up path; the service-role admin API is protected by the server-only secret key.
- `20261012000003_staff_auth_roles.sql` — aligns role labels with D-021: renames role `administrator` → `school_administrator` in `role_permissions` and `school_members` (permissions preserved) and removes the interim `staff` role (its member rows become `teacher`, which has no permissions by default — fails closed). On this dev project the two seeded admin memberships become `school_administrator` (10 permissions); no `teacher` memberships exist yet.
- `20261015000004_staff_invitations.sql` — adds `staff_invitations` (D-025), the shareable staff-invitation credential store. **Applied** to `school-management-dev` (via the Management API, recorded in `supabase_migrations.schema_migrations`) and verified live by `tests/live/09-staff-auth.mjs` (44/44). Each row binds a single-use, 72-hour credential to one school, membership, recipient and role, storing only a keyed hash (`credential_hash`, 64-character hex) of the link token; `invited_by` records the issuing administrator. RLS is enabled with no policies and `anon`/`authenticated` are revoked, so the table is reachable only by the server-only secret key, exactly like `learner_portal_credentials`. A partial unique index keeps at most one live (unaccepted, unrevoked) invitation per membership, so a re-issue cannot leave two working links.
- `20261016000005_phase3_administration.sql` — adds the Phase 3 administration tables (D-029): `academic_years`, `terms`, `subjects` and `staff_assignments`, each with an explicit non-null `school_id`, RLS and permission-gated policies, the audit and `updated_at` triggers, and the composite unique keys required by their composite foreign keys. It also adds the `school_members (id, school_id)` unique key, the `schools_update_managers` policy (the school name becomes editable), and the six new `school_administrator` permissions (`academic.read`/`academic.manage`, `subject.read`/`subject.manage`, `assignment.read`/`assignment.manage`). **Applied** to `school-management-dev` (via the Management API, recorded in `supabase_migrations.schema_migrations`) and verified live by `tests/live/13-administration-settings.mjs` (53/53) and by the PGlite suite `tests/database/administration.test.ts`.
- `20261018000009_phase4_assessments.sql` — adds `grade_bands`, `assessments` and `assessment_results` (D-031). **Grading is school configuration, not a platform assumption**: `grade_bands` holds a school's own bands, and a school with none records marks and sees percentages with no grade. `grade_bands_school_min_key` prevents two bands with the same minimum, and the server operation refuses a band that would fall *inside* an existing band's range — the unique index cannot see a range overlap, and splitting one would silently regrade scores already recorded. `assessments` carries a positive `max_score` and is retired by `is_active`. `assessment_results` is held to that maximum by the `check_result_score` trigger, because the ceiling lives in another table and a check constraint cannot express it. `can_access_assessment` extends the attendance scope rule to assessments, so a teacher reaches only their assigned classes. Results have no delete policy and no `DELETE` grant for `authenticated`; every change is audited. **Applied to `school-management-dev` on 2026-10-31 (recorded in `supabase_migrations.schema_migrations`) and verified live by `tests/live/15-results.mjs` (47/47); also verified locally (PGlite, `tests/database/assessments.test.ts`, 28 checks).**
- `20261018000010_phase5_data_exchange.sql` — adds **no tables**: a bulk enrolment is the same `learners` + `learner_class_placements` inserts the single-student flow performs, so the existing RLS, composite foreign keys and uniqueness constraints apply unchanged and no new data path exists (D-032). It adds three administrator-only permissions (`learner.import`, `learner.export`, `report.export`) and `record_data_export(text, integer)`, a `SECURITY DEFINER` function that appends an export event to `audit_events` with `auth.uid()` as the actor. `audit_events` grants no insert policy to ordinary users, which is why the audit row is written by the database: the caller can neither omit nor forge the actor, and a caller with no active membership resolves a NULL `school_id`, violates the NOT NULL constraint and therefore **cannot record an export at all**. **Applied to `school-management-dev` on 2026-10-31; verified locally (`tests/database/dataexchange.test.ts`, 11 checks). No live import/export suite exists yet.**
- `20261017000006_phase4_attendance.sql` — adds `attendance_sessions` and `attendance_records` (D-030), each with an explicit non-null `school_id`, RLS, class-scoped policies and the audit and `updated_at` triggers. It also creates the three `SECURITY DEFINER` helpers `can_access_class`, `can_access_attendance_session` and `class_roster` (empty `search_path`, fully qualified, fail closed) and grants `attendance.read`/`attendance.record`/`attendance.correct` to `school_administrator` and `teacher`, plus `attendance.report` to `school_administrator` only. **Applied** and verified live by `tests/live/14-attendance.mjs` (46/46) and by `tests/database/attendance.test.ts`.
- `20261017000007_phase4_attendance_scope.sql` — adds `accessible_classes(school)` and `class_subjects(school, class)`, the two lookups a teacher needs because they deliberately hold no `class.read` or `subject.read`. Both are `SECURITY DEFINER`, empty `search_path`, and gated on `can_access_class`, so a teacher sees their assigned classes and their own subjects in them and nothing else. `anon` is revoked. **Applied** and verified by the same suites.
- `20261017000008_phase4_attendance_fixture_cleanup.sql` — grants `DELETE` on the two attendance tables to `service_role` alone, so the non-production seed can clear attendance before deleting learners (`attendance_records_learner_school_fkey` is `ON DELETE RESTRICT`). `anon` and `authenticated` still hold no `DELETE` grant and there is still no delete policy, so no session can delete attendance at any permission level. **Applied** and verified by `tests/database/attendance.test.ts`.
- `20261018000009_phase4_assessments.sql` — adds `grade_bands`, `assessments` and `assessment_results` (D-031). **Grading is school configuration, not a platform assumption**: `grade_bands` holds a school's own bands, and a school with none records marks and sees percentages with no grade. `grade_bands_school_min_key` prevents two bands sharing a minimum, and the server operation refuses a band falling *inside* an existing band's range — the unique index cannot see a range overlap, and splitting one would silently regrade scores already recorded. `assessments` carries a positive `max_score` and is retired by `is_active`. `assessment_results` is held to that maximum by the `check_result_score` trigger, because the ceiling lives in another table and a check constraint cannot express it. `can_access_assessment` extends the attendance scope rule, so a teacher reaches only their assigned classes. Results have no delete policy and no `DELETE` grant for `authenticated`; every change is audited. **Applied to `school-management-dev` on 2026-10-31 and verified live by `tests/live/15-results.mjs` (47/47); also verified locally (PGlite, `tests/database/assessments.test.ts`, 28 checks).**
- `20261018000010_phase5_data_exchange.sql` — adds **no tables**: a bulk enrolment is the same `learners` + `learner_class_placements` inserts the single-student flow performs, so the existing RLS, composite foreign keys and uniqueness constraints apply unchanged and no new data path exists (D-032). It adds three administrator-only permissions (`learner.import`, `learner.export`, `report.export`) and `record_data_export(text, integer)`, a `SECURITY DEFINER` function appending an export event to `audit_events` with `auth.uid()` as the actor. `audit_events` grants no insert policy to ordinary users, which is why the audit row is written by the database: the caller can neither omit nor forge the actor, and a caller with no active membership resolves a NULL `school_id`, violates the NOT NULL constraint and therefore **cannot record an export at all**. **Applied to `school-management-dev` on 2026-10-31; verified locally (`tests/database/dataexchange.test.ts`, 11 checks). No live import/export suite exists yet.**

**Applied (2026-10-31).** `20261018000009` and `20261018000010` were applied in that order after `20261017000008`, using the linked Supabase CLI. The assessments/results slice is verified live by `tests/live/15-results.mjs` (47/47). The import/export slice has unit and PGlite coverage but no live suite yet. Repeat-run commands are in `docs/PRODUCTION_READINESS.md` section 6; the 2026-10-18 session report remains a historical snapshot.

`20261129000010_school_owner.sql` adds `schools.owner_user_id`, the `school_owner` role and `ownership.manage`, backfills an owner from the earliest active administrator, and adds RLS helper functions plus a trigger protecting owner identity and membership (D-037). It is verified by the local PGlite suite `tests/database/school-owner.test.ts` and was applied to the non-production Supabase project on 2026-11-29 through `tests/live/apply-pending-migrations.mjs --apply`. A read-only ledger query confirmed the migration is recorded, `schools.owner_user_id` exists, the owner permission catalogue is seeded and both ownership-protection triggers are present. Live API and browser behaviour still require authenticated verification.

`20261208000001_attendance_calendar.sql` adds the weekly-register calendar rules (D-039). It drops and recreates `class_roster(uuid, uuid)` with a fourth `gender` column, adds `MIDTERM` to `academic_events_event_type_check`, and creates the `SECURITY DEFINER` helpers `attendance_terms`, `is_non_school_day`, `is_non_school_attendance_session` and `attendance_non_school_days` (empty `search_path`, fully qualified, gated on `attendance.read`/`attendance.record`). `attendance_terms` exposes term names and dates to attendance readers because a teacher holds no `academic.read`. It recreates `attendance_sessions_insert/update_recorders` and `attendance_records_insert/update_recorders` with the same predicates as before plus `not is_non_school_day(...)` / `not is_non_school_attendance_session(...)`, so a register cannot be opened, changed or marked inside a `HOLIDAY` or `MIDTERM`. `HOLIDAY` and `MIDTERM` are the non-school types and closures are per date; D-044 later removed the unused `EXAM` type. **Applied 2026-12-08 to the Supabase project via the Management API, recorded in `supabase_migrations.schema_migrations` as `20261208000001`, and verified live: `class_roster` returns the `gender` column, the event-type check includes `MIDTERM`, all five helpers exist, and the four recreated attendance recorder policies carry the non-school lock. Authenticated end-to-end behaviour still requires browser verification.**

`20261209000001_academic_integrity.sql` enforces the academic calendar and examination rules in the database (D-044). It converts existing `EXAM` calendar events to `GENERAL` and removes `EXAM` from `academic_events_event_type_check`; adds `terms_vacation_window_check` (vacation starts on the term's closing day or the next day and never ends before it starts) and `terms_exam_window_check` (the examination window stays inside the term); clears legacy vacations that overlap a sibling term; adds `enforce_term_calendar()` / `terms_calendar_guard` to reject a term overlapping a sibling term's vacation, or a vacation overlapping a sibling term, in the same academic year; adds `enforce_exam_schedule_dates()` / `exam_schedules_term_window_guard` so a timetable's dates must equal the term's examination window; adds `sync_exam_schedule_dates()` / `terms_sync_exam_schedule_dates` to follow a term edit and remove the timetable when the window is cleared; limits `exam_schedules.status` to `DRAFT` or `PUBLISHED`; and adds the unique index `exam_schedules_one_per_term_idx` on `(school_id, term_id)`. The migration normalizes legacy rows first: invalid term windows are cleared, schedules whose term has no examination window are removed, duplicate schedules are merged by keeping the one with the most slots, kept schedule dates are synced to the term, and slots outside the window or exact duplicate sittings are removed. It was applied to the Supabase project on 2026-12-09 through `tests/live/apply-pending-migrations.mjs --apply`; a read-only follow-up confirmed the three constraints and the unique index exist and the ledger is current. The local PGlite suites `tests/database/academic-integrity.test.ts` and `tests/database/academic-integrity-migration.test.ts` cover the constraints, triggers, duplicate-schedule rule and the seeded pre-migration cleanup.

`20261210000001_exam_slot_subject_name.sql` lets an exam timetable slot name a GES/NaCCA subject directly (D-047). GES subjects are deliberately not rows in `public.subjects`, and GES mode hides custom subject management, so a GES-only school could not satisfy the old required `subject_id` foreign key. The migration makes `exam_timetable_slots.subject_id` nullable, adds `subject_name` (1–120 characters after trimming), and adds `exam_timetable_slots_subject_source_check` requiring exactly one of the two. A partial index supports lookup by school and lower-cased name. The application trims and validates a named subject against the selected class's official curriculum. It was applied to the Supabase project on 2026-12-10 through `tests/live/apply-pending-migrations.mjs --apply`; `tests/database/exam-slot-subject-name.test.ts` covers the migration locally.

`20261210000002_support_reports.sql` adds `public.support_reports`, the administrator technical-issue reports in D-048. Each row carries an explicit `school_id` and `created_by`, an issue description (10–5000 characters after trimming), the affected page (1–200 characters) and an optional browser name (up to 80 characters); `status` moves between `open`, `in_progress` and `resolved`. The application no longer collects a browser name: the column is nullable and retained for compatibility, and new rows leave it null. RLS allows select/insert/update only to callers holding `school.manage` for the row's school, and insert additionally requires `created_by = auth.uid()`, so a caller cannot file a report into another school or on another administrator's behalf. There is no delete policy and no `DELETE` grant: a report is a record. The free-text description is not copied into `audit_events`. It was applied to the Supabase project on 2026-12-10 through `tests/live/apply-pending-migrations.mjs --apply`; a read-only check confirmed the table, RLS, three policies and the `updated_at` trigger, and `tests/database/support-reports.test.ts` covers the school boundary, reporter attribution, length constraint and the absence of a delete path locally.

**Pending migrations (2026-12-21/23, verified locally with PGlite; not yet applied to the live project).**

- `20261220000001_custom_assessment_pause.sql` adds `schools.custom_assessment_allowed` (default `false`, backfilled `true` for schools already in custom mode) and the `enforce_custom_assessment_pause` trigger on insert/update. A signed-in caller can never change the switch, and no school may store `assessment_mode = 'custom'` unless the switch is true. The trigger function is executable by `public` because triggers run it as the table owner.
- `20261221000001_rate_limit.sql` adds `public.rate_limit_events` (`key_hash`, `created_at`, two indexes), enables RLS with **no policies** and revokes all access from `public`, `anon` and `authenticated`. It adds the `SECURITY DEFINER` functions `consume_rate_limit(text, int, int)` (advisory-lock-protected check-and-insert with opportunistic 24-hour purge), `record_rate_limit_event(text)`, `count_rate_limit_events(text, int)` and `purge_rate_limit_events(int)`. Execution is granted to `service_role` only.
- `20261221000002_private_storage.sql` makes the `school-assets` storage bucket private, replaces the public read policy with the school-scoped `school_assets_school_read` policy on `storage.objects` (folder 1 must be the caller's active school or their own user id for avatars), and backfills stored public/signed URLs in `schools.headmaster_signature_url` and `notices.attachment_url` to object paths. The storage-table work is guarded on the `storage` schema existing.
- `20261222000001_school_licensing.sql` adds the licence columns on `schools` (`plan_name`, `learner_limit`, `subscription_status`, `licence_expires_on`, `read_only`) with check constraints, and `public.school_licences` (owner-recorded licence/payment history, RLS enabled, no authenticated policies, `service_role` select/insert only) with a per-school history index and a backfill row per school.
- `20261222000002_school_write_gate.sql` adds `school_write_allowed(uuid, text)` (read-only/expired/suspended/cancelled gate that still allows read, export and erasure), recreates `has_school_permission(uuid, text)` to include it, adds the `protect_school_licence_columns` trigger on `schools` (only service role/migrations may change licence columns), `school_active_learner_count(uuid)` (member-readable even in read-only mode) and the `enforce_school_learner_limit` trigger on `learners` (blocks new/reactivated active learners when read-only or over the limit; never blocks deactivation or erasure).
- `20261223000001_privacy_data_lifecycle.sql` adds `public.school_agreements` (append-only acceptance evidence; select limited to the school's owner/administrator; update/delete blocked by trigger even for the server key), `learners.erased_at`/`erased_by`, and `public.school_retention_settings` (one row per school, 1–600 months, RLS by `learner.read`/`school.manage`/`ownership.manage`). It seeds `learner.erase`/`learner.export` for owners and administrators, and adds the `SECURITY DEFINER` functions `accept_school_agreement(text, text)` (binds school/user from the session; works in read-only mode) and `erase_learner_personal_data(uuid, uuid, text)` (irreversibly overwrites personal fields for an inactive learner, clears report-card free text, removes portal credentials and audits without personal data).

Full live verification results: `docs/PHASE0_RISK_REGISTER.md` 10.4.

Do not edit production schema manually as a substitute for recording the change in version control.

For breaking changes, use a staged migration where practical: add the new structure, migrate or backfill data, update application code, verify behavior, and remove obsolete structures only after confirming they are no longer required.

Never run destructive migrations, bulk deletion, or irreversible data transformations against production without explicit authorization and a verified recovery plan.

## 9. Data Lifecycle and Deletion

Define lifecycle rules for learners, staff, schools, memberships, attendance, assessments, financial records, and uploaded documents.

Distinguish between:

- Deactivating an account or record.
- Archiving a record.
- Removing a relationship.
- Permanently deleting personal data.
- Retaining records where there is a valid legal or operational basis.

Avoid cascading deletion of important academic, financial, or audit records unless the behavior has been deliberately approved.

Support export and deletion workflows only after verifying authorization, retention requirements, dependencies, and the consequences for linked records.

## 10. Auditability

Record security-relevant and sensitive administrative actions, including appropriate changes to school configuration, membership, permissions, learner records, and financial records.

Audit events should capture enough information to investigate an event, such as:

- Acting user or trusted system actor.
- School context, where applicable.
- Action performed.
- Target record type and identifier.
- Timestamp.
- Outcome.
- A minimal, safe record of relevant change details where justified.

Do not store passwords, access tokens, full payment credentials, or unnecessary sensitive learner data in audit logs.

Ordinary application users must not be able to modify or erase security audit history through normal application permissions.

## 11. Backups and Recovery

Before production launch, establish:

- The actual backup and recovery capabilities of the selected hosting plan.
- Backup frequency and retention.
- Recovery Point Objective (RPO): acceptable data loss measured in time.
- Recovery Time Objective (RTO): acceptable time to restore service.
- Responsibility for initiating recovery.
- A documented recovery procedure.
- Periodic restoration tests.

Do not treat the existence of a backup setting as proof that recovery works.

Confirm whether point-in-time recovery is available and affordable on the selected plan. If unavailable, document the limitation and approved mitigation.

Recovery Point Objective (RPO) and Recovery Time Objective (RTO) have **proposed initial production targets** (D-022: RPO 24 hours, RTO 24 hours). They are targets, not verified guarantees: they remain open for production-readiness review and must not be assumed, committed to, or represented as met until verified by a restoration test.

## 12. Testing Requirements

Database tests must cover:

1. Authorized users can access permitted records.
2. Users without membership cannot access a school's private records.
3. A user from School A cannot read or modify School B's records.
4. Client-supplied school IDs cannot bypass authorization.
5. Cross-school foreign-key relationships are rejected.
6. Inactive or revoked memberships lose access.
7. Unauthorized inserts, updates, and deletes are rejected.
8. Duplicate and concurrent operations behave correctly.
9. Migrations work against a clean database and a representative existing database.
10. Backups can be restored according to the recovery plan.

Use isolated test data and a dedicated non-production database for automated tests that modify database state.

## 13. Implementation Gate

Do not create a large speculative schema before the first workflow is selected.

First identify the workflow's entities, relationships, authorization rules, constraints, and required queries. Implement the smallest complete schema that supports the approved workflow safely.

Document unresolved schema decisions before making assumptions that could affect data integrity or future migrations.
