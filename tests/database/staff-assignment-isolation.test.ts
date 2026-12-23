import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { actAsSystem, actAsUser, createTestDatabase } from "./harness";

/**
 * Database-level invariants for staff class/subject assignments, which the
 * switch-class and subjects endpoints rely on:
 *   * RLS scopes reads and writes to the caller's school;
 *   * composite foreign keys refuse another school's membership/class;
 *   * the unique index allows two teachers in one class but not a duplicate row.
 */

const SCHOOL_A = "11111111-1111-1111-1111-111111111111";
const SCHOOL_B = "22222222-2222-2222-2222-222222222222";

const OWNER_A = "aaaaaaaa-0000-4000-8000-000000000001";
const TEACHER_A = "aaaaaaaa-0000-4000-8000-000000000002";
const OWNER_B = "bbbbbbbb-0000-4000-8000-000000000001";

const MEMBER_OWNER_A = "aaaaaaaa-3333-4000-8000-000000000001";
const MEMBER_TEACHER_A = "aaaaaaaa-3333-4000-8000-000000000002";
const MEMBER_OWNER_B = "bbbbbbbb-3333-4000-8000-000000000001";

const CLASS_A = "aaaaaaaa-4444-4000-8000-000000000001";
const CLASS_A2 = "aaaaaaaa-4444-4000-8000-000000000002";
const CLASS_B = "bbbbbbbb-4444-4000-8000-000000000001";

const SUBJECT_A = "aaaaaaaa-7777-4000-8000-000000000001";
const SUBJECT_B = "bbbbbbbb-7777-4000-8000-000000000001";

const ASSIGNMENT_CLASS_TEACHER_A = "aaaaaaaa-8888-4000-8000-000000000001";
const ASSIGNMENT_CLASS_TEACHER_B = "bbbbbbbb-8888-4000-8000-000000000001";

let db: PGlite;

beforeAll(async () => {
  db = await createTestDatabase();
  await db.exec(`
    insert into public.schools (id, name, code) values
      ('${SCHOOL_A}', 'Alpha Basic', 'ALPHA'),
      ('${SCHOOL_B}', 'Bravo Basic', 'BETA2');

    insert into auth.users (id) values
      ('${OWNER_A}'), ('${TEACHER_A}'), ('${OWNER_B}');

    insert into public.school_members (id, school_id, user_id, role, status) values
      ('${MEMBER_OWNER_A}', '${SCHOOL_A}', '${OWNER_A}', 'school_owner', 'active'),
      ('${MEMBER_TEACHER_A}', '${SCHOOL_A}', '${TEACHER_A}', 'teacher', 'active'),
      ('${MEMBER_OWNER_B}', '${SCHOOL_B}', '${OWNER_B}', 'school_owner', 'active');

    insert into public.classes (id, school_id, name, ges_level) values
      ('${CLASS_A}', '${SCHOOL_A}', 'Basic 4', 'basic4'),
      ('${CLASS_B}', '${SCHOOL_B}', 'Basic 4', 'basic4');

    insert into public.subjects (id, school_id, name) values
      ('${SUBJECT_A}', '${SCHOOL_A}', 'Mathematics'),
      ('${SUBJECT_B}', '${SCHOOL_B}', 'Mathematics');

    insert into public.staff_assignments (id, school_id, membership_id, class_id) values
      ('${ASSIGNMENT_CLASS_TEACHER_A}', '${SCHOOL_A}', '${MEMBER_OWNER_A}', '${CLASS_A}'),
      ('${ASSIGNMENT_CLASS_TEACHER_B}', '${SCHOOL_B}', '${MEMBER_OWNER_B}', '${CLASS_B}');
  `);
});

afterAll(async () => {
  await db.close();
});

