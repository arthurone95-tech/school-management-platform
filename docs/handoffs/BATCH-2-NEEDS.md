# Batch 2 - Needs From Other Batches / Owners

Batch 2 (`batch-2-owner-billing`) did not edit files owned by other batches.
The following items are outside Batch 2's ownership and need action elsewhere
before the batches are merged.

## 1. Batch 3 - dashboard read-only banner (`src/app/dashboard/layout.tsx`)

The layout is Batch 3-owned. To complete the read-only experience, render a
banner **only** on the dashboard overview and on `/dashboard/plan` when the
school is read-only/expired/suspended/cancelled or over its learner limit.

- Licence state is available server-side via `getSchoolLicenceState` and
  `isReadOnlyLicence` in `src/lib/server/licensing.ts`.
- Messages: `READ_ONLY_MESSAGE`, `LEARNER_LIMIT_MESSAGE` in the same module.
- Do not show the banner on every dashboard page.

## 2. Batch 3 - `/contact` page

The landing page now links "Contact us" to `/contact`. That page is Batch 3
work; until it is merged the link will 404 on this branch. No Batch 2 change is
required once `/contact` exists.

## 3. Pre-existing lint errors (not Batch 2 files)

`npm run lint` reports errors in files Batch 2 does not own, present on the base
branch before this work:

- `src/app/portal/timetable/timetable-client.tsx` - `react-hooks/set-state-in-effect`.
- `src/components/portal-shell.tsx` - `react-hooks/set-state-in-effect`.

They are unrelated to Batch 2 and were deliberately left untouched to respect
file ownership. Batch 2's own files lint with zero errors.

## 4. Owner environment configuration

The deployment owner must set `PLATFORM_OWNER_USER_IDS` and/or
`PLATFORM_OWNER_EMAILS` (see `.env.example`), and the owner account must have
MFA enrolled, or `/owner` and its API routes will deny access.
