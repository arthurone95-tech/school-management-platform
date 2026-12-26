import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { actAsSystem, actAsUser, createTestDatabase } from "./harness";

/**
 * Two-school checks for the report-card, portal-report and Phase 8 migrations
 * (20261129000003..9 and the 20261130000001 corrections). PGlite is not
 * Supabase, so this supplements, not replaces, a check on the real project.
 */
const A = "11111111-1111-1111-1111-111111111111";
const B = "22222222-2222-2222-2222-222222222222";
const U = (p: string, n: number) =>
  `${p}-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ADMIN_A = U("aaaaaaaa", 1),
  TEACHER_A = U("aaaaaaaa", 2),
  STU_A = U("aaaaaaaa", 3),
  STU_A2 = U("aaaaaaaa", 4),
  STU_A3 = U("aaaaaaaa", 5);
const ADMIN_B = U("bbbbbbbb", 1),
  STU_B = U("bbbbbbbb", 3),
  OUT = U("cccccccc", 1);
const CA1 = "aaaaaaaa-2222-4000-8000-000000000001",
  CA2 = "aaaaaaaa-2222-4000-8000-000000000002",
  CB1 = "bbbbbbbb-2222-4000-8000-000000000001";
const LA1 = "aaaaaaaa-5555-4000-8000-000000000001",
  LA1b = "aaaaaaaa-5555-4000-8000-000000000002",
  LA2 = "aaaaaaaa-5555-4000-8000-000000000003",
  LB1 = "bbbbbbbb-5555-4000-8000-000000000001";
const YA = "aaaaaaaa-6666-4000-8000-000000000001",
  TA = "aaaaaaaa-6666-4000-8000-000000000002",
  TA0 = "aaaaaaaa-6666-4000-8000-000000000003";
const YB = "bbbbbbbb-6666-4000-8000-000000000001",
  TB = "bbbbbbbb-6666-4000-8000-000000000002";
const SUBA = "aaaaaaaa-7777-4000-8000-000000000001";

let db: PGlite;

beforeAll(async () => {
  db = await createTestDatabase();
  await db.exec(`
    insert into public.schools (id,name,code) values ('${A}','Alpha','ALPHA01'),('${B}','Brave','BRAVE12');
    insert into auth.users (id) values ('${ADMIN_A}'),('${TEACHER_A}'),('${STU_A}'),('${STU_A2}'),('${STU_A3}'),('${ADMIN_B}'),('${STU_B}'),('${OUT}');
    insert into public.school_members (id,school_id,user_id,role,status) values
     ('aaaaaaaa-3333-4000-8000-000000000001','${A}','${ADMIN_A}','school_administrator','active'),
     ('aaaaaaaa-3333-4000-8000-000000000002','${A}','${TEACHER_A}','teacher','active'),
     ('bbbbbbbb-3333-4000-8000-000000000001','${B}','${ADMIN_B}','school_administrator','active');
    insert into public.classes (id,school_id,name) values ('${CA1}','${A}','Primary 1'),('${CA2}','${A}','Primary 2'),('${CB1}','${B}','Primary 1');
    insert into public.learners (id,school_id,registration_number,first_name,last_name,gender,date_of_birth,residential_address,guardian_phone,username,auth_user_id,portal_access_state) values
     ('${LA1}','${A}','A-1','Ama','Owusu','female','2015-01-01','x','+233200000001','ama',${"'" + STU_A + "'"},'active'),
     ('${LA1b}','${A}','A-2','Yaw','Boateng','male','2015-01-01','x','+233200000002','yaw',${"'" + STU_A2 + "'"},'active'),
     ('${LA2}','${A}','A-3','Esi','Addo','female','2015-01-01','x','+233200000003','esi',${"'" + STU_A3 + "'"},'active'),
     ('${LB1}','${B}','B-1','Kofi','Mensah','male','2015-01-01','x','+233200000004','kofi',${"'" + STU_B + "'"},'active');
    insert into public.learner_class_placements (school_id,learner_id,class_id) values ('${A}','${LA1}','${CA1}'),('${A}','${LA1b}','${CA1}'),('${A}','${LA2}','${CA2}'),('${B}','${LB1}','${CB1}');
    insert into public.staff_assignments (school_id,membership_id,class_id) values ('${A}','aaaaaaaa-3333-4000-8000-000000000002','${CA1}');
    insert into public.academic_years (id,school_id,name,starts_on,ends_on) values ('${YA}','${A}','2026/27','2026-09-01','2027-07-31'),('${YB}','${B}','2026/27','2026-09-01','2027-07-31');
    insert into public.terms (id,school_id,academic_year_id,name,starts_on,ends_on,exam_start,exam_end) values
     ('${TA}','${A}','${YA}','Term 1','2026-09-01','2026-12-15','2026-12-01','2026-12-10'),
     ('${TA0}','${A}','${YA}','Term 0','2026-01-05','2026-03-27',null,null),
     ('${TB}','${B}','${YB}','Term 1','2026-09-01','2026-12-15',null,null);
    insert into public.subjects (id,school_id,name) values ('${SUBA}','${A}','English');
    insert into public.assessments (id,school_id,class_id,subject_id,term_id,academic_year_id,name,max_score,assessed_on,framework) values
     ('aaaaaaaa-8888-4000-8000-000000000001','${A}','${CA1}',null,'${TA}','${YA}','English',100,'2026-11-01','ges_standard');
    insert into public.assessment_results (school_id,assessment_id,learner_id,class_score,exam_score) values
     ('${A}','aaaaaaaa-8888-4000-8000-000000000001','${LA1}',30,40),('${A}','aaaaaaaa-8888-4000-8000-000000000001','${LA1b}',45,45);
    insert into public.attendance_sessions (id,school_id,class_id,term_id,session_date) values ('aaaaaaaa-9999-4000-8000-000000000001','${A}','${CA1}','${TA}','2026-10-01');
    insert into public.attendance_records (school_id,session_id,learner_id,status) values ('${A}','aaaaaaaa-9999-4000-8000-000000000001','${LA1}','present');
    insert into public.report_cards (school_id,learner_id,class_id,term_id,academic_year_id,status) values
     ('${A}','${LA1}','${CA1}','${TA}','${YA}','confirmed'),
     ('${A}','${LA1b}','${CA1}','${TA}','${YA}','draft'),
     ('${A}','${LA2}','${CA2}','${TA}','${YA}','confirmed'),
     ('${B}','${LB1}','${CB1}','${TB}','${YB}','confirmed');
    insert into public.exam_schedules (id,school_id,term_id,name,starts_on,ends_on,status) values ('aaaaaaaa-aaaa-4000-8000-000000000001','${A}','${TA}','Draft exams','2026-12-01','2026-12-10','DRAFT');
    insert into public.exam_timetable_slots (school_id,exam_schedule_id,subject_id,class_id,exam_date,start_time,end_time) values ('${A}','aaaaaaaa-aaaa-4000-8000-000000000001','${SUBA}','${CA1}','2026-12-02','09:00','11:00');
    insert into public.academic_events (school_id,title,event_type,starts_on,ends_on) values
     ('${A}','Old event 1','GENERAL','2026-01-10','2026-01-10'),('${A}','Old event 2','GENERAL','2026-02-10','2026-02-10'),
     ('${A}','Ev3','GENERAL','2026-12-10','2026-12-10'),('${A}','Ev4','GENERAL','2026-12-11','2026-12-11'),('${A}','Ev5','GENERAL','2026-12-12','2026-12-12'),('${A}','Ev6','GENERAL','2026-12-13','2026-12-13'),
     ('${A}','Ev7','GENERAL','2026-12-14','2026-12-14'),('${A}','Ev8','GENERAL','2026-12-15','2026-12-15'),('${A}','Ev9','GENERAL','2026-12-16','2026-12-16'),('${A}','Ev10','GENERAL','2026-12-17','2026-12-17'),('${B}','B only','GENERAL','2026-12-10','2026-12-10');
  `);
});

afterAll(async () => {
  await db.close();
});

async function as(userId: string) {
  await actAsSystem(db);
  await actAsUser(db, userId);
}
async function rows(sql: string) {
  const r = await db.query<Record<string, unknown>>(sql);
  return r.rows;
}
async function fails(sql: string, pattern: RegExp) {
  await expect(db.query(sql)).rejects.toThrow(pattern);
}

const save = (l: string, t: string, school = A) =>
  `select public.save_report_details('${school}','${l}','${t}','Good','Keen','Sports','Nice',null,null,null,null,100,200,null,null,null,null)`;

describe("term_attendance", () => {
  it("returns nothing to people outside the learner's school or class", async () => {
    for (const user of [OUT, ADMIN_B, STU_B, STU_A2]) {
      await as(user);
      expect(
        await rows(
          `select * from public.term_attendance('${A}','${LA1}','${TA}')`,
        ),
      ).toHaveLength(0);
    }
  });
  it("works for the class teacher, the learner and the service role", async () => {
    await as(TEACHER_A);
    expect(
      await rows(
        `select * from public.term_attendance('${A}','${LA1}','${TA}')`,
      ),
    ).toHaveLength(1);
    await as(STU_A);
    expect(
      await rows(
        `select * from public.term_attendance('${A}','${LA1}','${TA}')`,
      ),
    ).toHaveLength(1);
    await actAsSystem(db);
    await db.exec(
      `set role service_role; select set_config('request.jwt.claim.role','service_role',false)`,
    );
    expect(
      await rows(
        `select * from public.term_attendance('${A}','${LA1}','${TA}')`,
      ),
    ).toHaveLength(1);
  });
});

describe("report_cards isolation", () => {
  it("rejects a row that mixes two schools at the database level", async () => {
    await actAsSystem(db);
    await fails(
      `insert into public.report_cards (school_id,learner_id,class_id,term_id) values ('${A}','${LB1}','${CA1}','${TA}')`,
      /learner_school_fkey/,
    );
    await fails(
      `insert into public.report_cards (school_id,learner_id,class_id,term_id) values ('${A}','${LA2}','${CA2}','${TB}')`,
      /term_school_fkey/,
    );
  });
  it("scopes reads: teacher own class, admin own school, learner none", async () => {
    await as(TEACHER_A);
    expect(
      await rows(`select learner_id from public.report_cards`),
    ).toHaveLength(2);
    await as(ADMIN_A);
    expect(
      await rows(`select learner_id from public.report_cards`),
    ).toHaveLength(3);
    await as(ADMIN_B);
    expect(
      await rows(`select learner_id from public.report_cards`),
    ).toHaveLength(1);
    await as(STU_A);
    expect(
      await rows(`select learner_id from public.report_cards`),
    ).toHaveLength(0);
  });
});

describe("save_report_details", () => {
  it("lets the class teacher save a draft in their own class only", async () => {
    await as(TEACHER_A);
    expect(await rows(save(LA1b, TA))).toHaveLength(1);
    await fails(save(LA2, TA), /not permitted/);
    await fails(save(LB1, TB, B), /not permitted/);
    await fails(save(LB1, TA), /not permitted/);
    await fails(save(LA1b, TB), /term_school_fkey/);
  });
  it("is read-only once confirmed and closed to other schools and learners", async () => {
    await as(TEACHER_A);
    await fails(save(LA1, TA), /confirmed report is read-only/);
    await as(ADMIN_B);
    await fails(save(LA1b, TA), /not permitted/);
    await as(STU_A);
    await fails(save(LA1b, TA), /not permitted/);
  });
});

describe("portal functions", () => {
  it("show a learner only their own confirmed report, with a correct position", async () => {
    await as(STU_A);
    const mine = await rows(`select * from public.portal_my_reports()`);
    expect(mine).toHaveLength(1);
    expect(mine[0]["position"]).toBe(2);
    expect(Object.keys(mine[0]).sort()).toEqual([
      "academic_year_name",
      "average",
      "class_name",
      "position",
      "report_id",
      "term_id",
      "term_name",
    ]);
    await as(STU_A2);
    expect(await rows(`select * from public.portal_my_reports()`)).toHaveLength(
      0,
    );
    await as(OUT);
    expect(await rows(`select * from public.portal_my_reports()`)).toHaveLength(
      0,
    );
    await as(STU_A);
    expect(
      (await rows(`select public.portal_my_report('${TB}') as id`))[0]["id"],
    ).toBeNull();
  });
  it("hides draft exam timetables and past events", async () => {
    await as(STU_A);
    expect(
      await rows(`select * from public.portal_my_exam_timetable()`),
    ).toHaveLength(0);
    const events = await rows(`select title from public.portal_my_events()`);
    expect(events.map((e) => e["title"])).not.toContain("Old event 1");
    expect(events.map((e) => e["title"])).not.toContain("B only");
  });
  it("gives learners no direct table access", async () => {
    await as(STU_A);
    expect(
      await rows(`select count(*)::int as n from public.academic_events`),
    ).toEqual([{ n: 0 }]);
    expect(
      await rows(`select count(*)::int as n from public.report_cards`),
    ).toEqual([{ n: 0 }]);
  });
});

describe("provision_ges_classes and Phase 8 tables", () => {
  it("is school-scoped, permission-gated and idempotent", async () => {
    await as(TEACHER_A);
    await fails(`select public.provision_ges_classes('${A}')`, /not permitted/);
    await as(ADMIN_B);
    await fails(`select public.provision_ges_classes('${A}')`, /not permitted/);
    await as(ADMIN_A);
    expect(
      (await rows(`select public.provision_ges_classes('${A}') as n`))[0]["n"],
    ).toBe(14);
    expect(
      (await rows(`select public.provision_ges_classes('${A}') as n`))[0]["n"],
    ).toBe(0);
    const existing = await rows(
      `select ges_level from public.classes where id = '${CA1}'`,
    );
    expect(existing[0]["ges_level"]).toBeNull();
  });
  it("lets administrators manage class_subjects but not teachers or other schools", async () => {
    await as(TEACHER_A);
    await fails(
      `insert into public.class_subjects (school_id,class_id,subject_id) values ('${A}','${CA1}','${SUBA}')`,
      /row-level security/,
    );
    await as(ADMIN_A);
    await db.query(
      `insert into public.class_subjects (school_id,class_id,subject_id) values ('${A}','${CA1}','${SUBA}')`,
    );
    await as(ADMIN_B);
    expect(
      await rows(`select count(*)::int as n from public.class_subjects`),
    ).toEqual([{ n: 0 }]);
  });
});
