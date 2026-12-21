import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { actAsSystem, actAsUser, createTestDatabase } from "./harness";

/**
 * Verifies the per-school licensing / read-only migration against the local
 * PGlite database. PGlite is not Supabase, so these checks supplement rather
 * than replace verification against a real non-production Supabase project.
 */

const SCHOOL_A = "11111111-1111-1111-1111-111111111111";
const SCHOOL_B = "22222222-2222-2222-2222-222222222222";

const OWNER_A = "aaaaaaaa-0000-4000-8000-000000000001";
const OWNER_B = "bbbbbbbb-0000-4000-8000-000000000001";

const OWNER_MEMBERSHIP_A = "aaaaaaaa-3333-4000-8000-000000000001";
const OWNER_MEMBERSHIP_B = "bbbbbbbb-3333-4000-8000-000000000001";

const OUTSIDER = "cccccccc-0000-4000-8000-000000000001";

let db: PGlite;

beforeAll(async () => {
  db = await createTestDatabase();

  await db.exec(`
    insert into public.schools (id, name, code) values
      ('${SCHOOL_A}', 'Alpha Basic School', 'ALPHA01'),
      ('${SCHOOL_B}', 'Brave Basic School', 'BRAVE12');

    insert into auth.users (id) values ('${OWNER_A}'), ('${OWNER_B}'), ('${OUTSIDER}');

    insert into public.school_members (id, school_id, user_id, role, status) values
      ('${OWNER_MEMBERSHIP_A}', '${SCHOOL_A}', '${OWNER_A}', 'school_owner', 'active'),
      ('${OWNER_MEMBERSHIP_B}', '${SCHOOL_B}', '${OWNER_B}', 'school_owner', 'active');
  `);
});

afterAll(async () => {
  await db.close();
});

beforeEach(async () => {
  await actAsSystem(db);
  await db.exec(`
    delete from public.learners;
    update public.schools
      set read_only = false,
          subscription_status = 'active',
          learner_limit = null,
          licence_expires_on = null
      where id in ('${SCHOOL_A}', '${SCHOOL_B}');
  `);
});

let nextId = 0;

async function insertLearner(
  schoolId: string,
  status: "active" | "inactive" = "active",
): Promise<string> {
  nextId += 1;
  const n = nextId;
  const id = `dddddddd-0000-4000-8000-${String(n).padStart(12, "0")}`;
  await db.query(
    `insert into public.learners (
       id, school_id, registration_number, first_name, last_name, gender,
       date_of_birth, residential_address, guardian_phone, username, status
     ) values ($1, $2, $3, 'Test', 'Learner', 'female', '2015-01-01',
       '1 Test Street', '+233200000000', $4, $5)`,
    [id, schoolId, `R-${n}`, `test.learner${n}`, status],
  );
  return id;
}

async function canDo(
  userId: string,
  permission: string,
  schoolId: string,
): Promise<boolean> {
  await actAsUser(db, userId);
  const result = await db.query<{ value: boolean }>(
    `select public.has_school_permission($1, $2) as value`,
    [schoolId, permission],
  );
  return result.rows[0]?.value === true;
}

