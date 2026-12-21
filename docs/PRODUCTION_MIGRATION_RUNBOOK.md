# Production Migration Runbook

**Status:** Operational procedure. Follow it for every migration applied to a
production Supabase project.

Applying a migration to production is a consequential action: it requires
explicit approval from the project owner before it starts (see
`AUTOMATION_WORKFLOW.md` 4).

## 1. Before you start

- [ ] The change is reviewed and merged on the agreed branch; migrations are
      new files in `supabase/migrations/` (never edits to applied migrations).
- [ ] The migration has been applied successfully to a local PGlite test run:
      `npx vitest run tests/database`.
- [ ] The full suite passes: `npm run typecheck`, `npm run lint`, `npm test`.
- [ ] The target project is confirmed (production ref, not staging/dev).
- [ ] A fresh backup exists (see `scripts/backup-export.mjs`) and a restore has
      been checked at least once (`scripts/restore-check.md`).
- [ ] The school has been told about any user-visible downtime or change.
- [ ] Someone is available to watch the application for 30 minutes afterwards.

## 2. Review the pending migrations

1. List what is pending against the linked project (read-only):
   `npx supabase migration list --linked`
2. Read every pending file. Look for:
   - destructive statements (`drop`, `delete`, `truncate`, `alter column ... type`)
   - table rewrites or long locks on large tables
   - changes to RLS policies or grants
   - personal-data changes (erasure, retention, export)
3. If anything is destructive or unclear, stop and get approval plus a
   recovery plan before continuing.

## 3. Apply

1. Back up first:
   `node scripts/backup-export.mjs --out backups`
   Record the printed SHA-256 checksum in the deployment record.
2. Apply only what was reviewed:
   `npx supabase db push --linked`
   (Do not use `--include-all` or repair flags without approval.)
3. Watch the output. Stop on the first error; do not re-run blindly.

## 4. Verify after applying

- `npx supabase migration list --linked` shows the new migration applied.
- RLS is still enabled on protected tables:
  `select relname, relrowsecurity from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity;`
  (should return no protected table)
- New policies/functions exist as designed, e.g.
  `select proname from pg_proc where pronamespace = 'public'::regnamespace and proname = 'erase_learner_personal_data';`
- Sign in as a test school user and exercise one read and one write of the
  affected feature.
- Confirm a second school cannot see the first school's data (cross-school
  isolation) for any new table or function.
- Check the application logs for new errors for 30 minutes.

## 5. If it fails

1. Stop. Do not attempt ad-hoc SQL fixes on production.
2. Capture the exact error and the migration filename.
3. If the database is inconsistent, restore the backup from step 3 into a
   scratch project first and verify the restore; restoring production needs
   explicit approval.
4. Write down what happened and what was verified in the deployment record.

## 6. Record

Update the deployment record with: date, migration files, approver, backup
checksum, verification results, and any follow-up work.
