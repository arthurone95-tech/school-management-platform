import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { actAsSystem, actAsUser, createTestDatabase } from "./harness";

/**
 * Student exam timetable visibility (portal_my_exam_timetable).
 *
 * A learner sees every published slot for their current class, including
 * sittings before today, and nothing from draft schedules, other classes, or
 * other schools.
 */
const A = "11111111-1111-1111-1111-111111111111";
const B = "22222222-2222-2222-2222-222222222222";
const U = (p: string, n: number) =>
  `${p}-0000-4000-8000-${String(n).padStart(12, "0")}`;
const STU_A1 = U("aaaaaaaa", 1),
  STU_A2 = U("aaaaaaaa", 2),
  STU_B = U("bbbbbbbb", 1);
const CA1 = "aaaaaaaa-2222-4000-8000-000000000001",
  CA2 = "aaaaaaaa-2222-4000-8000-000000000002",
  CB1 = "bbbbbbbb-2222-4000-8000-000000000001";
const LA1 = "aaaaaaaa-5555-4000-8000-000000000001",
  LA2 = "aaaaaaaa-5555-4000-8000-000000000002",
  LB1 = "bbbbbbbb-5555-4000-8000-000000000001";
const YA = "aaaaaaaa-6666-4000-8000-000000000001",
  TA = "aaaaaaaa-6666-4000-8000-000000000002",
  TA_DRAFT = "aaaaaaaa-6666-4000-8000-000000000003";
const YB = "bbbbbbbb-6666-4000-8000-000000000001",
  TB = "bbbbbbbb-6666-4000-8000-000000000002";
const SUBA = "aaaaaaaa-7777-4000-8000-000000000001";
const PUB_SCHEDULE = "aaaaaaaa-aaaa-4000-8000-000000000001";
const DRAFT_SCHEDULE = "aaaaaaaa-aaaa-4000-8000-000000000002";
const B_SCHEDULE = "bbbbbbbb-aaaa-4000-8000-000000000001";
const SUPERVISOR = "aaaaaaaa-3333-4000-8000-000000000001";

let db: PGlite;

