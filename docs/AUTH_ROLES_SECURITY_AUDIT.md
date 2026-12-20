> HISTORICAL DOCUMENT (2026-11-29). It describes the project as it was then and is NOT the current plan or specification. Do not follow its instructions. See docs/README.md for the current documents.

# Auth, Roles, Ownership, Staff/Student Access & Security Audit

**Status:** Read-only audit (documentation update only)  
**Audit date:** 2026-11-29 (repository state at audit time)  
**Branch:** `feature/dual-mode-assessment-framework`  
**HEAD:** `dc64d26` (`feat: add account pages and profile image support`)  
**Scope:** school signup/provisioning, user accounts, roles, permissions, invitations, portal/student isolation, sidebar/account UI, and multi-tenant security boundaries.

> This report reflects the repository as inspected. No application code, migrations, database settings, or configuration were modified. Only this report file was written.

## 1. Current Git State & Recent Changes

### Git state (inspected)

- **Branch:** `feature/dual-mode-assessment-framework` (up to date with `origin/feature/dual-mode-assessment-framework`).
- **Latest commit:** `dc64d26 feat: add account pages and profile image support`.
- **Commits since `cba905f` (`Record live application of launch and sign-off migrations`):**
  - `1128116` Implement three-option headmaster sign-off configuration
  - `4c4c919` Record live application of launch and sign-off migrations
  - `f2fe101` Integrate dashboard and administration work
  - `942559b` feat: add full-page student profile
  - `5055d5b` feat: add full-page staff profiles
  - `7e3f5ee` fix: highlight only Examinations in sidebar
  - `6b429fe` feat: add Notice Board with targeted publishing
  - `c83212b` chore: add one-shot pending migration helper
  - `dc64d26` feat: add account pages and profile image support

### Working tree (not changed by this audit)

**Modified tracked files:**
- `docs/API_DOCUMENTATION.md`
- `reference files/admin-results.js` (deleted)
- `reference files/firebase-config.js` (deleted)
- `reference files/student-results.js` (deleted)
- `reference files/teacher-results.js` (deleted)
- `src/app/api/staff/classes/update/route.ts`
- `src/app/api/staff/reports/confirm/route.ts`
- `src/app/dashboard/account/account-client.tsx`
- `src/app/dashboard/account/account-gate.tsx`
- `src/app/dashboard/results/ges-results.tsx`
- `src/app/dashboard/results/results-client.tsx`
- `src/app/dashboard/results/results-shell.tsx`
- `src/app/dashboard/school/assessment-mode-toggle.tsx`
- `src/app/dashboard/school/assessment/assessment-client.tsx`
- `src/app/dashboard/school/assessment/assessment-gate.tsx`
- `src/app/globals.css`
- `src/app/portal/home/page.tsx`
- `src/components/notices/notice-board.tsx`
- `src/components/portal-shell.tsx`
- `src/components/sidebar.tsx`
- `src/lib/academics/ges-types.ts`
- `src/lib/enrolment/requests.ts`
- `src/lib/enrolment/types.ts`
- `src/lib/school/subjects.ts`
- `src/lib/server/administration.ts`
- `src/lib/server/enrolment.ts`
- `src/lib/server/ges-results.ts`

**Untracked files/directories relevant to audit scope:**
- `docs/AUTH_ROLES_SECURITY_AUDIT.md` (this report; previously existed as untracked/stale)
- `src/app/api/portal/events/`, `src/app/api/portal/exam-timetable/`, `src/app/api/portal/home/`, `src/app/api/portal/report/`, `src/app/api/portal/reports/`
- `src/app/api/staff/promotions/`, `src/app/api/staff/reports/card/`, `src/app/api/staff/reports/cards/`, `src/app/api/staff/reports/confirm-class/`, `src/app/api/staff/results/custom/`, `src/app/api/staff/results/ges/report/`, `src/app/api/staff/school/framework/`, `src/app/api/staff/school/provision-ges-classes/`
- `src/app/dashboard/school/assessment/custom-framework-setup.tsx`
- `src/app/portal/home/home-client.tsx`, `src/app/portal/results/`
- `src/components/sidebar-account.test.ts`, `src/components/sidebar-account.tsx`
- `src/lib/school/custom-calculator.ts`, `src/lib/school/custom-framework.ts`, `src/lib/server/custom-results.ts`, `src/lib/server/term-report.ts`
- Migrations: `20261129000003_class_ges_level.sql`, `20261129000004_provision_ges_classes.sql`, `20261129000005_report_details.sql`, `20261129000006_portal_reports.sql`, `20261129000007_promotion_applied.sql`, `20261129000008_teacher_calendar_read.sql`, `20261129000009_custom_framework.sql`
- Tests: `tests/unit/custom-framework.test.ts`

