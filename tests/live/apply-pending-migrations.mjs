// Applies every version-controlled migration that is not yet recorded in the
// dev project's schema_migrations ledger, in filename order.
//
// Dry run by default:
//   node tests/live/apply-pending-migrations.mjs
//
// Apply once after reviewing the plan:
//   node tests/live/apply-pending-migrations.mjs --apply
//
// Requires SUPABASE_MGMT_TOKEN and SUPABASE_MGMT_PROJECT_REF in the environment.
// The token is never printed or persisted by this script.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";

import { mgmtFetch } from "./mgmt.mjs";

const MIGRATIONS_DIR = fileURLToPath(
  new URL("../../supabase/migrations/", import.meta.url),
);
const LOCAL_MGMT_ENV = fileURLToPath(
  new URL("../../.env.mgmt.local", import.meta.url),
);

// Optional local secret file. It is covered by the repository's `.env.*`
// ignore rule and is never printed or committed.
function loadLocalMgmtEnv() {
  if (!existsSync(LOCAL_MGMT_ENV)) return;
  const text = readFileSync(LOCAL_MGMT_ENV, "utf8");
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const separator = trimmed.indexOf("=");
    if (separator <= 0) continue;
    const key = trimmed.slice(0, separator).trim();
    if (key !== "SUPABASE_MGMT_TOKEN" && key !== "SUPABASE_MGMT_PROJECT_REF") {
      continue;
    }
    if (process.env[key]) continue;
    const value = trimmed
      .slice(separator + 1)
      .trim()
      .replace(/^(["'])(.*)\1$/, "$2");
    if (value) process.env[key] = value;
  }
}

loadLocalMgmtEnv();

function fail(message) {
  console.error(`apply-pending-migrations: ${message}`);
  process.exit(1);
}

function migrationName(fileName) {
  const match = /^(\d+)_(.+)\.sql$/.exec(fileName);
  if (!match) {
    fail(`migration files must be named <UTC timestamp>_<description>.sql: ${fileName}`);
  }
  return { version: match[1], name: fileName };
}

async function ledgerVersions() {
  const rows = await mgmtFetch("/database/query", "POST", {
    query: `select version from supabase_migrations.schema_migrations order by version`,
  });
  if (!Array.isArray(rows)) {
    fail("could not read supabase_migrations.schema_migrations");
  }
  return new Set(rows.map((row) => String(row.version)));
}

function statementsFor(sql) {
  return sql
    .split(";")
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
}

async function recordMigration(version, name, sql) {
  const escapedVersion = version.replaceAll("'", "''");
  const escapedName = name.replaceAll("'", "''");
  const escapedStatements = JSON.stringify(statementsFor(sql)).replaceAll("'", "''");
  await mgmtFetch("/database/query", "POST", {
    query: `insert into supabase_migrations.schema_migrations (version, statements, name)
            values ('${escapedVersion}', (select array_agg(t) from jsonb_array_elements_text('${escapedStatements}'::jsonb) as e(t)), '${escapedName}')`,
  });
}

async function main() {
  const apply = process.argv.includes("--apply");
  const applied = await ledgerVersions();

  const pending = readdirSync(MIGRATIONS_DIR)
    .filter((fileName) => fileName.endsWith(".sql"))
    .sort()
    .map((fileName) => ({ ...migrationName(fileName), fileName }))
    .filter((migration) => !applied.has(migration.version));

  if (pending.length === 0) {
    console.log("No pending migrations. The ledger matches the local migration files.");
    return;
  }

  console.log(`Pending migrations (${pending.length}):`);
  for (const migration of pending) {
    console.log(`  ${migration.version}  ${migration.name}`);
  }

  if (!apply) {
    console.log("Dry run only. Re-run with --apply to execute and record them.");
    return;
  }

  for (const migration of pending) {
    const filePath = join(MIGRATIONS_DIR, migration.fileName);
    const sql = readFileSync(filePath, "utf8").trim();
    if (!sql) fail(`empty migration file: ${migration.fileName}`);

    console.log(`applying ${migration.version} (${migration.name})`);
    // One Management API query per file, preserving the existing apply helper's
    // behaviour. Stop immediately on failure so a later migration is not run
    // against an unknown schema.
    await mgmtFetch("/database/query", "POST", { query: sql });
    await recordMigration(migration.version, migration.name, sql);
  }

  const finalLedger = await ledgerVersions();
  const missing = pending.filter((migration) => !finalLedger.has(migration.version));
  if (missing.length > 0) {
    fail(`migrations ran but were not recorded: ${missing.map((m) => m.version).join(", ")}`);
  }
  console.log(`applied and recorded ${pending.length} migration(s).`);
}

main().catch((error) => {
  fail(error.message ?? String(error));
});
