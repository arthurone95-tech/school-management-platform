import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { actAsSystem, createTestDatabase } from "./harness";

/**
 * Promotion migration: the applied-class marker, its same-school composite
 * foreign key, and the promotion.apply permission (owner/administrator only).
 */

const SCHOOL_A = "11111111-1111-1111-1111-111111111111";
const SCHOOL_B = "22222222-2222-2222-2222-222222222222";
const CLASS_A = "aaaaaaaa-4444-4000-8000-000000000001";
const CLASS_B = "bbbbbbbb-4444-4000-8000-000000000001";
const LEARNER_A = "aaaaaaaa-5555-4000-8000-000000000001";

let db: PGlite;

beforeAll(async () => {
  db = await createTestDatabase();
  await db.exec(`
    insert into public.schools (id, name, code) values
      ('${SCHOOL_A}', 'Alpha Basic', 'ALPHA'),
      ('${SCHOOL_B}', 'Bravo Basic', 'BETA2');
    insert into public.classes (id, school_id, name, ges_level) values
      ('${CLASS_A}', '${SCHOOL_A}', 'Basic 4', 'basic4'),
      ('${CLASS_B}', '${SCHOOL_B}', 'Basic 4', 'basic4');
    insert into public.learners (
      id, school_id, registration_number, first_name, last_name, gender,
      date_of_birth, residential_address, guardian_phone, username
    ) values (
      '${LEARNER_A}', '${SCHOOL_A}', 'A-001', 'Ama', 'Owusu', 'female',
      '2015-03-02', '1 Alpha Street', '+233200000001', 'ama.owusu'
    );
  `);
});

afterAll(async () => {
  await db.close();
});

describe("promotion migration", () => {
  it("adds the applied markers to report cards", async () => {
    await actAsSystem(db);
    const rows = await db.query<{ column_name: string }>(
      `select column_name from information_schema.columns
       where table_schema = 'public' and table_name = 'report_cards'
         and column_name in ('promotion_applied_at', 'promotion_applied_class_id')
       order by column_name`,
    );
    expect(rows.rows.map((row) => row.column_name)).toEqual([
      "promotion_applied_at",
      "promotion_applied_class_id",
    ]);
  });

  it("seeds promotion.apply for owners and administrators only", async () => {
    await actAsSystem(db);
    const rows = await db.query<{ role: string }>(
      `select role from public.role_permissions
       where permission = 'promotion.apply' order by role`,
    );
    expect(rows.rows.map((row) => row.role)).toEqual([
      "school_administrator",
      "school_owner",
    ]);
    const teacher = await db.query<{ n: number }>(
      `select count(*)::int as n from public.role_permissions
       where permission = 'promotion.apply' and role = 'teacher'`,
    );
    expect(teacher.rows[0]?.n).toBe(0);
  });

  it("refuses a promotion target from another school", async () => {
    await actAsSystem(db);
    await expect(
      db.exec(`
        insert into public.report_cards (school_id, learner_id, class_id, promotion_applied_class_id)
        values ('${SCHOOL_A}', '${LEARNER_A}', '${CLASS_A}', '${CLASS_B}');
      `),
    ).rejects.toThrow(/foreign key|violates/i);
  });

  it("accepts a target in the same school", async () => {
    await actAsSystem(db);
    await db.exec(`
      insert into public.report_cards (school_id, learner_id, class_id, promotion_applied_class_id)
      values ('${SCHOOL_A}', '${LEARNER_A}', '${CLASS_A}', '${CLASS_A}');
    `);
    const rows = await db.query<{ n: number }>(
      `select count(*)::int as n from public.report_cards
       where school_id = '${SCHOOL_A}' and promotion_applied_class_id = '${CLASS_A}'`,
    );
    expect(rows.rows[0]?.n).toBe(1);
  });
});