**Audit note:** Other agents are working in the repo. The report describes code/migrations as observed; uncommitted/untracked files may change outside this audit.

## 2. Database Schema for Users, Schools, Roles & Permissions

### Migrations inspected

All files in `supabase/migrations/` (31 files, through `20261129000009_custom_framework.sql`) were enumerated. Key schema-defining migrations read in detail: `20261011000001_enrolment_foundation.sql`, `20261011000002_portal_signup_guard.sql`, `20261012000003_staff_auth_roles.sql`, `20261015000004_staff_invitations.sql`, `20261016000005_phase3_administration.sql`, `20261017000006_phase4_attendance.sql`, `20261018000009_phase4_assessments.sql`, `20261106000016_assessment_components.sql`, `20261124000018_launch_now_features.sql`, `20261124000019_headmaster_signoff_modes.sql`, `20261129000002_notice_board.sql`. Other migrations were identified by name and cross-checked where relevant.

### `public.schools` (foundation + later additions)

- **Base table** (`0001`): `id uuid PK default gen_random_uuid()`, `name text not null` (trimmed length 2–120), `code text not null` regex `^[A-HJ-NP-RT-Y0-9]{4,10}$` unique, `status text not null default 'active'` check in (`active`,`inactive`), `created_at/updated_at timestamptz not null default now()`.
- **No owner column:** no `owner_user_id`, `created_by`, `school_owner`, or similar ownership field in inspected migrations/schema.
- **Later additions observed:** `enable_attendance boolean not null default true` (`20261124000018`); headmaster/sign-off fields `headmaster_signature_url`, `sign_off_mode` check (`image`,`stamp`,`draw`) default `image`, `headmaster_name`, `headmaster_title` (`20261124000019`, with `20261124000020` removing image mode in later history per filename - not fully read here; audit flags as verify-current-state). Profile/contact/branding fields exist in later migrations/API types (e.g. `20261104000013_school_profile_and_storage.sql`, school settings API).
- **RLS:** enabled. Select for active members via `is_school_member(id)` (`0001`). Update by `school.manage` (`0005`).

### `public.school_members`

- **Base table** (`0001`): `id uuid PK`, `school_id uuid not null` FK `schools(id)` on delete restrict, `user_id uuid not null` FK `auth.users(id)` on delete restrict, `role text not null` (trimmed 1–40, no enum/check against fixed role list), `status text not null default 'invited'` check in (`invited`,`active`,`suspended`,`revoked`), `created_at/updated_at`, unique `(school_id, user_id)`. Comment: membership is revocable; model allows future multi-school support (D-017 excludes for first release).
- **Later additions:** `school_members_id_school_key unique (id, school_id)` (`0005`) for composite FKs; profile fields added by migrations including `health_status` (`20261124000018`), staff invitation/profile fields (`20261128000021`), `profile_image_url` (`20261129000001`) and others referenced by account/staff code (`first_name`, `last_name`, `gender`, `qualification`, `qualification_other`, `phone`, `residential_address`).
- **RLS:** select members of same school; insert/update/delete require `member.manage` on target school (`0001`).
- **Audit trigger:** `school_members_audit` records insert/update/delete via `audit_row_change()`.

### `public.role_permissions`

- **Base table** (`0001`): `role text not null` (1–40), `permission text not null` (1–80), PK `(role, permission)`. Global catalogue (not school-scoped).
- **Seed/evolution:** `0001` seeded `administrator`/`staff`; `0003` renamed `administrator` -> `school_administrator` (preserving permissions) and removed `staff` rows (teacher defaults to no permissions). Subsequent migrations add permissions by feature (e.g. `0005` academic/subject/assignment manage/read for `school_administrator`; `0006` attendance permissions incl. teacher read/record/correct; `0009` assessment/result/grade/report permissions; `notice_board` adds `notice.read/manage` for admin and `notice.read` for teacher).
- **RLS:** select allowed for all authenticated (`using (true)`); no insert/update/delete policies. Grants: authenticated select only; service_role full. **No tenant scoping** - catalogue is global by design.
- **Security implication:** any authenticated user can read the global permission catalogue; cannot modify it through RLS.

