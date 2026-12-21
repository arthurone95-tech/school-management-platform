# Backup and restore check

This is an operational checklist, not a test that has been run. A backup that
has never been restored is not a verified backup.

## 1. Create a backup

```bash
# SUPABASE_DB_URL is server-only; never commit it or paste it into a report.
node scripts/backup-export.mjs --out backups
```

The script writes `<name>.dump` and a `<name>.dump.manifest.json` with the size
and SHA-256 checksum. The dump contains personal data: keep it in an
access-controlled, git-ignored location and delete it when no longer needed.

## 2. Prepare a scratch database

Never restore over production or the shared development project.

- Create a throwaway PostgreSQL database (a local PostgreSQL instance, or a new
  paid Supabase project used only for the check).
- Use an empty database: restore into a database with existing objects fails or
  mixes data.

## 3. Restore

```bash
pg_restore --dbname "<scratch connection string>" --no-owner --no-privileges backups/<name>.dump
```

`pg_restore` reports errors; a clean restore prints none. Investigate every
error before trusting the backup.

## 4. Verify

- Compare `pg_restore --list backups/<name>.dump | wc -l` with the restored
  object count.
- Check row counts for core tables against the source (schools, learners,
  classes, attendance_records, assessments, assessment_results, report_cards).
- Check that the RLS extension and policies are present:
  `select count(*) from pg_policies where schemaname = 'public';`
- Sign in to a scratch copy of the application pointed at the scratch database
  and confirm one school's data is visible and another school's is not.

## 5. Record

Note the date, dump checksum, restore result and any errors in the deployment
record. Delete the scratch database and the dump when the check is complete.

## Schedule

Run a restore check before go-live, after any migration that changes protected
tables, and at least quarterly while a school is live.
