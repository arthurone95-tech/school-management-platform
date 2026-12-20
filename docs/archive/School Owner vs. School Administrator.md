> HISTORICAL DOCUMENT (2026-11-29). It describes the project as it was then and is NOT the current plan or specification. Do not follow its instructions. See docs/README.md for the current documents.

# School Owner vs. School Administrator

**Feature status:** Implemented, locally verified, migration applied to non-production Supabase, committed and pushed  
**Date:** 2026-11-29  
**Branch:** `feature/dual-mode-assessment-framework`  
**Commit:** `8d18423 feat: add school owner security boundary`  
**Decision record:** `docs/DECISIONS.md` D-037

## Plain Summary

This feature introduces a school-scoped `school_owner` role and records the school's owner in `schools.owner_user_id`. The initial registrant or provisioned account becomes the active school owner rather than an ordinary `school_administrator`.

The owner holds every administrator permission plus `ownership.manage`. Administrators with `member.manage` may manage teachers, but only the owner may invite, manage or revoke school administrators. The owner account and owner membership are protected in the database and in the application: an administrator cannot suspend, revoke, delete, downgrade or reassign the owner.

Ownership transfer was explicitly ignored and is not implemented. Authenticated clients cannot reassign `owner_user_id`; ownership is established only by trusted provisioning code.

## Scope and Boundaries

### In scope

- School ownership tracking on the school record.
- A school-scoped owner membership role.
- Owner-only administrator invitation, management and revocation.
- Protection of owner identity and owner membership.
- Owner-only **Ownership & Administrators** section in `/dashboard/school`.
- Secret gating for privileged school-creation/provisioning routes.
- Unit and database tests plus documentation.

### Out of scope

- Ownership transfer between users.
- A global or `platform_owner` role.
- Rebuilding the sidebar, account pages or portal pages.
- Changes to results, report cards, notices or other agents' active work.
- Production deployment and authenticated browser visual verification.

## Changes Made

### 1. Database migration

Added `supabase/migrations/20261129000010_school_owner.sql`.

The migration:

- Adds `schools.owner_user_id uuid references auth.users(id) on delete restrict`.
- Backfills ownership from the earliest active `school_administrator`, deterministically ordered by `created_at` and `id`.
- Promotes the matching active membership to `school_owner`.
- Seeds `school_owner` with every `school_administrator` permission from `role_permissions` plus `ownership.manage`.
- Adds a partial unique index allowing only one `school_owner` membership per school.
- Adds `public.is_school_owner(uuid)` for verified-session owner checks.
- Adds `public.protect_school_ownership()` and triggers on `schools` and `school_members`.
- Blocks client-side:
  - `owner_user_id` reassignment, including by the current owner.
  - owner revocation, suspension, deletion or downgrade.
  - promotion of a non-owner membership to `school_owner`.
  - creation of an owner membership for a user other than `schools.owner_user_id`.
- Allows trusted service-role provisioning writes.

### 2. Provisioning routes

Updated:

- `src/app/api/signup/route.ts`
- `src/app/api/admin/provision-school/route.ts`
- `src/app/api/admin/create-school/route.ts`

Behavior:

- Signup creates the school, the Auth account, an active `school_owner` membership and the `owner_user_id` record.
- `provision-school` creates the school and its first owner through the server-only provisioning secret.
- `create-school` is no longer a public route. It now requires `x-provision-secret` matching `PROVISIONING_SECRET`.
- `create-school` accepts caller-supplied owner email/password; the former generated email pattern and hard-coded `TempPass123!` password were removed.
- Passwords are never returned in API responses.
- The response field name `admin` was retained for compatibility; the account is now the school owner.

### 3. Authorization rules

Added or updated shared helpers:

- `src/lib/staff/requests.ts`
  - `SCHOOL_STAFF_ROLES`
  - `isStaffRole`
  - `isInvitableStaffRole`
  - `canAssignStaffRole`
  - `canManageStaffMembership`
- `src/lib/server/school-access.ts`
  - resolves verified session, single active school membership, role and required permission
  - added `hasSchoolPermission` for one extra permission check

Effective rules:

| Action | School administrator with `member.manage` | School owner |
| --- | --- | --- |
| Invite teacher | Allowed | Allowed |
| Invite school administrator | Denied with `403` | Allowed |
| Invite `school_owner` | Never allowed | Never allowed |
| Suspend/restore/revoke teacher | Allowed | Allowed |
| Suspend/restore/revoke administrator | Denied with `403` | Allowed |
| Change or remove owner membership | Denied | Denied |
| Reassign owner id | Denied | Denied |
| See administrator invitations | Hidden | Visible |
| See owner/administrator panel | Denied | Allowed |

### 4. Staff APIs

Updated:

- `src/app/api/staff/invite/route.ts`
  - administrator invitations require `ownership.manage`
  - reissuing an existing pending invitation also checks the pending target role
  - a member manager cannot reissue an owner-created administrator invitation as a teacher invitation
- `src/app/api/staff/invitations/route.ts`
  - non-owners see teacher invitations only
- `src/app/api/staff/invitations/revoke/route.ts`
  - non-owners cannot revoke administrator invitations
- `src/app/api/staff/members/status/route.ts` and `src/lib/server/staff-members.ts`
  - teachers can be managed with `member.manage`
  - administrators require `ownership.manage`
  - owner account and owner membership are protected
  - only `school_members.status` is updated; no school, learner, staff, attendance, assessment or report-card record is deleted or altered

### 5. Owner-only ownership API

Added:

- `src/lib/server/ownership.ts`
- `src/app/api/staff/ownership/route.ts`

`GET /api/staff/ownership`:

- requires a verified session
- requires `ownership.manage`
- accepts no school identifier from the request
- resolves the school from the caller's active membership
- reads owner and administrator memberships through the session client and RLS
- resolves email addresses through the server-only client only for membership ids already read in that school
- returns:

```json
{
  "ok": true,
  "ownership": {
    "owner": { "...": "..." },
    "administrators": []
  }
}
```

### 6. Owner-only UI

Added:

- `src/app/dashboard/school/ownership-panel.tsx`

Updated:

- `src/app/dashboard/school/school-gate.tsx`
- `src/app/dashboard/school/school-client.tsx`

The server gate checks `ownership.manage` before rendering the panel. The panel:

- shows the recorded school owner as read-only
- lists school administrators
- lets the owner invite a school administrator
- lets the owner revoke an administrator
- uses existing shared UI primitives
- does not expose owner reassignment

### 7. Role labels

Updated `src/lib/staff/roles.ts` to include the `school_owner` label while invitation forms continue to offer only `school_administrator` and `teacher`.

## Tests Added or Updated

### New

- `tests/database/school-owner.test.ts` with 8 PGlite checks:
  - owner inherits every administrator permission and adds `ownership.manage`
  - administrator does not have `ownership.manage`
  - `is_school_owner` and `has_school_permission` fail closed across schools
  - administrator cannot suspend, revoke, delete or downgrade the owner
  - administrator cannot reassign `owner_user_id` or create another owner
  - owner cannot reassign ownership through a client write
  - cross-school ownership and membership updates are no-ops under RLS
  - administrator can revoke a teacher without changing protected school records
  - owner can suspend and restore an administrator

### Updated

- `tests/database/harness.ts`
  - sets `request.jwt.claim.role` for `authenticated`, `anon` and `service_role`
- `tests/database/dataexchange.test.ts`
  - expects the owner role to inherit `learner.import`, `learner.export` and `report.export`
- `src/lib/staff/requests.test.ts`
  - covers invitable roles, administrator invitation permission and protected membership targets
- `src/lib/staff/roles.test.ts`
  - covers the owner role label and invitation options

## Documentation Updated

- `docs/DECISIONS.md`
  - recorded D-037 with status, context, decision, reasoning, alternatives and consequences
- `docs/API_DOCUMENTATION.md`
  - documented signup, provisioning, create-school and ownership endpoints
  - updated invite and member-status authorization rules
- `docs/DATABASE_DOCUMENTATION.md`
  - documented `owner_user_id`, `school_owner` and migration status
- `docs/ROLES_IMPLEMENTED.md`
  - added the owner role note
- `docs/AUTH_ROLES_SECURITY_AUDIT.md`
  - corrected stale findings about ownership, provisioning credentials and `create-school`
- `docs/MULTI_AGENT_EXECUTION_LOG.md`
  - added `[Father Log]` and `## Final Quality Gates`

## Verification

Commands run after the implementation:

| Check | Result |
| --- | --- |
| `npm run typecheck` | PASS |
| `npm run lint` | PASS — 0 errors, 60 warnings |
| `npm test` | PASS — 33 files, 477 tests |
| `npm run build` | PASS |
| `git diff --check` | PASS — line-ending notices only, no whitespace errors |
| `node tests/live/apply-pending-migrations.mjs` (dry run) | Listed 8 pending migrations |
| `node tests/live/apply-pending-migrations.mjs --apply` | PASS — applied and recorded migrations `20261129000003`–`20261129000010` |
| Read-only post-apply query | PASS — 8 ledger versions, 1 owner column, 33 owner permissions, 1 `ownership.manage` permission, 2 protection triggers |
| Final dry run | PASS — no pending migrations |

All 60 lint warnings are pre-existing or in other agents' files.

Targeted verification was also run for the owner migration and staff role/request helpers before the full suite.

Not verified: authenticated browser visual/responsive inspection and live API calls against a deployed owner account. The Management API token used from `.env.mgmt.local` had database-query permission but not `project_admin_read`, so the project's display name could not be queried; migration execution and verification succeeded through the database endpoint.

## Commit and Push

- Feature implementation commit: `8d18423 feat: add school owner security boundary`
- Pushed to: `origin/feature/dual-mode-assessment-framework`
- This report and the migration-status documentation updates are included in a follow-up commit.
- Unrelated working-tree changes were left unstaged and untouched, including the Notice Board compact rows and other agents' sidebar/account/portal/results work.

## Risks or Limitations

- Migration `20261129000010_school_owner.sql` has been applied to the non-production Supabase project and its schema/permission/trigger state was confirmed by read-only query. This is not production verification.
- No authenticated browser viewport sweep was performed. Responsive and visual behavior of the owner panel is based on shared layout/CSS and successful build output, not screenshots.
- No live API calls were run against a deployed owner account; the provisioning and ownership routes still need authenticated exercise.
- Ownership transfer is not implemented and is deliberately blocked for authenticated clients.
- The ordinary last-administrator guard from D-029 remains absent.
- Owner routing requires one active membership; D-017 still excludes multi-school membership from the first release.

## User Task

1. Exercise signup/provisioning, owner-only `/dashboard/school`, administrator invite/revoke and cross-school denial with real authenticated accounts in the non-production project.
2. Review and handle the remaining uncommitted changes separately if they belong to another agent or task.
3. Do not apply this migration to production without a separate reviewed deployment decision.