### `public.staff_invitations`

- **Table** (`0004`): `id uuid PK`, `school_id` FK schools, `membership_id` FK school_members on delete cascade, `user_id` FK auth.users on delete cascade, `email text not null` (3–254), `role text not null` (1–40), `invited_by uuid` FK auth.users on delete set null, `credential_hash text not null unique` regex `^[0-9a-f]{64}$`, `issued_at`, `expires_at`, `accepted_at`, `revoked_at`, `created_at`, check `expires_at > issued_at`.
- **Indexes:** partial unique `staff_invitations_one_live_per_membership` where `accepted_at is null and revoked_at is null`; index `(school_id, email)`.
- **RLS/privileges:** RLS enabled, **no policies**; revoke all from anon/authenticated; grant all to service_role. Server-only by design.

### `public.learner_portal_credentials`

- **Table** (`0001`): `id uuid PK`, `school_id` FK schools, `learner_id` composite FK `(learner_id, school_id)` to learners, `purpose text` check in (`activation`,`reset`), `credential_hash text not null` length >=32, `issued_by`, `issued_at`, `expires_at`, `used_at`, `revoked_at`, `created_at`, check `expires_at > issued_at`.
- **Index:** partial unique `credentials_one_live_per_learner_purpose` on `(learner_id, purpose)` where unused/unrevoked.
- **RLS/privileges:** RLS enabled, **no policies**; revoke all from anon/authenticated; grant service_role only. Raw credential never stored.

### Owner/school-creator fields

- **No `owner_user_id` / `school_owner` / platform owner role found in migrations, seed files, or TS source.** Grep matches were documentation, `GO_LIVE_CHECKLIST.md` (manual `platform_owner` app metadata instruction), and `requests.test.ts` expecting `platform_owner` role to be rejected as invalid staff role.
- **`src/app/owner/page.tsx` exists but is an explicit non-functional placeholder** - no privileged action, no data, states platform-owner access model not approved/enforced.

## 3. RLS Policies & Database Security Boundaries

### Core helper functions

- **`is_school_member(target_school_id uuid)`** (`0001`): SECURITY DEFINER, stable, `search_path=''`, checks `school_members` for `auth.uid()`, same school, `status='active'`. Fails closed.
- **`has_school_permission(target_school_id uuid, required_permission text)`** (`0001`): SECURITY DEFINER, stable, `search_path=''`, joins active membership to `role_permissions`. Fails closed; unknown role/permission has no access.
- **`can_access_class` / `can_access_attendance_session` / `class_roster`** (`0006`): class-scoped access for attendance; teachers limited to assigned classes, admins with `attendance.report` get school-wide class access for attendance scope. `class_roster` returns minimal learner fields (id, registration_number, full_name) only for accessible class.
- **`can_access_assessment` / `can_access_assessment_result`** (`0009`): reuse `can_access_class` boundary.
- **`can_read_notice(target_notice_id uuid)`** (`20261129000002`): SECURITY DEFINER, derives identity from `auth.uid()`; enforces published/not-future, school membership/active learner checks, audience rules including class assignment/current placement checks.

### Table-level RLS highlights (inspected)

