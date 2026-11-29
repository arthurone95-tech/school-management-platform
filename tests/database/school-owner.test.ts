import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import {
  actAsSystem,
  actAsUser,
  createTestDatabase,
} from "./harness";

/**
 * Verifies the school-owner migration against the local PGlite database.
 * PGlite is not Supabase, so these checks supplement rather than replace
 * verification against a real non-production Supabase project.
 */

const SCHOOL_A = "11111111-1111-1111-1111-111111111111";
const SCHOOL_B = "22222222-2222-2222-2222-222222222222";

const OWNER_A = "aaaaaaaa-0000-4000-8000-000000000001";
const ADMIN_A = "aaaaaaaa-0000-4000-8000-000000000002";
const TEACHER_A = "aaaaaaaa-0000-4000-8000-000000000003";
const OWNER_B = "bbbbbbbb-0000-4000-8000-000000000001";
const OUTSIDER = "cccccccc-0000-4000-8000-000000000001";

const OWNER_MEMBERSHIP_A = "aaaaaaaa-3333-4000-8000-000000000001";
const ADMIN_MEMBERSHIP_A = "aaaaaaaa-3333-4000-8000-000000000002";
const TEACHER_MEMBERSHIP_A = "aaaaaaaa-3333-4000-8000-000000000003";
const OWNER_MEMBERSHIP_B = "bbbbbbbb-3333-4000-8000-000000000001";

let db: PGlite;

beforeAll(async () => {
  db = await createTestDatabase();

  await db.exec(`
    insert into public.schools (id, name, code) values
      ('${SCHOOL_A}', 'Alpha Basic School', 'ALPHA01'),
      ('${SCHOOL_B}', 'Brave Basic School', 'BRAVE12');

    insert into auth.users (id) values
      ('${OWNER_A}'), ('${ADMIN_A}'), ('${TEACHER_A}'),
      ('${OWNER_B}'), ('${OUTSIDER}');

    insert into public.school_members (id, school_id, user_id, role, status) values
      ('${OWNER_MEMBERSHIP_A}', '${SCHOOL_A}', '${OWNER_A}', 'school_owner', 'active'),
      ('${ADMIN_MEMBERSHIP_A}', '${SCHOOL_A}', '${ADMIN_A}', 'school_administrator', 'active'),
      ('${TEACHER_MEMBERSHIP_A}', '${SCHOOL_A}', '${TEACHER_A}', 'teacher', 'active'),
      ('${OWNER_MEMBERSHIP_B}', '${SCHOOL_B}', '${OWNER_B}', 'school_owner', 'active');

    insert into public.learners (
      id, school_id, registration_number, first_name, last_name, gender,
      date_of_birth, residential_address, guardian_phone, username,
      auth_user_id, portal_access_state
    ) values
      ('aaaaaaaa-5555-4000-8000-000000000001', '${SCHOOL_A}', 'A-001', 'Ama', 'Owusu', 'female',
       '2015-03-02', '1 Alpha Street', '+233200000001', 'ama.owusu',
       '${TEACHER_A}', 'active');

    insert into public.classes (id, school_id, name) values
      ('aaaaaaaa-2222-4000-8000-000000000001', '${SCHOOL_A}', 'Primary 1');
  `);

  await db.exec(`
    update public.schools set owner_user_id = '${OWNER_A}' where id = '${SCHOOL_A}';
    update public.schools set owner_user_id = '${OWNER_B}' where id = '${SCHOOL_B}';
  `);
});

afterAll(async () => {
  await db.close();
});

beforeEach(async () => {
  await actAsSystem(db);
  await db.exec(`
    update public.school_members set status = 'active';
    update public.schools set owner_user_id = '${OWNER_A}' where id = '${SCHOOL_A}';
  `);
});

async function permissions(role: string): Promise<string[]> {
  const result = await db.query<{ permission: string }>(
    `select permission from public.role_permissions where role = $1 order by permission`,
    [role],
  );
  return result.rows.map((row) => row.permission);
}

async function booleanRpc(
  userId: string,
  functionName: string,
  schoolId: string,
  permission?: string,
): Promise<boolean> {
  await actAsUser(db, userId);
  const result = permission
    ? await db.query<{ value: boolean }>(
        `select public.${functionName}($1, $2) as value`,
        [schoolId, permission],
      )
    : await db.query<{ value: boolean }>(
        `select public.${functionName}($1) as value`,
        [schoolId],
      );
  return result.rows[0]?.value === true;
}

async function protectedCounts(): Promise<Record<string, number>> {
  await actAsSystem(db);
  const result = await db.query<Record<string, number>>(`
    select
      (select count(*) from public.schools)::int as schools,
      (select count(*) from public.learners)::int as learners,
      (select count(*) from public.classes)::int as classes,
      (select count(*) from public.attendance_sessions)::int as attendance_sessions,
      (select count(*) from public.attendance_records)::int as attendance_records,
      (select count(*) from public.assessments)::int as assessments,
      (select count(*) from public.report_cards)::int as report_cards
  `);
  return result.rows[0] ?? {};
}

