import { readFileSync } from "node:fs";
import { join } from "node:path";

import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { actAsServiceRole, actAsUser, createTestDatabase } from "./harness";

const MIGRATION_FILE = "20261220000001_custom_assessment_pause.sql";

/**
 * Verifies `20261220000001_custom_assessment_pause.sql`.
 *
 * The switch is a per-school, server-only exception to the paused custom
 * framework. Existing custom schools are preserved; an administrator cannot
 * bypass the pause through direct database writes, but the service role can
 * restore the earlier behaviour for one school.
 */

const ALLOWED_CUSTOM_SCHOOL = "22222222-2222-4222-8222-222222222222";
const NEW_SCHOOL = "33333333-3333-4333-8333-333333333333";
const USER = "44444444-4444-4444-8444-444444444444";

let db: PGlite;

beforeAll(async () => {
  // Stop before the pause migration so pre-existing custom data can be seeded
  // exactly as it was on production, then verify the migration's backfill.
  db = await createTestDatabase({ before: MIGRATION_FILE });
  await db.exec(`
    insert into auth.users (id) values ('${USER}');
    insert into public.schools (id, name, code, assessment_mode)
    values ('${ALLOWED_CUSTOM_SCHOOL}', 'Existing Custom School', 'ABCD1234', 'custom');
  `);
  await db.exec(readFileSync(join(process.cwd(), "supabase", "migrations", MIGRATION_FILE), "utf8"));
  await db.exec(`
    insert into public.schools (id, name, code)
    values ('${NEW_SCHOOL}', 'New GES School', 'EFGH1234');
    insert into public.school_members (id, school_id, user_id, role, status)
    values ('66666666-6666-4666-8666-666666666666', '${NEW_SCHOOL}', '${USER}', 'school_administrator', 'active');
  `);
});

afterAll(async () => {
  await db.close();
});

async function schoolState(id: string): Promise<{
  mode: string;
  allowed: boolean;
}> {
  const result = await db.query<{ mode: string; allowed: boolean }>(
    `select assessment_mode as mode, custom_assessment_allowed as allowed
     from public.schools where id = $1`,
    [id],
  );
  const row = result.rows[0];
  if (!row) throw new Error("The school row is missing.");
  return { mode: row.mode, allowed: row.allowed };
}

describe("custom assessment pause", () => {
  it("backfills only schools already in custom mode", async () => {
    await expect(schoolState(ALLOWED_CUSTOM_SCHOOL)).resolves.toEqual({
      mode: "custom",
      allowed: true,
    });
    await expect(schoolState(NEW_SCHOOL)).resolves.toEqual({
      mode: "ges_standard",
      allowed: false,
    });
  });

  it("blocks a signed-in administrator from both the flag and custom mode", async () => {
    await actAsUser(db, USER);
    await expect(
      db.exec(`
        update public.schools
        set custom_assessment_allowed = true
        where id = '${NEW_SCHOOL}';
      `),
    ).rejects.toThrow(/platform owner/);
    await expect(
      db.exec(`
        update public.schools
        set assessment_mode = 'custom'
        where id = '${NEW_SCHOOL}';
      `),
    ).rejects.toThrow(/paused for this school/);
    await expect(
      db.exec(`
        insert into public.schools (id, name, code, assessment_mode, custom_assessment_allowed)
        values ('55555555-5555-4555-8555-555555555555', 'Bad New School', 'WXYT1234', 'custom', true);
      `),
    ).rejects.toThrow(/platform owner/);
    await expect(schoolState(NEW_SCHOOL)).resolves.toEqual({
      mode: "ges_standard",
      allowed: false,
    });
  });

  it("lets the service role re-enable custom for one school, then GES again", async () => {
    await actAsServiceRole(db);
    await db.exec(`
      update public.schools
      set custom_assessment_allowed = true
      where id = '${NEW_SCHOOL}';
    `);
    await db.exec(`
      update public.schools
      set assessment_mode = 'custom',
          assessment_mode_selected_at = now()
      where id = '${NEW_SCHOOL}';
    `);
    await expect(schoolState(NEW_SCHOOL)).resolves.toEqual({
      mode: "custom",
      allowed: true,
    });

    await db.exec(`
      update public.schools
      set assessment_mode = 'ges_standard'
      where id = '${NEW_SCHOOL}';
    `);
    await expect(schoolState(NEW_SCHOOL)).resolves.toEqual({
      mode: "ges_standard",
      allowed: true,
    });
  });

  it("keeps previously allowed schools on custom after further updates", async () => {
    await actAsServiceRole(db);
    await db.exec(`
      update public.schools
      set assessment_mode_selected_at = now()
      where id = '${ALLOWED_CUSTOM_SCHOOL}';
    `);
    await expect(schoolState(ALLOWED_CUSTOM_SCHOOL)).resolves.toEqual({
      mode: "custom",
      allowed: true,
    });
  });
});