| Table | RLS | Policies / access model | Notes / gaps |
|---|---:|---|---|
| `schools` | Yes | Select: `is_school_member(id)`. Update: `school.manage` (`0005`). No client insert/delete policy in inspected migrations. | Any active member with `school.manage` can update school row; no creator/owner protection. |
| `school_members` | Yes | Select same-school members; insert/update/delete require `member.manage`. | **No guard preventing admin from modifying/suspending/revoking/demoting another admin, including original creator or last admin.** |
| `role_permissions` | Yes | Select for authenticated (`true`); no write policies. | Global readable catalogue; writes only service_role. |
| `classes` | Yes | CRUD gated by `class.manage`/`class.read`. | School-scoped by `school_id`. |
| `learners` | Yes | Select `learner.read`, insert `learner.create`, update `learner.update`; **no delete policy**. | Hard delete impossible for authenticated clients. |
| `learner_class_placements` | Yes | Select `learner.read`; insert `learner.create` or `learner.placement.manage`; update `learner.placement.manage`. | No delete policy shown. |
| `staff_invitations` | Yes | **No policies**. | Deny all anon/authenticated; service_role only. |
| `learner_portal_credentials` | Yes | **No policies**. | Deny all anon/authenticated; service_role only. |
| `academic_years`, `terms`, `subjects`, `staff_assignments` | Yes | Read/manage permissions (`academic.*`, `subject.*`, `assignment.*`) per `0005`. | School-scoped. |
| `attendance_sessions`, `attendance_records` | Yes | Scoped via `can_access_class`/`can_access_attendance_session`; record/manage permissions; no delete policies/grants for normal deletion pattern. | Teacher scope limited to assigned classes except report-wide admin behavior per helper. |
| `assessments`, `assessment_results`, `grade_bands` | Yes | Assessment/results scoped through class access; grade bands permission-gated (`grade.read/manage`); result has no delete policy/grant. | `assessment_results` has trigger enforcing score <= assessment max. |
| `report_cards` | Yes | Select `assessment.read` or `report.read`; insert/update `school.manage` or `report.read` (`20261124000018`). | Broad write access for any role holding `report.read`; confirm flows should be checked server-side. |
| `notices`, `notice_audience_classes` | Yes | Admin manage; readers via `can_read_notice`/notice permissions; audience rows admin-only select/write. | Audience helper is SECURITY DEFINER and uses `auth.uid()`. |
| `audit_events` | Yes | Select requires `audit.read`; inserts by triggers/privileged paths. | Audit records changed column names only, no personal values. |

### Cross-school / privilege observations

- **Cross-school isolation:** tenant tables carry `school_id` and RLS predicates use `is_school_member`/`has_school_permission`/scoped helpers. Composite FKs prevent cross-school learner/class/term/assessment linkage in core tables.
- **No school creator protection:** `schools` has no creator/owner field; `school_members` update/delete is controlled by `member.manage` with no exclusion for creator, self-protection beyond normal policy, or last-admin protection visible in schema or inspected routes.
- **Administrator can modify `role_permissions`?** No RLS write policy exists; authenticated grant is select-only. Only `service_role` can modify.
- **Service-role bypass:** many server routes use `createSupabaseAdminClient()` (service role). These routes must enforce their own authorization; this is correct only when done consistently. Inspected routes generally resolve school from caller membership and check permissions, but this remains a high-sensitivity pattern.

## 4. School Signup & Provisioning Flow

### `/signup` UI (`src/app/signup/page.tsx`, `signup-form.tsx`)

- Public page with form for school name, admin email and admin password. The server generates the immutable school code (D-038).
- Client validation: school name >=2 chars; email >=6 chars; password >=6 chars. No school-code input or format rule is shown to the owner.
- Submits to `POST /api/signup`; on success redirects to `/sign-in` without placing the code in the URL. The generated code is shown in School settings after sign-in.

### `POST /api/signup` (`src/app/api/signup/route.ts`)

- **No caller authentication/secret required** (public self-service signup endpoint).
- Validates body server-side (name 2–120, email length >=6, password length >=6). A client-supplied `schoolCode` is ignored (D-038).
- Uses service-role admin client.
- Generates a unique school code server-side and creates the school row (`schools.insert` name/code).
- Creates Supabase Auth user with `email_confirm: true`, `app_metadata: { provisioned_by: "school-platform", school_id: school.id }`.
- Creates `school_members` row: `role: "school_owner"`, `status: "active"`, and records `schools.owner_user_id` for the same user (D-037).
- Seeds default grade bands (F/D/C/B/A/A+). Grade-band failure returns 201 with warning but still success.
- Cleanup on partial failure: deletes created user/school where possible.
- **Security observations:** email confirmed immediately (no email verification). Password minimum is only 6 chars in API/form (weaker than portal/staff password minimums elsewhere). Endpoint is public; abuse/rate-limiting not visible in this route.

### `POST /api/admin/create-school` (`src/app/api/admin/create-school/route.ts`)