describe("staff assignment isolation", () => {
  it("school A only reads its own assignments", async () => {
    await actAsUser(db, OWNER_A);
    const rows = await db.query<{ school_id: string }>(
      `select school_id from public.staff_assignments`,
    );
    expect(rows.rows.map((row) => row.school_id)).toEqual([SCHOOL_A]);
  });

  it("school A cannot change or delete school B's assignment", async () => {
    await actAsUser(db, OWNER_A);
    const updated = await db.query(
      `update public.staff_assignments set class_id = '${CLASS_A}'
       where id = '${ASSIGNMENT_CLASS_TEACHER_B}'`,
    );
    expect(updated.affectedRows ?? 0).toBe(0);

    const deleted = await db.query(
      `delete from public.staff_assignments
       where id = '${ASSIGNMENT_CLASS_TEACHER_B}'`,
    );
    expect(deleted.affectedRows ?? 0).toBe(0);

    await actAsSystem(db);
    const stillThere = await db.query<{ n: number }>(
      `select count(*)::int as n from public.staff_assignments
       where id = '${ASSIGNMENT_CLASS_TEACHER_B}'`,
    );
    expect(stillThere.rows[0]?.n).toBe(1);
  });

  it("refuses a membership and class from different schools", async () => {
    await actAsSystem(db);
    await expect(
      db.exec(`
        insert into public.staff_assignments (school_id, membership_id, class_id)
        values ('${SCHOOL_A}', '${MEMBER_OWNER_A}', '${CLASS_B}');
      `),
    ).rejects.toThrow(/foreign key|violates/i);
  });

  it("allows one class teacher per class, but subject rows for other teachers", async () => {
    await actAsSystem(db);
    // A second class teacher for the same class is refused.
    await expect(
      db.exec(`
        insert into public.staff_assignments (school_id, membership_id, class_id)
        values ('${SCHOOL_A}', '${MEMBER_TEACHER_A}', '${CLASS_A}');
      `),
    ).rejects.toThrow(/duplicate key|unique/i);

    // A subject row for another teacher is still allowed.
    await db.exec(`
      insert into public.staff_assignments (school_id, membership_id, class_id, subject_id)
      values ('${SCHOOL_A}', '${MEMBER_TEACHER_A}', '${CLASS_A}', '${SUBJECT_A}');
    `);
    const counts = await db.query<{ class_teachers: number; subject_rows: number }>(
      `select
         count(*) filter (where subject_id is null and subject_name is null)::int as class_teachers,
         count(*) filter (where subject_id is not null)::int as subject_rows
       from public.staff_assignments
       where school_id = '${SCHOOL_A}' and class_id = '${CLASS_A}'`,
    );
    expect(counts.rows[0]).toEqual({ class_teachers: 1, subject_rows: 1 });

    // The exact same class-teacher row is also a duplicate.
    await expect(
      db.exec(`
        insert into public.staff_assignments (school_id, membership_id, class_id)
        values ('${SCHOOL_A}', '${MEMBER_OWNER_A}', '${CLASS_A}');
      `),
    ).rejects.toThrow(/duplicate key|unique/i);
  });

  it("keeps class subjects inside their school", async () => {    await actAsSystem(db);
    await db.exec(`
      insert into public.class_subjects (school_id, class_id, subject_id)
      values ('${SCHOOL_A}', '${CLASS_A}', '${SUBJECT_A}');
    `);

    await actAsUser(db, OWNER_A);
    const own = await db.query<{ school_id: string }>(
      `select school_id from public.class_subjects`,
    );
    expect(own.rows.map((row) => row.school_id)).toEqual([SCHOOL_A]);

    await actAsSystem(db);
    await expect(
      db.exec(`
        insert into public.class_subjects (school_id, class_id, subject_id)
        values ('${SCHOOL_A}', '${CLASS_A}', '${SUBJECT_B}');
      `),
    ).rejects.toThrow(/foreign key|violates/i);
  });

  it("swaps two class teachers atomically and replaces both subject lists", async () => {
    await actAsSystem(db);
    await db.exec(`
      insert into public.classes (id, school_id, name, ges_level)
      values ('${CLASS_A2}', '${SCHOOL_A}', 'Basic 5', 'basic5');
      insert into public.staff_assignments (school_id, membership_id, class_id)
      values ('${SCHOOL_A}', '${MEMBER_TEACHER_A}', '${CLASS_A2}');
      -- Stale subject rows on the classes each teacher is about to leave.
      insert into public.staff_assignments (school_id, membership_id, class_id, subject_name)
      values
        ('${SCHOOL_A}', '${MEMBER_OWNER_A}', '${CLASS_A}', 'Science'),
        ('${SCHOOL_A}', '${MEMBER_TEACHER_A}', '${CLASS_A2}', 'ICT');
    `);

    await actAsUser(db, OWNER_A);
    const swapped = await db.query<{ result: { swapped: number } }>(
      `select public.switch_class_teacher(
         '${SCHOOL_A}', '${MEMBER_OWNER_A}', '${CLASS_A}', '${CLASS_A2}',
         '[{"subjectName":"Mathematics"}]'::jsonb,
         '[{"subjectName":"English"}]'::jsonb
       ) as result`,
    );
    expect(swapped.rows[0]?.result.swapped).toBe(1);

    await actAsSystem(db);
    const classRows = await db.query<{
      role: string;
      class_name: string;
    }>(
      `select m.role, c.name as class_name
       from public.staff_assignments sa
       join public.school_members m on m.id = sa.membership_id
       join public.classes c on c.id = sa.class_id
       where sa.school_id = '${SCHOOL_A}'
         and sa.class_id in ('${CLASS_A}', '${CLASS_A2}')
         and sa.subject_id is null and sa.subject_name is null
       order by m.role`,
    );
    expect(classRows.rows).toEqual([
      { role: "school_owner", class_name: "Basic 5" },
      { role: "teacher", class_name: "Basic 4" },
    ]);

    const subjectRows = await db.query<{ role: string; subject_name: string }>(
      `select m.role, sa.subject_name
       from public.staff_assignments sa
       join public.school_members m on m.id = sa.membership_id
       where sa.school_id = '${SCHOOL_A}'
         and sa.class_id in ('${CLASS_A}', '${CLASS_A2}')
         and sa.subject_name is not null
       order by m.role`,
    );
    expect(subjectRows.rows).toEqual([
      { role: "school_owner", subject_name: "Mathematics" },
      { role: "teacher", subject_name: "English" },
    ]);
  });
});
