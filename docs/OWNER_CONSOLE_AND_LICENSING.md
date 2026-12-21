# Owner Console and Per-School Licensing

**Status:** Implemented on branch `batch-2-owner-billing` (Batch 2).
**Related decisions:** D-049 (custom grading pause), the 2026-12-20 direction in
`docs/README.md`, and the multi-tenant rules in `AGENTS.md` 4-6.

This document describes how platform-owner administration and per-school
licensing work. It records behaviour that is implemented in code; anything not
listed here should be treated as not yet built.

## 1. Who may create a school

Only the platform owner. Public self-service sign-up (`/signup`,
`POST /api/signup`) and the secret-key provisioning routes
(`POST /api/admin/create-school`, `POST /api/admin/provision-school`) have been
removed. A school is created from the owner console at `/owner`, and the school
owner is onboarded through the existing single-use staff invitation link.

The landing page now sends "Contact us" to `/contact` (the contact page is
owned by Batch 3) instead of offering a sign-up button.

## 2. Owner identity and MFA

- Owner identity is configured **server-side only** through
  `PLATFORM_OWNER_USER_IDS` (comma-separated Supabase user ids). If it is not
  set, access is denied (fail closed). These are identifiers, not secrets.
  Email addresses are deliberately not accepted: an email is a weaker identity
  than a user id.
- `resolveOwnerAccess` verifies the session with the auth server, checks the
  allow-list, then requires **MFA at AAL2**
  (`mfa.getAuthenticatorAssuranceLevel`). An owner without an enrolled second
  factor is refused.
- The page gate on `/owner` is convenience only. Every owner API route repeats
  the same check, and privileged work uses the server-only service key.

## 3. Owner console

`/owner` shows only platform-level metadata: school name, code, plan, learner
limit, active/total learner counts, subscription status, expiry and read-only
flag. It never exposes learner, guardian or teacher personal records.

API surface (all owner-gated and MFA-gated):

- `GET /api/owner/schools` - list schools with counts.
- `POST /api/owner/schools/create` - create a school, its initial licence
  history row, the owner membership and an activation link. School creation is
  all-or-nothing: a failure rolls back the rows it wrote.
- `POST /api/owner/schools/[schoolId]/licence` - update a school's plan,
  learner limit, status, expiry and read-only flag, and append a licence
  history row.

## 4. Licensing model

`public.schools` carries the current licence state:

| Column | Meaning |
| --- | --- |
| `plan_name` | Commercial plan label (default `pilot_free`). |
| `learner_limit` | Maximum **active** learners; `NULL` means no limit. |
| `subscription_status` | `active`, `grace`, `expired`, `suspended`, `cancelled`. |
| `licence_expires_on` | End of the paid/licensed period. |
| `read_only` | Explicit manual read-only switch. |

`public.school_licences` records owner-entered history (plan, limit, period,
amount paid, currency, payment reference, note, who recorded it). It is
server-only: RLS is enabled with no `anon`/`authenticated` policies, and only
`service_role` is granted access.

A school is effectively **read-only** when `read_only` is true, when the status
is `expired`/`suspended`/`cancelled`, or when `licence_expires_on` is in the
past. `grace` is not read-only.

## 5. Enforcement

Two layers enforce the licence:

1. **Database (authoritative).** `public.school_write_allowed(school_id,
   permission)` decides whether a write is allowed.
   `has_school_permission` keeps its original signature and membership/role
   check but also requires `school_write_allowed`. Approved data-rights
   operations remain available in read-only mode: any `*.read` permission, any
   `*.export` permission, and `learner.erase`. A `before insert or update of
   status, school_id` trigger on `learners`
   (`enforce_school_learner_limit`) rejects new active learners and
   inactive-to-active reactivations when the school is read-only or at its
   limit. It never blocks deactivation or updates that keep a learner inactive.
2. **Server routes (friendly errors).** `resolveSchoolAccess` returns a clear
   read-only message instead of a bare "Not permitted", and the learner
   create/import/reactivate routes call `guardLearnerCreate` to return
   `learner_limit_reached`/`subscription_read_only` style messages.

The licence columns on `schools` are protected by the
`protect_school_licence_columns` trigger: a school administrator with
`school.manage` can edit ordinary school settings but cannot raise the learner
limit, clear read-only, change status or extend expiry. Only service-role server
code (the owner console) and migrations may change them.

`school_active_learner_count(school_id)` is a security-definer function that
returns the active count to active members (and null otherwise), so the Plan page
works for every role and in read-only mode without exposing learner rows.

Reads and exports continue to work while a school is read-only.

## 6. Pages

- `/dashboard/plan` ("Plan & usage" in the sidebar) shows the caller's own
  school plan, active learners vs limit, status, expiry and read-only mode.
  Any active member may view it, including in read-only mode.
- The read-only banner placement on the dashboard overview is handled with the
  dashboard layout, which is owned by Batch 3 (see
  `docs/handoffs/BATCH-2-NEEDS.md`).

## 7. Migrations

- `20261222000001_school_licensing.sql` - licence columns, constraints,
  `school_licences` table and backfill.
- `20261222000002_school_write_gate.sql` - `school_write_allowed`,
  `has_school_permission` redefinition and the learner-limit trigger.

Migrations are applied in filename order by the platform owner. They were
validated locally with PGlite only; they have **not** been applied to a live
Supabase project from this branch.

## 8. Tests

- `tests/database/school-licensing.test.ts` - two-school isolation, learner
  limit, reactivation vs deactivation, read-only reads/exports, expired and
  suspended/cancelled statuses, member-only active count, and protection of the
  licence columns from school administrators.
- `tests/unit/school-licensing.test.ts` - school-code/owner input validation
  and read-only state derivation.