- Requires `x-provision-secret` matching `process.env.PROVISIONING_SECRET`; missing/mismatch → `401` (D-037).
- Accepts `schoolName`, `schoolCode`, `ownerEmail` / `ownerPassword` (with `adminEmail` / `adminPassword` aliases); validates code, email and password length. There are no generated or hard-coded credentials.
- Creates the school, an Auth user with caller-supplied credentials, an active `school_owner` membership and the `owner_user_id` record; seeds default grade bands.
- Returns school and owner email/user id only. The password is never returned.
- Former high-risk finding is remediated in code; live verification of the deployed route remains a separate task.

### `POST /api/admin/provision-school` (`src/app/api/admin/provision-school/route.ts`)

- Protected by `x-provision-secret` header matching `process.env.PROVISIONING_SECRET`; returns 401 if missing/mismatch.
- Validates school name/code/email/password (password >=8).
- Creates school, owner auth user (`email_confirm: true`, `provisioned_by: "school-platform"` - no `school_id` in app metadata here, unlike signup/create-school), active `school_owner` membership, `owner_user_id` record and default grade bands.
- Returns school/owner info (email/userId), no password. Appropriate for controlled operational provisioning.

### `/owner` (`src/app/owner/page.tsx`)

- Explicit placeholder. No data, no privileged action. States platform-owner access model not approved/enforced. Previous unsafe implementation was intentionally removed per comment.

## 5. Staff, Teacher & Invitation Flows

### Role model in code

- `src/lib/staff/requests.ts`: `SCHOOL_STAFF_ROLES = ["school_owner", "school_administrator", "teacher"]` for recognized membership roles; only `school_administrator` and `teacher` are invitable. `platform_owner` is explicitly not accepted as a school staff role. `canAssignStaffRole` and `canManageStaffMembership` enforce owner-only administrator management and protect owner memberships (D-037). Tests confirm rejection and authorization behavior (`requests.test.ts`).
- `src/lib/staff/roles.ts`: labels only; authority comes from `role_permissions`.

### Invite flow (`POST /api/staff/invite`)

- Requires authenticated session (`supabase.auth.getUser()`).
- Resolves caller's active membership from session; requires exactly one active membership (D-017 fail closed).
- Checks `has_school_permission(member.manage)` via RPC on caller session.
- Uses service-role admin client for auth/invitation operations.
- Supports re-invite of unaccepted email in same school: updates invited membership/profile fields, revokes live invitations, issues new invitation link.
- For new invites: creates pending auth user (`createPendingStaffUser` sets `email_confirm: false`, no password, `provisioned_by` marker), inserts `school_members` row as `invited` with role/profile fields through caller session (RLS applies), optionally creates assignments, issues invitation.
- Returns activation link/token expiry in response; no email sent (D-025). Link contains single-use credential in fragment/token form per `buildStaffInvitationLink`.
- **No guard against inviting/promoting another `school_administrator` except role being in STAFF_ROLES and caller having `member.manage`.** Any admin with `member.manage` can invite another admin.

### Invitation list/revoke/accept

- **List** `GET /api/staff/invitations`: `resolveSchoolAccess` requires `member.manage`; reads via admin client but scoped to resolved `schoolId`.
- **Revoke** `POST /api/staff/invitations/revoke`: verifies session, resolves caller's single active school membership, checks `member.manage`, revokes by `invitationId` scoped to school. Revocation marks invitation revoked; pending account/membership remain (non-functional until activated/replaced/removed).
- **Accept** `POST /api/staff/invitations/accept`: no session required; rate-limited; validates token/password shape; `acceptStaffInvitation` atomically claims invitation (`accepted_at` update where live), validates membership is invited in same school, sets password + `email_confirm: true` via admin API, activates membership. School/recipient/role taken from stored invitation, not request.
- **Preview** endpoint exists (`/api/staff/invitations/preview`) - not read in detail; expected to be token-based preview with uniform invalid response per `staff-invitations.ts`.

### Member management

