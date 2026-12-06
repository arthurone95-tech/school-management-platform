import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { actAsSystem, actAsUser, createTestDatabase } from "./harness";

const SCHOOL = "11111111-1111-1111-1111-111111111111";
const OTHER_SCHOOL = "22222222-2222-2222-2222-222222222222";
const CLASS_A = "aaaaaaaa-0000-4000-8000-000000000001";
const CLASS_B = "aaaaaaaa-0000-4000-8000-000000000002";

const CLASS_TEACHER_USER = "aaaaaaaa-1111-4000-8000-000000000001";
const SUBJECT_TEACHER_USER = "aaaaaaaa-1111-4000-8000-000000000002";
const ADMIN_USER = "aaaaaaaa-1111-4000-8000-000000000003";
const OTHER_CLASS_TEACHER_USER = "aaaaaaaa-1111-4000-8000-000000000004";

const CLASS_TEACHER_MEMBER = "aaaaaaaa-2222-4000-8000-000000000001";
const SUBJECT_TEACHER_MEMBER = "aaaaaaaa-2222-4000-8000-000000000002";
const ADMIN_MEMBER = "aaaaaaaa-2222-4000-8000-000000000003";
const OTHER_CLASS_TEACHER_MEMBER = "aaaaaaaa-2222-4000-8000-000000000004";

const LEARNER_A = "aaaaaaaa-3333-4000-8000-000000000001";

let db: PGlite;

beforeAll(async () => {
  db = await createTestDatabase();
  await actAsSystem(db);
  await db.exec(`
    insert into public.schools (id, name, code) values
      ('${SCHOOL}', 'Alpha', 'ALPHA01'),
      ('${OTHER_SCHOOL}', 'Beta', 'BETA001');

    insert into auth.users (id) values
      ('${CLASS_TEACHER_USER}'),
      ('${SUBJECT_TEACHER_USER}'),
      ('${ADMIN_USER}'),
      ('${OTHER_CLASS_TEACHER_USER}');

    insert into public.school_members (id, school_id, user_id, role, status) values
      ('${CLASS_TEACHER_MEMBER}', '${SCHOOL}', '${CLASS_TEACHER_USER}', 'teacher', 'active'),
      ('${SUBJECT_TEACHER_MEMBER}', '${SCHOOL}', '${SUBJECT_TEACHER_USER}', 'teacher', 'active'),
      ('${ADMIN_MEMBER}', '${SCHOOL}', '${ADMIN_USER}', 'school_administrator', 'active'),
      ('${OTHER_CLASS_TEACHER_MEMBER}', '${SCHOOL}', '${OTHER_CLASS_TEACHER_USER}', 'teacher', 'active');

    insert into public.classes (id, school_id, name, ges_level) values
      ('${CLASS_A}', '${SCHOOL}', 'Basic 4', 'basic4'),
      ('${CLASS_B}', '${SCHOOL}', 'Basic 5', 'basic5');

    -- Class-wide assignment (no subject): class teacher access.
    insert into public.staff_assignments (school_id, membership_id, class_id, subject_id, subject_name)
      values ('${SCHOOL}', '${CLASS_TEACHER_MEMBER}', '${CLASS_A}', null, null);

    -- Subject-only assignment in same class: teaching record only, no class access.
    insert into public.staff_assignments (school_id, membership_id, class_id, subject_id, subject_name)
      values ('${SCHOOL}', '${SUBJECT_TEACHER_MEMBER}', '${CLASS_A}', null, 'Science');

    -- Teacher of another class.
    insert into public.staff_assignments (school_id, membership_id, class_id, subject_id, subject_name)
      values ('${SCHOOL}', '${OTHER_CLASS_TEACHER_MEMBER}', '${CLASS_B}', null, null);

    insert into public.learners (id, school_id, registration_number, first_name, last_name, gender, date_of_birth, residential_address, guardian_phone, username, status)
      values ('${LEARNER_A}', '${SCHOOL}', 'ALPHA01-0001', 'Ama', 'Mensah', 'female', '2015-01-01', '1 Test Road', '0240000000', 'ama.mensah', 'active');
    insert into public.learner_class_placements (school_id, learner_id, class_id)
      values ('${SCHOOL}', '${LEARNER_A}', '${CLASS_A}');
  `);
});

afterAll(async () => {
  await db?.close();
});

describe("class-teacher access (subject assignments are records only)", () => {
  it("gives a class-wide assignment access to the class and roster", async () => {
    await actAsSystem(db);
    await actAsUser(db, CLASS_TEACHER_USER);

    const access = await db.query<{ allowed: boolean }>(
      `select public.can_access_class($1, $2) as allowed`,
      [SCHOOL, CLASS_A],
    );
    expect(access.rows[0]?.allowed).toBe(true);

    const roster = await db.query<{ registration_number: string }>(
      `select registration_number from public.class_roster($1, $2)`,
      [SCHOOL, CLASS_A],
    );
    expect(roster.rows.map((r) => r.registration_number)).toEqual(["ALPHA01-0001"]);
  });

  it("gives a class+subject assignment no class access and no roster", async () => {
    await actAsSystem(db);
    await actAsUser(db, SUBJECT_TEACHER_USER);

    const access = await db.query<{ allowed: boolean }>(
      `select public.can_access_class($1, $2) as allowed`,
      [SCHOOL, CLASS_A],
    );
    expect(access.rows[0]?.allowed).toBe(false);

    const roster = await db.query(
      `select * from public.class_roster($1, $2)`,
      [SCHOOL, CLASS_A],
    );
    expect(roster.rows).toHaveLength(0);
  });

  it("keeps administrator access", async () => {
    await actAsSystem(db);
    await actAsUser(db, ADMIN_USER);

    const access = await db.query<{ allowed: boolean }>(
      `select public.can_access_class($1, $2) as allowed`,
      [SCHOOL, CLASS_A],
    );
    expect(access.rows[0]?.allowed).toBe(true);
  });

  it("denies a teacher of another class", async () => {
    await actAsSystem(db);
    await actAsUser(db, OTHER_CLASS_TEACHER_USER);

    const access = await db.query<{ allowed: boolean }>(
      `select public.can_access_class($1, $2) as allowed`,
      [SCHOOL, CLASS_A],
    );
    expect(access.rows[0]?.allowed).toBe(false);

    const roster = await db.query(
      `select * from public.class_roster($1, $2)`,
      [SCHOOL, CLASS_A],
    );
    expect(roster.rows).toHaveLength(0);
  });
});