describe("school licensing and read-only gate", () => {
  it("allows normal writes for an active, unlimited school", async () => {
    await expect(insertLearner(SCHOOL_A)).resolves.toBeTruthy();
    expect(await canDo(OWNER_A, "learner.create", SCHOOL_A)).toBe(true);
    expect(await canDo(OWNER_A, "learner.read", SCHOOL_A)).toBe(true);
  });

  it("blocks new active learners at the learner limit", async () => {
    await db.exec(
      `update public.schools set learner_limit = 1 where id = '${SCHOOL_A}'`,
    );

    const first = await insertLearner(SCHOOL_A);
    await expect(insertLearner(SCHOOL_A)).rejects.toThrow(
      /Learner limit reached/,
    );

    // Deactivation frees a slot.
    await db.query(`update public.learners set status = 'inactive' where id = $1`, [
      first,
    ]);
    await expect(insertLearner(SCHOOL_A)).resolves.toBeTruthy();
  });

  it("blocks reactivation but never deactivation when over the limit", async () => {
    await db.exec(
      `update public.schools set learner_limit = 1 where id = '${SCHOOL_A}'`,
    );
    const inactive = await insertLearner(SCHOOL_A, "inactive");
    await insertLearner(SCHOOL_A);

    await expect(
      db.query(`update public.learners set status = 'active' where id = $1`, [
        inactive,
      ]),
    ).rejects.toThrow(/Learner limit reached/);
  });

  it("keeps reads and exports available while blocking normal writes in read-only mode", async () => {
    await db.exec(
      `update public.schools set read_only = true where id = '${SCHOOL_B}'`,
    );

    expect(await canDo(OWNER_B, "learner.read", SCHOOL_B)).toBe(true);
    expect(await canDo(OWNER_B, "learner.export", SCHOOL_B)).toBe(true);
    expect(await canDo(OWNER_B, "report.export", SCHOOL_B)).toBe(true);
    expect(await canDo(OWNER_B, "learner.create", SCHOOL_B)).toBe(false);
    expect(await canDo(OWNER_B, "learner.update", SCHOOL_B)).toBe(false);
    expect(await canDo(OWNER_B, "member.manage", SCHOOL_B)).toBe(false);

    await expect(insertLearner(SCHOOL_B)).rejects.toThrow(/read-only mode/);
  });

  it("treats an expired licence as read-only", async () => {
    await db.exec(`
      update public.schools
      set licence_expires_on = current_date - 1
      where id = '${SCHOOL_B}';
    `);

    expect(await canDo(OWNER_B, "learner.read", SCHOOL_B)).toBe(true);
    expect(await canDo(OWNER_B, "learner.create", SCHOOL_B)).toBe(false);
    await expect(insertLearner(SCHOOL_B)).rejects.toThrow(/read-only mode/);
  });

  it("treats suspended and cancelled subscriptions as read-only", async () => {
    for (const status of ["suspended", "cancelled", "expired"]) {
      await db.exec(
        `update public.schools set subscription_status = '${status}' where id = '${SCHOOL_B}'`,
      );
      expect(await canDo(OWNER_B, "learner.create", SCHOOL_B)).toBe(false);
      await expect(insertLearner(SCHOOL_B)).rejects.toThrow(/read-only mode/);
    }
  });

  it("never blocks deactivation or updates that keep a learner inactive", async () => {
    const active = await insertLearner(SCHOOL_B);
    const inactive = await insertLearner(SCHOOL_B, "inactive");
    await db.exec(
      `update public.schools set read_only = true where id = '${SCHOOL_B}'`,
    );

    // active -> inactive is allowed in read-only mode.
    await expect(
      db.query(`update public.learners set status = 'inactive' where id = $1`, [
        active,
      ]),
    ).resolves.toBeTruthy();

    // inactive -> inactive is allowed in read-only mode.
    await expect(
      db.query(
        `update public.learners set status = 'inactive', first_name = 'Updated' where id = $1`,
        [inactive],
      ),
    ).resolves.toBeTruthy();

    // inactive -> active is blocked in read-only mode.
    await expect(
      db.query(`update public.learners set status = 'active' where id = $1`, [
        inactive,
      ]),
    ).rejects.toThrow(/read-only mode/);
  });

  it("prevents a school administrator from changing licence columns", async () => {
    await actAsUser(db, OWNER_A);
    await expect(
      db.query(
        `update public.schools set learner_limit = 999, read_only = false where id = $1`,
        [SCHOOL_A],
      ),
    ).rejects.toThrow(/platform owner/);

    // Trusted server code (service role) may change them.
    await actAsSystem(db);
    await db.query(
      `update public.schools set learner_limit = 5 where id = $1`,
      [SCHOOL_A],
    );
    const row = await db.query<{ learner_limit: number }>(
      `select learner_limit from public.schools where id = $1`,
      [SCHOOL_A],
    );
    expect(row.rows[0]?.learner_limit).toBe(5);
  });

  it("exposes the active learner count to members only, even in read-only mode", async () => {
    await insertLearner(SCHOOL_B);
    await insertLearner(SCHOOL_B, "inactive");
    await db.exec(
      `update public.schools set read_only = true where id = '${SCHOOL_B}'`,
    );

    await actAsUser(db, OWNER_B);
    const member = await db.query<{ value: number | null }>(
      `select public.school_active_learner_count($1) as value`,
      [SCHOOL_B],
    );
    expect(member.rows[0]?.value).toBe(1);

    await actAsUser(db, OUTSIDER);
    const outsider = await db.query<{ value: number | null }>(
      `select public.school_active_learner_count($1) as value`,
      [SCHOOL_B],
    );
    expect(outsider.rows[0]?.value).toBeNull();
  });

  it("keeps two schools isolated: one school's limit does not block another", async () => {
    await db.exec(
      `update public.schools set learner_limit = 0 where id = '${SCHOOL_A}'`,
    );

    await expect(insertLearner(SCHOOL_A)).rejects.toThrow(
      /Learner limit reached/,
    );
    await expect(insertLearner(SCHOOL_B)).resolves.toBeTruthy();
  });

  it("keeps two schools isolated: one school's read-only state does not affect another", async () => {
    await db.exec(
      `update public.schools set read_only = true where id = '${SCHOOL_B}'`,
    );

    await expect(insertLearner(SCHOOL_A)).resolves.toBeTruthy();
    expect(await canDo(OWNER_A, "learner.create", SCHOOL_A)).toBe(true);
    expect(await canDo(OWNER_B, "learner.create", SCHOOL_B)).toBe(false);
  });
});
