import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { actAsSystem, actAsUser, createTestDatabase } from "./harness";

const A = "11111111-1111-1111-1111-111111111111";
const B = "22222222-2222-2222-2222-222222222222";
const T1 = "aaaaaaaa-0000-4000-8000-000000000001";
const T2 = "aaaaaaaa-0000-4000-8000-000000000002";
const ADM = "aaaaaaaa-0000-4000-8000-000000000003";
const TB = "bbbbbbbb-0000-4000-8000-000000000001";
const M1 = "aaaaaaaa-3333-4000-8000-000000000001";
const M2 = "aaaaaaaa-3333-4000-8000-000000000002";
const CA1 = "aaaaaaaa-2222-4000-8000-000000000001";
const CA2 = "aaaaaaaa-2222-4000-8000-000000000002";
const CB1 = "bbbbbbbb-2222-4000-8000-000000000001";
const YA = "aaaaaaaa-6666-4000-8000-000000000001";
const TERM_A = "aaaaaaaa-6666-4000-8000-000000000002";
const TERM_A2 = "aaaaaaaa-6666-4000-8000-000000000003";
const YB = "bbbbbbbb-6666-4000-8000-000000000001";
const TERM_B = "bbbbbbbb-6666-4000-8000-000000000002";

let db: PGlite;

beforeAll(async () => {
  db = await createTestDatabase();
  await db.exec(`
    insert into public.schools (id,name,code) values ('${A}','Alpha','ALPHA01'),('${B}','Brave','BRAVE12');
    insert into auth.users (id) values ('${T1}'),('${T2}'),('${ADM}'),('${TB}');
    insert into public.school_members (id,school_id,user_id,role,status) values
      ('${M1}','${A}','${T1}','teacher','active'),
      ('${M2}','${A}','${T2}','teacher','active'),
      ('aaaaaaaa-3333-4000-8000-000000000009','${A}','${ADM}','school_administrator','active'),
      ('bbbbbbbb-3333-4000-8000-000000000001','${B}','${TB}','teacher','active');
    insert into public.classes (id,school_id,name,ges_level) values
      ('${CA1}','${A}','Basic 1','basic1'),('${CA2}','${A}','Basic 2','basic2'),('${CB1}','${B}','Basic 1','basic1');
    insert into public.staff_assignments (school_id,membership_id,class_id) values
      ('${A}','${M1}','${CA1}'),('${A}','${M2}','${CA2}');
    insert into public.academic_years (id,school_id,name,starts_on,ends_on) values
      ('${YA}','${A}','2026/27','2026-09-01','2027-07-31'),('${YB}','${B}','2026/27','2026-09-01','2027-07-31');
    insert into public.terms (id,school_id,academic_year_id,name,starts_on,ends_on) values
      ('${TERM_A}','${A}','${YA}','Term 1','2026-09-01','2026-12-15'),
      ('${TERM_A2}','${A}','${YA}','Term 2','2027-01-05','2027-03-27'),
      ('${TERM_B}','${B}','${YB}','Term 1','2026-09-01','2026-12-15');
  `);
});

afterAll(async () => {
  await db.close();
});

async function as(userId: string) {
  await actAsSystem(db);
  await actAsUser(db, userId);
}

const insert = (teacher: string, cls: string, term = TERM_A, school = A, year = YA, strand = 1, sub = 1, subject = "English") =>
  `insert into public.scheme_strands (school_id,teacher_id,academic_year_id,term_id,class_id,subject_name,strand_number,strand_name,sub_strand_number,sub_strand_name)
   values ('${school}','${teacher}','${year}','${term}','${cls}','${subject}',${strand},'Oral Language',${sub},'Conversation')`;

describe("scheme of work", () => {
  it("lets a teacher save a topic for their own class, once", async () => {
    await as(T1);
    await db.query(insert(T1, CA1));
    await expect(db.query(insert(T1, CA1))).rejects.toThrow(/scheme_strands_topic_key/);
  });
  it("keeps subjects apart", async () => {
    await as(T1);
    await db.query(insert(T1, CA1, TERM_A, A, YA, 1, 1, "Mathematics"));
    const english = await db.query(`select 1 from public.scheme_strands where subject_name = 'English'`);
    expect(english.rows).toHaveLength(1);
  });
  it("lets any teacher plan for any class of their own school, but never for someone else's row", async () => {
    await as(T1);
    // Basic 2 is not T1's class: covering for another teacher is allowed.
    await db.query(insert(T1, CA2, TERM_A, A, YA, 9, 9, "Science"));
    await db.query(`delete from public.scheme_strands where strand_number = 9`);
    await expect(db.query(insert(T2, CA1))).rejects.toThrow(/row-level security/);
  });
  it("lists every active class of the school, and only that school's, for any teacher", async () => {
    await as(T1);
    const own = await db.query(`select class_name from public.scheme_classes('${A}') order by class_name`);
    expect(own.rows).toEqual([{ class_name: "Basic 1" }, { class_name: "Basic 2" }]);
    expect((await db.query(`select * from public.scheme_classes('${B}')`)).rows).toHaveLength(0);
    await as(TB);
    expect((await db.query(`select * from public.scheme_classes('${A}')`)).rows).toHaveLength(0);
  });
  it("refuses a term or class from another school", async () => {
    await as(T1);
    await expect(db.query(insert(T1, CA1, TERM_B))).rejects.toThrow(/term_school_fkey/);
    await expect(db.query(insert(T1, CB1))).rejects.toThrow(/class_school_fkey|row-level security/);
  });
  it("shows each teacher only their own rows, and nothing across schools", async () => {
    await as(T2);
    await db.query(insert(T2, CA2));
    expect((await db.query(`select 1 from public.scheme_strands`)).rows).toHaveLength(1);
    await as(T1);
    expect((await db.query(`select 1 from public.scheme_strands`)).rows).toHaveLength(2);
    await as(TB);
    expect((await db.query(`select 1 from public.scheme_strands`)).rows).toHaveLength(0);
    await as(ADM);
    expect((await db.query(`select 1 from public.scheme_strands`)).rows).toHaveLength(0);
  });
  it("keeps accessible_classes returning the level", async () => {
    await as(T1);
    const rows = await db.query(`select class_name, ges_level from public.accessible_classes('${A}')`);
    expect(rows.rows).toEqual([{ class_name: "Basic 1", ges_level: "basic1" }]);
  });
});
