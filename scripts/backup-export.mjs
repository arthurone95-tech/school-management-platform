#!/usr/bin/env node
/**
 * Creates a full logical database backup with pg_dump.
 *
 * Usage:
 *   node scripts/backup-export.mjs [--out <directory>]
 *
 * Required environment (server-only, never printed):
 *   SUPABASE_DB_URL   PostgreSQL connection URL for the project to back up.
 *
 * The URL is split into the standard libpq variables for the child process so
 * it never appears in the process argument list or in this script's output.
 * The resulting dump contains personal data: it is written under a
 * git-ignored directory and must be stored and destroyed securely.
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";

function parseArgs(argv) {
  const args = { out: "backups" };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--out") {
      args.out = argv[i + 1];
      i += 1;
    } else if (argv[i] === "--help" || argv[i] === "-h") {
      console.log("Usage: node scripts/backup-export.mjs [--out <directory>]");
      process.exit(0);
    } else {
      console.error(`Unknown argument: ${argv[i]}`);
      process.exit(2);
    }
  }
  return args;
}

const args = parseArgs(process.argv.slice(2));
const dbUrl = process.env.SUPABASE_DB_URL?.trim();

if (!dbUrl) {
  console.error(
    "SUPABASE_DB_URL is not set. Provide the project's PostgreSQL connection URL in the environment (it is never printed).",
  );
  process.exit(1);
}

let parsed;
try {
  parsed = new URL(dbUrl);
} catch {
  console.error("SUPABASE_DB_URL is not a valid connection URL.");
  process.exit(1);
}

if (parsed.protocol !== "postgres:" && parsed.protocol !== "postgresql:") {
  console.error("SUPABASE_DB_URL must be a postgres:// or postgresql:// URL.");
  process.exit(1);
}

const version = spawnSync("pg_dump", ["--version"], { encoding: "utf8" });
if (version.error) {
  console.error(
    "pg_dump was not found on PATH. Install the PostgreSQL client tools for your platform and retry.",
  );
  process.exit(1);
}

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const outDir = resolve(args.out);
mkdirSync(outDir, { recursive: true });
const dumpPath = join(outDir, `school-management-${stamp}.dump`);

// Strip the scheme and pass pieces through libpq environment variables so the
// credential never lands in argv, logs or shell history.
const pgEnv = {
  ...process.env,
  PGHOST: parsed.hostname,
  PGPORT: parsed.port || "5432",
  PGUSER: decodeURIComponent(parsed.username || "postgres"),
  PGPASSWORD: decodeURIComponent(parsed.password || ""),
  PGDATABASE: parsed.pathname.replace(/^\//, "") || "postgres",
};
if (parsed.searchParams.get("sslmode")) {
  pgEnv.PGSSLMODE = parsed.searchParams.get("sslmode");
}
delete pgEnv.SUPABASE_DB_URL;

const dump = spawnSync(
  "pg_dump",
  [
    "--format=custom",
    "--no-owner",
    "--no-privileges",
    "--file",
    dumpPath,
  ],
  { env: pgEnv, encoding: "utf8" },
);

function redact(text) {
  return String(text ?? "")
    .replaceAll(dbUrl, "[redacted connection URL]")
    .replaceAll(decodeURIComponent(parsed.password || ""), "[redacted password]");
}

if (dump.status !== 0) {
  console.error("The backup failed.");
  console.error(redact(dump.stderr || dump.stdout || ""));
  process.exit(dump.status ?? 1);
}

const bytes = readFileSync(dumpPath);
const manifest = {
  file: dumpPath.split(/[\\/]/).pop(),
  createdAt: new Date().toISOString(),
  bytes: bytes.byteLength,
  sha256: createHash("sha256").update(bytes).digest("hex"),
  format: "pg_dump custom",
};
const manifestPath = `${dumpPath}.manifest.json`;
writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));

console.log(`Backup written: ${dumpPath}`);
console.log(`Manifest written: ${manifestPath}`);
console.log(`Size: ${manifest.bytes} bytes`);
console.log(`SHA-256: ${manifest.sha256}`);
console.log("Store the dump securely: it contains school and learner personal data.");
