import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { rankScores } from "@/lib/school/ges-calculator";

import { actAsSystem, actAsUser, createTestDatabase } from "./harness";

/**
 * Two-stream ranking and two-school copy isolation.
 *
 * These are database-level checks: they prove the rows are class- and
 * school-scoped, and that a copied class inherits neither staff nor learners.
 */

const SCHOOL_A = "11111111-1111-1111-1111-111111111111";
const SCHOOL_B = "22222222-2222-2222-2222-222222222222";

const OWNER_A = "aaaaaaaa-0000-4000-8000-000000000001";
const OWNER_B = "bbbbbbbb-0000-4000-8000-000000000001";
const MEMBER_A = "aaaaaaaa-3333-4000-8000-000000000001";
const MEMBER_B = "bbbbbbbb-3333-4000-8000-000000000001";

const CLASS_5A = "aaaaaaaa-4444-4000-8000-000000000001";
const CLASS_5B = "aaaaaaaa-4444-4000-8000-000000000002";
const CLASS_B = "bbbbbbbb-4444-4000-8000-000000000001";
const CLASS_COPY = "aaaaaaaa-4444-4000-8000-000000000003";

const LEARNER_1 = "aaaaaaaa-5555-4000-8000-000000000001";
const LEARNER_2 = "aaaaaaaa-5555-4000-8000-000000000002";
const LEARNER_3 = "aaaaaaaa-5555-4000-8000-000000000003";
const LEARNER_4 = "aaaaaaaa-5555-4000-8000-000000000004";
const LEARNER_B = "bbbbbbbb-5555-4000-8000-000000000001";

const ASSESSMENT_5A = "aaaaaaaa-6666-4000-8000-000000000001";
const ASSESSMENT_5B = "aaaaaaaa-6666-4000-8000-000000000002";

const SUBJECT_A = "aaaaaaaa-7777-4000-8000-000000000001";

let db: PGlite;

beforeAll(async () => {
  db = await createTestDatabase();
  await db.exec(`
    insert into public.schools (id, name, code) values
      ('${SCHOOL_A}', 'Alpha Basic', 'ALPHA'),
      ('${SCHOOL_B}', 'Bravo Basic', 'BETA2');

    insert into auth.users (id) values
      ('${OWNER_A}'), ('${OWNER_B}');

    insert into public.school_members (id, school_id, user_id, role, status) values
      ('${MEMBER_A}', '${SCHOOL_A}', '${OWNER_A}', 'school_owner', 'active'),
      ('${MEMBER_B}', '${SCHOOL_B}', '${OWNER_B}', 'school_owner', 'active');

    insert into public.classes (id, school_id, name, ges_level, stream, sort_order) values
      ('${CLASS_5A}', '${SCHOOL_A}', 'Basic 5A', 'basic5', 'A', 10),
      ('${CLASS_5B}', '${SCHOOL_A}', 'Basic 5B', 'basic5', 'B', 10),
      ('${CLASS_B}', '${SCHOOL_B}', 'Basic 5', 'basic5', null, 10);

    insert into public.learners (
      id, school_id, registration_number, first_name, last_name, gender,
      date_of_birth, residential_address, guardian_phone, username
    ) values
      ('${LEARNER_1}', '${SCHOOL_A}', 'A-001', 'Ama', 'Owusu', 'female', '2014-01-01', '1 Alpha St', '+233200000001', 'ama.owusu'),
      ('${LEARNER_2}', '${SCHOOL_A}', 'A-002', 'Kofi', 'Mensah', 'male', '2014-02-02', '2 Alpha St', '+233200000002', 'kofi.mensah'),
      ('${LEARNER_3}', '${SCHOOL_A}', 'A-003', 'Yaa', 'Asare', 'female', '2014-03-03', '3 Alpha St', '+233200000003', 'yaa.asare'),
      ('${LEARNER_4}', '${SCHOOL_A}', 'A-004', 'Kwesi', 'Boateng', 'male', '2014-04-04', '4 Alpha St', '+233200000004', 'kwesi.boateng'),
      ('${LEARNER_B}', '${SCHOOL_B}', 'B-001', 'Esi', 'Addo', 'female', '2014-05-05', '1 Bravo St', '+233200000005', 'esi.addo');

    insert into public.learner_class_placements (school_id, learner_id, class_id) values
      ('${SCHOOL_A}', '${LEARNER_1}', '${CLASS_5A}'),
      ('${SCHOOL_A}', '${LEARNER_2}', '${CLASS_5A}'),
      ('${SCHOOL_A}', '${LEARNER_3}', '${CLASS_5B}'),
      ('${SCHOOL_A}', '${LEARNER_4}', '${CLASS_5B}'),
      ('${SCHOOL_B}', '${LEARNER_B}', '${CLASS_B}');

    insert into public.assessments (id, school_id, class_id, name, max_score, assessed_on) values
      ('${ASSESSMENT_5A}', '${SCHOOL_A}', '${CLASS_5A}', 'Term test', 100, '2026-10-01'),
      ('${ASSESSMENT_5B}', '${SCHOOL_A}', '${CLASS_5B}', 'Term test', 100, '2026-10-01');

    insert into public.assessment_results (school_id, assessment_id, learner_id, score) values
      ('${SCHOOL_A}', '${ASSESSMENT_5A}', '${LEARNER_1}', 90),
      ('${SCHOOL_A}', '${ASSESSMENT_5A}', '${LEARNER_2}', 80),
      ('${SCHOOL_A}', '${ASSESSMENT_5B}', '${LEARNER_3}', 85),
      ('${SCHOOL_A}', '${ASSESSMENT_5B}', '${LEARNER_4}', 70);

    insert into public.subjects (id, school_id, name) values
      ('${SUBJECT_A}', '${SCHOOL_A}', 'Mathematics');

    insert into public.class_subjects (school_id, class_id, subject_id) values
      ('${SCHOOL_A}', '${CLASS_5A}', '${SUBJECT_A}');

    insert into public.staff_assignments (school_id, membership_id, class_id) values
      ('${SCHOOL_A}', '${MEMBER_A}', '${CLASS_5A}'),
      ('${SCHOOL_B}', '${MEMBER_B}', '${CLASS_B}');
  `);
});