describe("school owner migration", () => {
  it("grants the owner every administrator permission plus ownership.manage", async () => {
    const adminPermissions = await permissions("school_administrator");
    const ownerPermissions = await permissions("school_owner");

    expect(adminPermissions.length).toBeGreaterThan(0);
    for (const permission of adminPermissions) {
      expect(ownerPermissions).toContain(permission);
    }
    expect(ownerPermissions).toContain("ownership.manage");
    expect(adminPermissions).not.toContain("ownership.manage");
  });

  it("resolves owner identity and ownership permission from the verified session", async () => {
    expect(await booleanRpc(OWNER_A, "is_school_owner", SCHOOL_A)).toBe(true);
    expect(await booleanRpc(ADMIN_A, "is_school_owner", SCHOOL_A)).toBe(false);
    expect(
      await booleanRpc(
        OWNER_A,
        "has_school_permission",
        SCHOOL_A,
        "ownership.manage",
      ),
    ).toBe(true);
    expect(
      await booleanRpc(
        ADMIN_A,
        "has_school_permission",
        SCHOOL_A,
        "ownership.manage",
      ),
    ).toBe(false);
    expect(
      await booleanRpc(
        OWNER_B,
        "has_school_permission",
        SCHOOL_A,
        "ownership.manage",
      ),
    ).toBe(false);
  });

  it("prevents an administrator from suspending, revoking, deleting or downgrading the owner", async () => {
    await actAsUser(db, ADMIN_A);

    await expect(
      db.exec(`
        update public.school_members set status = 'suspended'
        where id = '${OWNER_MEMBERSHIP_A}';
      `),
    ).rejects.toThrow();

    await expect(
      db.exec(`
        update public.school_members set role = 'teacher'
        where id = '${OWNER_MEMBERSHIP_A}';
      `),
    ).rejects.toThrow();

    await expect(
      db.exec(`
        delete from public.school_members
        where id = '${OWNER_MEMBERSHIP_A}';
      `),
    ).rejects.toThrow();
  });

  it("prevents an administrator from reassigning owner_user_id or creating another owner", async () => {
    await actAsUser(db, ADMIN_A);

    await expect(
      db.exec(`
        update public.schools set owner_user_id = '${ADMIN_A}'
        where id = '${SCHOOL_A}';
      `),
    ).rejects.toThrow();

    await expect(
      db.exec(`
        insert into public.school_members (school_id, user_id, role, status)
        values ('${SCHOOL_A}', '${OUTSIDER}', 'school_owner', 'invited');
      `),
    ).rejects.toThrow();
  });

  it("prevents the owner from reassigning ownership through a client write", async () => {
    await actAsUser(db, OWNER_A);

    await expect(
      db.exec(`
        update public.schools set owner_user_id = '${ADMIN_A}'
        where id = '${SCHOOL_A}';
      `),
    ).rejects.toThrow();
  });

  it("blocks one school's owner from changing another school's ownership", async () => {
    await actAsUser(db, OWNER_A);

    // RLS matches no cross-school row, so the writes are silent no-ops rather
    // than an oracle that reveals whether the target school exists.
    await db.exec(`
      update public.schools set owner_user_id = '${OWNER_A}'
      where id = '${SCHOOL_B}';
    `);
    await db.exec(`
      update public.school_members set status = 'revoked'
      where id = '${OWNER_MEMBERSHIP_B}';
    `);

    await actAsSystem(db);
    const school = await db.query<{ owner_user_id: string }>(
      `select owner_user_id from public.schools where id = '${SCHOOL_B}'`,
    );
    const membership = await db.query<{ status: string }>(
      `select status from public.school_members where id = '${OWNER_MEMBERSHIP_B}'`,
    );
    expect(school.rows[0]?.owner_user_id).toBe(OWNER_B);
    expect(membership.rows[0]?.status).toBe("active");
  });

  it("lets an administrator revoke a teacher without touching other school records", async () => {
    const before = await protectedCounts();

    await actAsUser(db, ADMIN_A);
    await db.exec(`
      update public.school_members set status = 'revoked'
      where id = '${TEACHER_MEMBERSHIP_A}';
    `);

    const after = await protectedCounts();
    expect(after).toEqual(before);

    await actAsSystem(db);
    const teacher = await db.query<{ status: string }>(
      `select status from public.school_members where id = '${TEACHER_MEMBERSHIP_A}'`,
    );
    expect(teacher.rows[0]?.status).toBe("revoked");
  });

  it("lets the owner suspend and restore an administrator", async () => {
    await actAsUser(db, OWNER_A);
    await db.exec(`
      update public.school_members set status = 'suspended'
      where id = '${ADMIN_MEMBERSHIP_A}';
    `);
    await db.exec(`
      update public.school_members set status = 'active'
      where id = '${ADMIN_MEMBERSHIP_A}';
    `);

    await actAsSystem(db);
    const admin = await db.query<{ status: string }>(
      `select status from public.school_members where id = '${ADMIN_MEMBERSHIP_A}'`,
    );
    expect(admin.rows[0]?.status).toBe("active");
  });
});