- **List** `GET /api/staff/members`: `resolveSchoolAccess(member.manage)`; uses session client for RLS-scoped data and admin client only for email resolution for already-scoped membership IDs.
- **Status** `POST /api/staff/members/status`: `resolveSchoolAccess(member.manage)`; parses action; calls `setMemberStatus` on session client. Supports suspend/restore/revoke style state changes per comment.
- **Detail/update endpoints** exist under `/api/staff/members/detail` and `/api/staff/account/*` (not fully read). Account page edits own record through `/api/staff/account` and `/api/staff/account/update`.
- **Critical gap:** no visible guard in inspected routes preventing an admin with `member.manage` from suspending/revoking/demoting another administrator, the original creator, or the last active admin. Membership status changes take effect immediately because `has_school_permission` requires active membership.

### Dashboards / UI

- `/dashboard/staff`: staff management, permission-gated by `member.manage` (page/gate pattern; route exists).
- `/dashboard/invitations`: invitation management under staff/admin flows.
- `/dashboard/school`: school settings/profile/branding/assessment/sign-off/academic levels/role-permission info; guarded by `loadStaffContext` and permission checks in gate. No owner/creator management.

## 6. Student / Portal Auth & Isolation

### Portal sign-in

- **UI:** `src/app/portal/sign-in/sign-in-form.tsx` collects school code, username and password; the code is pre-filled from a validated `?school=CODE` link or the remembered HttpOnly cookie (D-038); uniform error handling.
- **API:** `src/app/api/portal/sign-in/route.ts` validates with `parseSignInInput`; rate-limits by IP and `(schoolCode:username)`; resolves account via `resolvePortalAccount` using admin client; returns uniform `SIGN_IN_FAILURE_MESSAGE` on invalid/missing account; signs in through Supabase `signInWithPassword` using resolved internal identifier (not user-supplied email); stores only the verified school code in a long-lived HttpOnly cookie on success.
- **Account resolution:** `src/lib/server/portal-accounts.ts` looks up active school by code, then learner by school+username, requires `auth_user_id` and `portal_access_state === 'active'`. Derives internal identifier from learner ID (`buildInternalAccountIdentifier`), never exposes it.

### Portal activation/reset credentials

- `learner_portal_credentials` stores only hashed credential, purpose, expiry, used/revoked timestamps; RLS no policies.
- `issuePortalCredential` revokes prior live credential for same learner/purpose, generates code, stores hash, returns raw code once.
- `applyPortalCredential` atomically claims credential (`used_at` update where live/unexpired/unrevoked), validates learner state, updates password via admin API, sets learner `portal_access_state` to active for activation; releases claim on password failure.
- **UI:** `/portal/activate` collects activation code + new/confirm password; client checks match; posts to `/api/portal/activate` (route not read in detail, but lib/form indicate single-use code flow).

### Portal home/data

- `src/app/portal/home/page.tsx` renders `PortalHomeClient`.
- `GET /api/portal/home` verifies auth user; loads learner by `auth_user_id` using admin client; requires `portal_access_state === 'active'`; returns learner name/class/class teacher and latest report from `portal_my_reports` RPC. Data scoped to authenticated learner.
- Portal account page/route exist (`/portal/account`, `/api/portal/account`) - student self-service account view.

### Isolation assessment

- Student auth is tied to Supabase Auth account linked by `learners.auth_user_id` and constrained by school code+username resolution.
- Portal endpoints should resolve learner from authenticated `auth.uid()`/linked learner record, not client-supplied learner IDs. `portal/home` follows this pattern.
- Student sessions have no staff membership permissions by design; staff context requires active `school_members` staff role.
- **Residual risk:** portal APIs using service-role client must consistently scope by authenticated learner/school; audit sampled `home` and sign-in but not every portal route.

## 7. Sidebar, Bottom-Left Account Menu & School Settings UI

### Sidebar (`src/components/sidebar.tsx`)

- Client component; receives permission/capability booleans and identity props from server loader/context.
- Nav items include Dashboard, Students, Classes, Staff, Attendance (hidden for school_administrator role and when attendance disabled), Results, History, Academics, Examinations shortcut, Notice Board, Import/export, Settings. Visibility based on props.
- "Coming soon": **Security** only.
- Fetches `/api/staff/account` on mount to resolve display name and profile image for account footer; falls back gracefully.
- Renders `SidebarAccount` in footer with `accountHref="/dashboard/account"`, `settingsHref` only when `canViewSettings`, sign-out via `/api/staff/sign-out`, sign-in redirect `/sign-in`.

### Account menu (`src/components/sidebar-account.tsx`)