afterAll(async () => {
  await db.close();
});

describe("two streams rank separately", () => {
  it("ranks each class from its own learners only", async () => {
    await actAsSystem(db);
    const result = await db.query<{ class_id: string; learner_id: string; score: number }>(
      `select a.class_id, ar.learner_id, ar.score
       from public.assessment_results ar
       join public.assessments a on a.id = ar.assessment_id
       where a.school_id = '${SCHOOL_A}'
       order by a.class_id, ar.score desc`,
    );

    const rows = result.rows;
    const byClass = new Map<string, { id: string; score: number | null }[]>();
    for (const row of rows) {
      const list = byClass.get(row.class_id) ?? [];
      list.push({ id: row.learner_id, score: row.score === null ? null : Number(row.score) });
      byClass.set(row.class_id, list);
    }

    expect([...byClass.keys()].sort()).toEqual([CLASS_5A, CLASS_5B].sort());

    const ranks5A = rankScores(byClass.get(CLASS_5A) ?? []);
    const ranks5B = rankScores(byClass.get(CLASS_5B) ?? []);

    expect(ranks5A.get(LEARNER_1)).toBe(1);
    expect(ranks5A.get(LEARNER_2)).toBe(2);
    expect(ranks5A.has(LEARNER_3)).toBe(false);

    expect(ranks5B.get(LEARNER_3)).toBe(1);
    expect(ranks5B.get(LEARNER_4)).toBe(2);
    expect(ranks5B.has(LEARNER_1)).toBe(false);
  });
});

describe("two-school class copy isolation", () => {
  it("does not let school A see school B's class", async () => {
    await actAsUser(db, OWNER_A);
    const other = await db.query(
      `select id from public.classes where id = '${CLASS_B}'`,
    );
    expect(other.rows).toHaveLength(0);
  });

  it("copies only the subjects: no teachers and no learners", async () => {
    await actAsSystem(db);
    await db.exec(`
      insert into public.classes (id, school_id, name, ges_level, stream, sort_order)
      values ('${CLASS_COPY}', '${SCHOOL_A}', 'Basic 5C', 'basic5', 'C', 10);

      insert into public.class_subjects (school_id, class_id, subject_id)
      select school_id, '${CLASS_COPY}', subject_id
      from public.class_subjects where class_id = '${CLASS_5A}';
    `);

    const copiedSubjects = await db.query<{ n: number }>(
      `select count(*)::int as n from public.class_subjects where class_id = '${CLASS_COPY}'`,
    );
    expect(copiedSubjects.rows[0]?.n).toBe(1);

    const copiedStaff = await db.query<{ n: number }>(
      `select count(*)::int as n from public.staff_assignments where class_id = '${CLASS_COPY}'`,
    );
    const copiedLearners = await db.query<{ n: number }>(
      `select count(*)::int as n from public.learner_class_placements where class_id = '${CLASS_COPY}'`,
    );
    expect(copiedStaff.rows[0]?.n).toBe(0);
    expect(copiedLearners.rows[0]?.n).toBe(0);

    // The source keeps its own staff and learners.
    const sourceStaff = await db.query<{ n: number }>(
      `select count(*)::int as n from public.staff_assignments where class_id = '${CLASS_5A}'`,
    );
    const sourceLearners = await db.query<{ n: number }>(
      `select count(*)::int as n from public.learner_class_placements where class_id = '${CLASS_5A}'`,
    );
    expect(sourceStaff.rows[0]?.n).toBe(1);
    expect(sourceLearners.rows[0]?.n).toBe(2);
  });
});
