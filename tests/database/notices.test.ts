import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import {
  actAsSystem,
  actAsUser,
  createTestDatabase,
} from "./harness";

/**
 * Verifies Notice Board publication status and audience targeting against the
 * local PGlite database. PGlite is not Supabase, so these policy tests supplement
 * rather than replace verification against a real non-production project.
 */

const SCHOOL_A = "11111111-1111-1111-1111-111111111111";
const SCHOOL_B = "22222222-2222-2222-2222-222222222222";

const ADMIN_A = "aaaaaaaa-0000-4000-8000-000000000001";
const ADMIN_B = "bbbbbbbb-0000-4000-8000-000000000001";
const TEACHER_A = "aaaaaaaa-0000-4000-8000-000000000002";
const STUDENT_A = "aaaaaaaa-0000-4000-8000-000000000003";
const STUDENT_B = "bbbbbbbb-0000-4000-8000-000000000003";
const OUTSIDER = "cccccccc-0000-4000-8000-000000000001";

const CLASS_A1 = "aaaaaaaa-2222-4000-8000-000000000001";
const CLASS_A2 = "aaaaaaaa-2222-4000-8000-000000000002";
const CLASS_B1 = "bbbbbbbb-2222-4000-8000-000000000001";

const MEMBERSHIP_ADMIN_A = "aaaaaaaa-3333-4000-8000-000000000001";
const MEMBERSHIP_TEACHER_A = "aaaaaaaa-3333-4000-8000-000000000002";

const N_EVERYONE = "aaaaaaaa-4444-4000-8000-000000000001";
const N_TEACHERS = "aaaaaaaa-4444-4000-8000-000000000002";
const N_STUDENTS = "aaaaaaaa-4444-4000-8000-000000000003";
const N_CLASS_A1 = "aaaaaaaa-4444-4000-8000-000000000004";
const N_CLASS_A2 = "aaaaaaaa-4444-4000-8000-000000000005";
const N_DRAFT = "aaaaaaaa-4444-4000-8000-000000000006";
const N_ARCHIVED = "aaaaaaaa-4444-4000-8000-000000000007";
const N_FUTURE = "aaaaaaaa-4444-4000-8000-000000000008";
const N_SCHOOL_B = "bbbbbbbb-4444-4000-8000-000000000001";

let db: PGlite;

beforeAll(async () => {
  db = await createTestDatabase();

  await db.exec(`
    insert into public.schools (id, name, code) values
      ('${SCHOOL_A}', 'Alpha Basic School', 'ALPHA01'),
      ('${SCHOOL_B}', 'Brave Basic School', 'BRAVE12');

    insert into auth.users (id) values
      ('${ADMIN_A}'), ('${ADMIN_B}'), ('${TEACHER_A}'),
      ('${STUDENT_A}'), ('${STUDENT_B}'), ('${OUTSIDER}');

    insert into public.school_members (id, school_id, user_id, role, status) values
      ('${MEMBERSHIP_ADMIN_A}', '${SCHOOL_A}', '${ADMIN_A}', 'school_administrator', 'active'),
      ('${MEMBERSHIP_TEACHER_A}', '${SCHOOL_A}', '${TEACHER_A}', 'teacher', 'active'),
      ('bbbbbbbb-3333-4000-8000-000000000001', '${SCHOOL_B}', '${ADMIN_B}', 'school_administrator', 'active');

    insert into public.classes (id, school_id, name) values
      ('${CLASS_A1}', '${SCHOOL_A}', 'Primary 1'),
      ('${CLASS_A2}', '${SCHOOL_A}', 'Primary 2'),
      ('${CLASS_B1}', '${SCHOOL_B}', 'Primary 1');

    insert into public.learners (
      id, school_id, registration_number, first_name, last_name, gender,
      date_of_birth, residential_address, guardian_phone, username,
      auth_user_id, portal_access_state
    ) values
      ('aaaaaaaa-5555-4000-8000-000000000001', '${SCHOOL_A}', 'A-001', 'Ama', 'Owusu', 'female',
       '2015-03-02', '1 Alpha Street', '+233200000001', 'ama.owusu',
       '${STUDENT_A}', 'active'),
      ('bbbbbbbb-5555-4000-8000-000000000001', '${SCHOOL_B}', 'B-001', 'Kofi', 'Mensah', 'male',
       '2014-07-19', '2 Brave Street', '+233200000002', 'kofi.mensah',
       '${STUDENT_B}', 'active');

    insert into public.learner_class_placements (school_id, learner_id, class_id) values
      ('${SCHOOL_A}', 'aaaaaaaa-5555-4000-8000-000000000001', '${CLASS_A1}'),
      ('${SCHOOL_B}', 'bbbbbbbb-5555-4000-8000-000000000001', '${CLASS_B1}');

    insert into public.staff_assignments (school_id, membership_id, class_id) values
      ('${SCHOOL_A}', '${MEMBERSHIP_TEACHER_A}', '${CLASS_A1}');
  `);

  await actAsUser(db, ADMIN_A);
  await db.exec(`
    insert into public.notices (id, school_id, category, title, description, published_on, status, audience)
    values
      ('${N_EVERYONE}', '${SCHOOL_A}', 'news', 'Open day', 'Everyone is welcome.', current_date, 'published', 'everyone'),
      ('${N_TEACHERS}', '${SCHOOL_A}', 'announcement', 'Staff meeting', 'Meet after school.', current_date, 'published', 'teachers'),
      ('${N_STUDENTS}', '${SCHOOL_A}', 'announcement', 'Assembly', 'Report early.', current_date, 'published', 'students'),
      ('${N_CLASS_A1}', '${SCHOOL_A}', 'announcement', 'Primary 1 trip', 'Bring a packed lunch.', current_date, 'published', 'classes'),
      ('${N_CLASS_A2}', '${SCHOOL_A}', 'announcement', 'Primary 2 sports', 'Sports day.', current_date, 'published', 'classes'),
      ('${N_DRAFT}', '${SCHOOL_A}', 'news', 'Draft story', 'Not ready.', current_date, 'draft', 'everyone'),
      ('${N_ARCHIVED}', '${SCHOOL_A}', 'news', 'Old story', 'No longer current.', current_date, 'archived', 'everyone'),
      ('${N_FUTURE}', '${SCHOOL_A}', 'news', 'Future story', 'Not published yet.', current_date + 1, 'published', 'everyone');

    insert into public.notice_audience_classes (notice_id, school_id, class_id) values
      ('${N_CLASS_A1}', '${SCHOOL_A}', '${CLASS_A1}'),
      ('${N_CLASS_A2}', '${SCHOOL_A}', '${CLASS_A2}');
  `);

  await actAsUser(db, ADMIN_B);
  await db.exec(`
    insert into public.notices (id, school_id, category, title, description, published_on, status, audience)
    values ('${N_SCHOOL_B}', '${SCHOOL_B}', 'news', 'Brave news', 'Other school.', current_date, 'published', 'everyone');
  `);
});