- Bottom-left trigger shows avatar/initial, display name, role label, caret; collapsed mode shows avatar/title.
- Menu is portalled to `document.body` with viewport-aware fixed positioning; closes on outside click, Escape, scroll/resize reposition, navigation.
- Menu header shows avatar, display name, and email only when different from display name.
- Actions: **Account** link, optional **Settings** link, **Sign out** button. Sign out POSTs to `signOutHref`, then redirects to sign-in and refreshes; client redirects even if server call fails.
- No Security link/action; Security is "Coming soon" in sidebar nav only.

### Staff account UI (`/dashboard/account`)

- `account-gate.tsx` loads `StaffContext`; redirects to `/sign-in` if absent. Passes school name/email.
- `account-client.tsx` loads `/api/staff/account`, displays profile hero (avatar, name, role, email, school, status), edit form for phone/address/qualification/qualification other/health status, image upload to `school-assets` then saves URL via `/api/staff/account/update`, and read-only account/assignment sections.

### School settings UI (`/dashboard/school`)

- Gate checks staff context and permissions (`school.manage`, `academic.read/manage`, `subject.manage`, `grade.manage`, `class.read`).
- `school-client.tsx` manages school profile (name, contact fields, website, logo upload, attendance toggle), headmaster sign-off settings, academic levels display, roles/permissions informational card, assessment mode toggle. Uses `/api/staff/school*` endpoints.
- **Owner-only read-only Ownership & Administrators section** is rendered only when `ownership.manage` is present. It lists the recorded owner and administrators; owner details are not editable from the page. There are no platform-owner controls.

## 8. Key Findings / Gaps

1. **School-owner model implemented (D-037).** Migration `20261129000010_school_owner.sql` adds `schools.owner_user_id`, the `school_owner` membership role, `ownership.manage`, deterministic backfill, RLS helpers and a trigger that protects the owner membership and ownership id. It was applied to the non-production Supabase project on 2026-11-29 and the schema/permission/trigger state was confirmed by read-only query; authenticated route behaviour remains unverified.
2. **Creator protection implemented; last-admin guard remains.** Owner memberships cannot be revoked, suspended, deleted, downgraded or reassigned by an administrator. An ordinary administrator with `member.manage` can still suspend/revoke other administrators unless they are the owner; no last-administrator guard exists (D-029).
3. **`/api/admin/create-school` is now secret-gated.** It requires the server-only provisioning secret, accepts caller-supplied credentials, has no hard-coded password and never returns the password. Deployed-route verification remains outstanding.
4. **Public self-service signup creates the school owner.** `/api/signup` is unauthenticated, sets `email_confirm: true`, and creates an active `school_owner` plus `owner_user_id`. Abuse risk remains; rate limiting/CAPTCHA/verification is not visible in the route.
5. **Service-role usage is widespread.** Correct when paired with explicit authorization; risky if any route omits scoping. Spot checks were generally good, but full route audit is still needed.
6. **RLS is strong overall but complex.** Core tenant tables have school-scoped RLS and permission helpers. Credential tables are correctly server-only. Some tables (e.g. `report_cards`) allow broad writes for roles with `report.read`; behavior depends on server-side workflows.
7. **Invitation flow is well-bounded by design.** Hashed single-use tokens, expiry, revocation, school scoping, atomic claim, no email delivery. Good separation from student credentials.
8. **Portal isolation follows intended pattern.** Internal identifier resolution, uniform sign-in failures, rate limiting, learner-linked auth account. Remaining assurance requires reviewing all portal routes for authuid-to-learner scoping.
9. **Owner route is placeholder only.** `/owner` does not expose privileged behavior; GO_LIVE checklist still references manual `platform_owner` app metadata concept - potential process/documentation drift.
10. **Audit trail exists but is operational, not tamper-proof.** `audit_row_change` logs changed columns only; some actions add explicit audit events. Good baseline, but not a complete forensic/security audit system.

## 9. Status Note

- The original audit was read-only: no application code, migrations, database settings, or environment/configuration files were modified during the inspection, and no tests were run for that audit.
- The D-037 owner-hardening work recorded above came later and did modify code, a migration, tests and documentation. Its verification status is recorded in `docs/archive/MULTI_AGENT_EXECUTION_LOG.md`; it does not retroactively turn the original inspection into an implementation task.