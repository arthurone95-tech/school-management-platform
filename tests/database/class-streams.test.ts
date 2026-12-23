import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { actAsSystem, createTestDatabase } from "./harness";

/**
 * Class streams migration: parallel active classes at one GES level,
 * stream-aware provisioning, and Basic 7-9 display names.
 */

const SCHOOL_A = "11111111-1111-1111-1111-111111111111";
const SCHOOL_B = "22222222-2222-2222-2222-222222222222";
const SCHOOL_C = "33333333-3333-3333-3333-333333333333";
const SCHOOL_D = "44444444-4444-4444-4444-444444444444";

const MIGRATION = join(
  fileURLToPath(new URL("../../supabase/migrations/", import.meta.url)),
  "20261224000001_class_streams.sql",
);

let db: PGlite;

beforeAll(async () => {
  db = await createTestDatabase();
  await db.exec(`
    insert into public.schools (id, name, code) values
      ('${SCHOOL_A}', 'Alpha Basic', 'ALPHA'),
      ('${SCHOOL_B}', 'Bravo Basic', 'BETA2'),
      ('${SCHOOL_C}', 'Charlie Basic', 'GAMMA'),
      ('${SCHOOL_D}', 'Delta Basic', 'DLTA2');
  `);
});

afterAll(async () => {
  await db.close();
});

async function provision(schoolId: string): Promise<number> {
  await actAsSystem(db);
  const result = await db.query<{ n: number }>(
    `select public.provision_ges_classes('${schoolId}') as n`,
  );
  return result.rows[0]?.n ?? -1;
}

async function classCount(schoolId: string): Promise<number> {
  await actAsSystem(db);
  const result = await db.query<{ n: number }>(
    `select count(*)::int as n from public.classes where school_id = '${schoolId}'`,
  );
  return result.rows[0]?.n ?? -1;
}

describe("class streams", () => {
  it("provisions 14 standard classes and is idempotent", async () => {
    expect(await provision(SCHOOL_A)).toBe(14);
    expect(await provision(SCHOOL_A)).toBe(0);
    expect(await classCount(SCHOOL_A)).toBe(14);
  });

  it("uses Basic 7-9 display names for the jhs keys", async () => {
    await actAsSystem(db);
    const rows = await db.query<{ name: string; ges_level: string }>(
      `select name, ges_level from public.classes
       where school_id = '${SCHOOL_A}' and ges_level in ('jhs1','jhs2','jhs3')
       order by ges_level`,
    );
    expect(rows.rows.map((r) => `${r.ges_level}:${r.name}`)).toEqual([
      "jhs1:Basic 7",
      "jhs2:Basic 8",
      "jhs3:Basic 9",
    ]);
  });

  it("allows two active classes at one level with different streams", async () => {
    await actAsSystem(db);
    await db.exec(`
      insert into public.classes (school_id, name, ges_level, sort_order, stream, is_active)
      values
        ('${SCHOOL_A}', 'Basic 4A', 'basic4', 9, 'A', true),
        ('${SCHOOL_A}', 'Basic 4B', 'basic4', 9, 'B', true);
    `);
    const rows = await db.query<{ n: number }>(
      `select count(*)::int as n from public.classes
       where school_id = '${SCHOOL_A}' and ges_level = 'basic4' and is_active`,
    );
    expect(rows.rows[0]?.n).toBe(3); // base Basic 4 + A + B
  });

  it("refuses a duplicate stream letter at the same level", async () => {
    await actAsSystem(db);
    await expect(
      db.exec(`
        insert into public.classes (school_id, name, ges_level, stream, is_active)
        values ('${SCHOOL_A}', 'Basic 4B duplicate', 'basic4', 'B', true);
      `),
    ).rejects.toThrow(/duplicate key|unique/i);
  });

  it("treats a streamed level as present but still provisions the base class", async () => {
    // School B: only a stream exists before provisioning.
    await actAsSystem(db);
    await db.exec(`
      insert into public.classes (school_id, name, ges_level, sort_order, stream, is_active)
      values ('${SCHOOL_B}', 'Basic 4B', 'basic4', 9, 'B', true);
    `);
    expect(await provision(SCHOOL_B)).toBe(14); // base Basic 4 is created
    expect(await provision(SCHOOL_B)).toBe(0); // now idempotent
    expect(await classCount(SCHOOL_B)).toBe(15);
  });

  it("adopts an existing exact-name class that has no level", async () => {
    await actAsSystem(db);
    await db.exec(`
      insert into public.classes (school_id, name, is_active)
      values ('${SCHOOL_C}', 'Basic 3', true);
    `);
    expect(await provision(SCHOOL_C)).toBe(13);
    expect(await classCount(SCHOOL_C)).toBe(14);
    const row = await db.query<{ ges_level: string | null; sort_order: number | null }>(
      `select ges_level, sort_order from public.classes
       where school_id = '${SCHOOL_C}' and name = 'Basic 3'`,
    );
    expect(row.rows[0]).toEqual({ ges_level: "basic3", sort_order: 8 });
  });

  it("renames legacy JHS classes to Basic 7-9 when the migration runs", async () => {
    await actAsSystem(db);
    await db.exec(`
      insert into public.classes (school_id, name, ges_level, sort_order, is_active)
      values ('${SCHOOL_D}', 'JHS 2', 'jhs2', 13, false);
    `);
    await db.exec(readFileSync(MIGRATION, "utf8"));
    const row = await db.query<{ name: string }>(
      `select name from public.classes
       where school_id = '${SCHOOL_D}' and ges_level = 'jhs2'`,
    );
    expect(row.rows.map((r) => r.name)).toEqual(["Basic 8"]);
  });

  it("keeps schools isolated", async () => {
    await actAsSystem(db);
    const a = await db.query<{ id: string }>(
      `select id from public.classes where school_id = '${SCHOOL_A}' and ges_level = 'basic1'`,
    );
    const b = await db.query<{ id: string }>(
      `select id from public.classes where school_id = '${SCHOOL_B}' and ges_level = 'basic1'`,
    );
    expect(a.rows).toHaveLength(1);
    expect(b.rows).toHaveLength(1);
    expect(a.rows[0]?.id).not.toBe(b.rows[0]?.id);
  });
});