afterAll(async () => {
  await db.close();
});

beforeEach(async () => {
  await actAsSystem(db);
});

async function visibleNoticeIds(userId: string): Promise<string[]> {
  await actAsUser(db, userId);
  const result = await db.query<{ id: string }>(
    `select id from public.notices`,
  );
  return result.rows.map((row) => row.id).sort();
}

describe("Notice Board row level security", () => {
  it("lets an administrator manage drafts, published and archived notices in their own school", async () => {
    expect(await visibleNoticeIds(ADMIN_A)).toEqual(
      [
        N_EVERYONE,
        N_TEACHERS,
        N_STUDENTS,
        N_CLASS_A1,
        N_CLASS_A2,
        N_DRAFT,
        N_ARCHIVED,
        N_FUTURE,
      ].sort(),
    );
  });

  it("shows a teacher published notices for everyone, teachers and assigned classes only", async () => {
    expect(await visibleNoticeIds(TEACHER_A)).toEqual(
      [N_EVERYONE, N_TEACHERS, N_CLASS_A1].sort(),
    );
  });

  it("shows a student published notices for everyone, students and their current class only", async () => {
    expect(await visibleNoticeIds(STUDENT_A)).toEqual(
      [N_EVERYONE, N_STUDENTS, N_CLASS_A1].sort(),
    );
  });

  it("never shows drafts, archived items, future publications or another school's notices", async () => {
    for (const userId of [TEACHER_A, STUDENT_A, OUTSIDER]) {
      const visible = await visibleNoticeIds(userId);
      for (const hidden of [
        N_DRAFT,
        N_ARCHIVED,
        N_FUTURE,
        N_SCHOOL_B,
      ]) {
        expect(visible).not.toContain(hidden);
      }
    }
  });

  it("refuses a teacher insert and a direct student read of audience rows", async () => {
    await actAsUser(db, TEACHER_A);
    await expect(
      db.query(`
        insert into public.notices (school_id, category, title, description, published_on, status, audience)
        values ('${SCHOOL_A}', 'news', 'Unauthorised', 'Should fail.', current_date, 'draft', 'everyone')
      `),
    ).rejects.toThrow();

    await actAsUser(db, STUDENT_A);
    const result = await db.query(
      `select class_id from public.notice_audience_classes`,
    );
    expect(result.rows).toHaveLength(0);
  });
});