beforeAll(async () => {
  db = await createTestDatabase();
  await actAsSystem(db);
  await db.exec(`
    insert into public.schools (id,name,code) values ('${A}','Alpha','ALPHA01'),('${B}','Brave','BRAVE12');
    insert into auth.users (id) values ('${STU_A1}'),('${STU_A2}'),('${STU_B}'),('${U("cccccccc",1)}');
    insert into public.school_members (id,school_id,user_id,role,status,first_name,last_name) values
      ('${SUPERVISOR}','${A}','${U("cccccccc",1)}','teacher','active','Kwame','Mensah');
    insert into public.classes (id,school_id,name) values ('${CA1}','${A}','Basic 1'),('${CA2}','${A}','Basic 2'),('${CB1}','${B}','Basic 1');
    insert into public.learners (id,school_id,registration_number,first_name,last_name,gender,date_of_birth,residential_address,guardian_phone,username,auth_user_id,portal_access_state) values
      ('${LA1}','${A}','A-1','Ama','Owusu','female','2015-01-01','x','+233200000001','ama',${"'" + STU_A1 + "'"},'active'),
      ('${LA2}','${A}','A-2','Yaw','Boateng','male','2015-01-01','x','+233200000002','yaw',${"'" + STU_A2 + "'"},'active'),
      ('${LB1}','${B}','B-1','Esi','Addo','female','2015-01-01','x','+233200000003','esi',${"'" + STU_B + "'"},'active');
    insert into public.learner_class_placements (school_id,learner_id,class_id) values ('${A}','${LA1}','${CA1}'),('${A}','${LA2}','${CA2}'),('${B}','${LB1}','${CB1}');
    insert into public.academic_years (id,school_id,name,starts_on,ends_on) values ('${YA}','${A}','2026/27','2026-09-01','2027-07-31'),('${YB}','${B}','2026/27','2026-09-01','2027-07-31');
    insert into public.terms (id,school_id,academic_year_id,name,starts_on,ends_on,exam_start,exam_end) values
      ('${TA}','${A}','${YA}','Term 1','2026-09-01','2026-12-15','2026-12-01','2026-12-10'),
      ('${TA_DRAFT}','${A}','${YA}','Term 2','2027-01-05','2027-03-27','2027-03-01','2027-03-10'),
      ('${TB}','${B}','${YB}','Term 1','2026-09-01','2026-12-15','2026-12-01','2026-12-10');
    insert into public.subjects (id,school_id,name) values ('${SUBA}','${A}','English');
    insert into public.exam_schedules (id,school_id,term_id,name,starts_on,ends_on,status) values
      ('${PUB_SCHEDULE}','${A}','${TA}','Term 1 examinations','2026-12-01','2026-12-10','PUBLISHED'),
      ('${DRAFT_SCHEDULE}','${A}','${TA_DRAFT}','Draft examinations','2027-03-01','2027-03-10','DRAFT'),
      ('${B_SCHEDULE}','${B}','${TB}','Brave examinations','2026-12-01','2026-12-10','PUBLISHED');
    insert into public.exam_timetable_slots (school_id,exam_schedule_id,subject_id,subject_name,class_id,exam_date,start_time,end_time,room_name,supervisor_id) values
      ('${A}','${PUB_SCHEDULE}','${SUBA}',null,'${CA1}','2026-12-08','09:00','10:30','Room 5','${SUPERVISOR}'),
      ('${A}','${PUB_SCHEDULE}',null,'MATHEMATICS','${CA1}','2026-12-11','08:30','10:00','Room 6',null),
      ('${A}','${PUB_SCHEDULE}',null,'SCIENCE','${CA2}','2026-12-09','09:00','10:30','Room 2',null),
      ('${A}','${DRAFT_SCHEDULE}',null,'SOCIAL','${CA1}','2027-03-05','09:00','10:30','Room 3',null),
      ('${B}','${B_SCHEDULE}',null,'ENGLISH','${CB1}','2026-12-08','09:00','10:30','Room 1',null);
  `);
});

afterAll(async () => {
  await db.close();
});

async function rows(sql: string): Promise<Record<string, unknown>[]> {
  const result = await db.query<Record<string, unknown>>(sql);
  return result.rows;
}

describe("portal_my_exam_timetable", () => {
  it("shows all published slots for the learner's current class, ordered by date and time", async () => {
    await actAsUser(db, STU_A1);
    const slots = await rows(`select * from public.portal_my_exam_timetable()`);
    expect(slots).toHaveLength(2);
    expect(slots.map((s) => s["subject_name"])).toEqual([
      "English",
      "MATHEMATICS",
    ]);
    expect(
      slots.map((s) =>
        s["exam_date"] instanceof Date
          ? s["exam_date"].toISOString().slice(0, 10)
          : String(s["exam_date"]).slice(0, 10),
      ),
    ).toEqual([
      "2026-12-08",
      "2026-12-11",
    ]);
    expect(slots[0]?.["room_name"]).toBe("Room 5");
    expect(slots[0]?.["supervisor_name"]).toBe("Kwame Mensah");
    expect(slots[1]?.["supervisor_name"]).toBeNull();
  });

  it("does not leak draft schedules, other classes, or other schools", async () => {
    await actAsUser(db, STU_A2);
    expect(
      (await rows(`select * from public.portal_my_exam_timetable()`)).map(
        (s) => s["subject_name"],
      ),
    ).toEqual(["SCIENCE"]);
    await actAsUser(db, STU_B);
    expect(
      (await rows(`select * from public.portal_my_exam_timetable()`)).map(
        (s) => s["subject_name"],
      ),
    ).toEqual(["ENGLISH"]);
  });
});
