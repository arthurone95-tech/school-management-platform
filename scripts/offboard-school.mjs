#!/usr/bin/env node
/**
 * Offboards one school: exports its rows, then (only with confirmation)
 * deactivates its memberships and marks it cancelled/read-only.
 *
 * Usage:
 *   node scripts/offboard-school.mjs --school <school code> [--out <dir>]
 *   node scripts/offboard-school.mjs --school <school code> --apply --confirm <school code>
 *
 * Required environment (server-only, never printed):
 *   NEXT_PUBLIC_SUPABASE_URL
 *   SUPABASE_SECRET_KEY
 *
 * Nothing is deleted. A full database backup (scripts/backup-export.mjs) should
 * be taken first; the JSON export here is a readable convenience copy.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { createClient } from "@supabase/supabase-js";

function parseArgs(argv) {
  const args = { school: null, out: "backups/offboard", apply: false, confirm: null };
  for (let i = 0; i < argv.length; i += 1) {
    const value = argv[i];
    if (value === "--school") { args.school = argv[i + 1]; i += 1; }
    else if (value === "--out") { args.out = argv[i + 1]; i += 1; }
    else if (value === "--apply") { args.apply = true; }
    else if (value === "--confirm") { args.confirm = argv[i + 1]; i += 1; }
    else if (value === "--help" || value === "-h") {
      console.log("Usage: node scripts/offboard-school.mjs --school <code> [--out <dir>] [--apply --confirm <code>]");
      process.exit(0);
    } else {
      console.error(`Unknown argument: ${value}`);
      process.exit(2);
    }
  }
  if (!args.school) {
    console.error("--school <school code> is required.");
    process.exit(2);
  }
  return args;
}

const args = parseArgs(process.argv.slice(2));
const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
const secret = process.env.SUPABASE_SECRET_KEY?.trim();
if (!url || !secret) {
  console.error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY must be set (values are never printed).");
  process.exit(1);
}

const supabase = createClient(url, secret, {
  auth: { persistSession: false, autoRefreshToken: false },
});

// Tables exported for the school. `key` is the column that carries the school.
const TABLES = [
  { table: "schools", key: "id", byId: true },
  { table: "school_members", key: "school_id" },
  { table: "school_agreements", key: "school_id" },
  { table: "school_retention_settings", key: "school_id" },
  { table: "classes", key: "school_id" },
  { table: "subjects", key: "school_id" },
  { table: "terms", key: "school_id" },
  { table: "academic_years", key: "school_id" },
  { table: "learners", key: "school_id" },
  { table: "learner_class_placements", key: "school_id" },
  { table: "attendance_sessions", key: "school_id" },
  { table: "attendance_records", key: "school_id" },
  { table: "assessments", key: "school_id" },
  { table: "assessment_results", key: "school_id" },
  { table: "report_cards", key: "school_id" },
  { table: "notices", key: "school_id" },
];

async function fetchAll(table, key, value) {
  const rows = [];
  const pageSize = 1000;
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabase
      .from(table)
      .select("*")
      .eq(key, value)
      .range(from, from + pageSize - 1);
    if (error) throw new Error(`${table}: ${error.message}`);
    rows.push(...(data ?? []));
    if (!data || data.length < pageSize) break;
  }
  return rows;
}

const { data: school, error: schoolError } = await supabase
  .from("schools")
  .select("id, name, code, subscription_status, read_only")
  .eq("code", args.school)
  .maybeSingle();

if (schoolError) {
  console.error(`Could not read the school: ${schoolError.message}`);
  process.exit(1);
}
if (!school) {
  console.error(`No school found with code "${args.school}".`);
  process.exit(1);
}

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const outDir = resolve(args.out, `${school.code}-${stamp}`);
mkdirSync(outDir, { recursive: true });

const manifest = { schoolCode: school.code, exportedAt: new Date().toISOString(), tables: {} };
for (const { table, key, byId } of TABLES) {
  const rows = await fetchAll(table, key, school.id);
  writeFileSync(join(outDir, `${table}.json`), JSON.stringify(rows, null, 2));
  manifest.tables[table] = rows.length;
  console.log(`${table}: ${rows.length} row(s)`);
}
writeFileSync(join(outDir, "manifest.json"), JSON.stringify(manifest, null, 2));
console.log(`Export written to ${outDir}`);

if (!args.apply) {
  console.log("Dry run only. Nothing was changed. Re-run with --apply --confirm <school code> to offboard.");
  process.exit(0);
}
if (args.confirm !== school.code) {
  console.error(`Refusing to offboard: --confirm must exactly match the school code "${school.code}".`);
  process.exit(1);
}

const { error: schoolUpdateError } = await supabase
  .from("schools")
  .update({ subscription_status: "cancelled", read_only: true })
  .eq("id", school.id);
if (schoolUpdateError) {
  console.error(`Could not mark the school cancelled: ${schoolUpdateError.message}`);
  process.exit(1);
}

const { error: membersError } = await supabase
  .from("school_members")
  .update({ status: "inactive" })
  .eq("school_id", school.id);
if (membersError) {
  console.error(`School marked cancelled, but memberships could not be deactivated: ${membersError.message}`);
  process.exit(1);
}

await supabase.from("audit_events").insert({
  school_id: school.id,
  action: "school.offboarded",
  target_table: "schools",
  target_id: school.id,
  details: { export_directory_created: true },
});

console.log("School offboarded: memberships inactive, school cancelled and read-only. No rows were deleted.");
