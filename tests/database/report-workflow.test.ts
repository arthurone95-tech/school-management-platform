import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { actAsSystem, actAsUser, createTestDatabase } from "./harness";

/**
 * Two-school database tests for the teacher-submission / administrator-review
 * report card workflow (20261230000001_report_card_review_workflow.sql).
 * PGlite supplements, and does not replace, verification against Supabase.
 */
const A = "11111111-1111-1111-1111-111111111111";
const B = "22222222-2222-2222-2222-222222222222";
const U = (p: string, n: number) =>
  `${p}-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ADMIN_A = U("aaaaaaaa", 1),
  TEACHER_A = U("aaaaaaaa", 2),
  STU_A = U("aaaaaaaa", 3),
  ADMIN_B = U("bbbbbbbb", 1),
  TEACHER_B = U("bbbbbbbb", 2),
  STU_B = U("bbbbbbbb", 3),
  OUT = U("cccccccc", 1);
const CA1 = "aaaaaaaa-2222-4000-8000-000000000001",
  CB1 = "bbbbbbbb-2222-4000-8000-000000000001";
const LA1 = "aaaaaaaa-5555-4000-8000-000000000001",
  LB1 = "bbbbbbbb-5555-4000-8000-000000000001";
const YA = "aaaaaaaa-6666-4000-8000-000000000001",
  TA = "aaaaaaaa-6666-4000-8000-000000000002";
const YB = "bbbbbbbb-6666-4000-8000-000000000001",
  TB = "bbbbbbbb-6666-4000-8000-000000000002";

let db: PGlite;

beforeAll(async () => {
  db = await createTestDatabase();
  await db.exec(`
    insert into public.schools (id,name,code,sign_off_mode,headmaster_name,headmaster_title)
    values ('${A}','Alpha','ALPHA01','stamp','Head A','Headmaster'),
           ('${B}','Brave','BRAVE12','stamp','Head B','Headmaster');
    insert into auth.users (id) values ('${ADMIN_A}'),('${TEACHER_A}'),('${STU_A}'),('${ADMIN_B}'),('${TEACHER_B}'),('${STU_B}'),('${OUT}');
    insert into public.school_members (id,school_id,user_id,role,status) values
     ('aaaaaaaa-3333-4000-8000-000000000001','${A}','${ADMIN_A}','school_administrator','active'),
     ('aaaaaaaa-3333-4000-8000-000000000002','${A}','${TEACHER_A}','teacher','active'),
     ('bbbbbbbb-3333-4000-8000-000000000001','${B}','${ADMIN_B}','school_administrator','active'),
     ('bbbbbbbb-3333-4000-8000-000000000002','${B}','${TEACHER_B}','teacher','active');
    insert into public.classes (id,school_id,name) values ('${CA1}','${A}','Basic 4'),('${CB1}','${B}','Basic 4');
    insert into public.learners (id,school_id,registration_number,first_name,last_name,gender,date_of_birth,residential_address,guardian_phone,username,auth_user_id,portal_access_state) values
     ('${LA1}','${A}','A-1','Ama','Owusu','female','2015-01-01','x','+233200000001','ama',${"'" + STU_A + "'"},'active'),
     ('${LB1}','${B}','B-1','Kofi','Mensah','male','2015-01-01','x','+233200000002','kofi',${"'" + STU_B + "'"},'active');
    insert into public.learner_class_placements (school_id,learner_id,class_id) values ('${A}','${LA1}','${CA1}'),('${B}','${LB1}','${CB1}');
    insert into public.staff_assignments (school_id,membership_id,class_id) values
     ('${A}','aaaaaaaa-3333-4000-8000-000000000002','${CA1}'),
     ('${B}','bbbbbbbb-3333-4000-8000-000000000002','${CB1}');
    insert into public.academic_years (id,school_id,name,starts_on,ends_on) values ('${YA}','${A}','2026/27','2026-09-01','2027-07-31'),('${YB}','${B}','2026/27','2026-09-01','2027-07-31');
    insert into public.terms (id,school_id,academic_year_id,name,starts_on,ends_on,exam_start,exam_end) values
     ('${TA}','${A}','${YA}','Term 1','2026-09-01','2026-12-15','2026-12-01','2026-12-10'),
     ('${TB}','${B}','${YB}','Term 1','2026-09-01','2026-12-15','2026-12-01','2026-12-10');
  `);
});

beforeEach(async () => {
  await actAsSystem(db);
  await db.exec(`delete from public.report_cards`);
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

const saveDetails = (school = A, learner = LA1, term = TA) =>
  `select public.save_report_details('${school}','${learner}','${term}','Good','Keen','Sports','Nice','promote','2027-01-11',null,null,null,null,null,null,null,null)`;
const submit = (school = A, learner = LA1, term = TA) =>
  `select public.submit_report_card('${school}','${learner}','${term}')`;
const review = (
  decision: string | null,
  reason: string | null = null,
  school = A,
  learner = LA1,
  term = TA,
) =>
  `select public.review_report_card('${school}','${learner}','${term}',${decision === null ? "null" : `'${decision}'`},${reason === null ? "null" : `'${reason}'`})`;

describe("report card submission and administrator review workflow", () => {
  it("lets only the assigned class teacher save report details", async () => {
    await as(ADMIN_A);
    await fails(saveDetails(), /not permitted/);
    await as(TEACHER_B);
    await fails(saveDetails(), /not permitted/);
    await as(STU_A);
    await fails(saveDetails(), /not permitted/);
    await as(TEACHER_A);
    expect(await rows(saveDetails())).toHaveLength(1);
    expect(
      (await rows(`select status from public.report_cards`))[0]["status"],
    ).toBe("draft");
  });

  it("refuses submission until all required report details are saved", async () => {
    await as(TEACHER_A);
    await rows(saveDetails());
    await db.query(
      `update public.report_cards set teacher_remarks = null where school_id = '${A}' and learner_id = '${LA1}'`,
    );
    await fails(
      submit(),
      /Complete these report details before submitting:.*Class teacher remarks/,
    );
    await rows(saveDetails());
    expect((await rows(submit()))).toHaveLength(1);
  });

  it("blocks admins from writing report cards directly through the old policies", async () => {
    await as(TEACHER_A);
    await rows(saveDetails());
    await as(ADMIN_A);
    expect(
      await db.query(
        `update public.report_cards set status = 'confirmed' where school_id = '${A}'`,
      ),
    ).toMatchObject({ affectedRows: 0 });
    expect(
      (await rows(`select status from public.report_cards`))[0]["status"],
    ).toBe("draft");
    await fails(
      `insert into public.report_cards (school_id,learner_id,class_id,term_id,academic_year_id,status) values ('${A}','${LA1}','${CA1}','${TA}','${YA}','confirmed')`,
      /row-level security/,
    );
  });

  it("submits to pending, declines with a required reason, and resubmits on the same row", async () => {
    await as(TEACHER_A);
    await rows(saveDetails());
    const first = (await rows(submit()))[0]["submit_report_card"];
    await as(ADMIN_A);
    await fails(review("decline", null), /Give a reason when declining/);
    await fails(review(null), /invalid review decision/);
    await rows(review("decline", "Check the English class score"));

    const declined = (
      await rows(
        `select status, submission_count, declined_reason from public.report_cards where id = '${first}'`,
      )
    )[0];
    expect(declined["status"]).toBe("declined");
    expect(declined["submission_count"]).toBe(1);
    expect(declined["declined_reason"]).toBe("Check the English class score");
    await as(STU_A);
    expect(await rows(`select * from public.portal_my_reports()`)).toHaveLength(0);

    await as(TEACHER_A);
    await rows(saveDetails());
    const second = (await rows(submit()))[0]["submit_report_card"];
    expect(second).toBe(first);

    const resubmitted = (
      await rows(
        `select status, submission_count, declined_reason, declined_at from public.report_cards where school_id = '${A}'`,
      )
    )[0];
    expect(resubmitted["status"]).toBe("pending");
    expect(resubmitted["submission_count"]).toBe(2);
    expect(resubmitted["declined_reason"]).toBeNull();
    expect(resubmitted["declined_at"]).toBeNull();
    expect(
      await rows(
        `select count(*)::int as n from public.report_cards where school_id = '${A}'`,
      ),
    ).toEqual([{ n: 1 }]);

    await as(TEACHER_A);
    await fails(saveDetails(), /submitted report is awaiting review/);
    await fails(submit(), /already pending review/);
  });

  it("approves only pending reports, endorses the signature, and publishes to the portal", async () => {
    await as(TEACHER_B);
    await rows(saveDetails(B, LB1, TB));
    await rows(submit(B, LB1, TB));
    await as(ADMIN_B);
    await fails(
      review("approve", null, B, LA1, TB),
      /only pending reports can be reviewed/,
    );
    await rows(review("approve", null, B, LB1, TB));

    const approved = (
      await rows(
        `select status, sign_off_mode, signatory_name, confirmed_by from public.report_cards where school_id = '${B}'`,
      )
    )[0];
    expect(approved["status"]).toBe("confirmed");
    expect(approved["sign_off_mode"]).toBe("stamp");
    expect(approved["signatory_name"]).toBe("Head B");
    expect(approved["confirmed_by"]).toBe(ADMIN_B);

    await as(TEACHER_A);
    await rows(saveDetails());
    await rows(submit());
    await as(ADMIN_A);
    await rows(review("approve"));
    await as(STU_A);
    expect(await rows(`select * from public.portal_my_reports()`)).toHaveLength(1);
    await as(ADMIN_A);
    await fails(review("approve"), /only pending reports can be reviewed/);
    await as(TEACHER_A);
    await fails(saveDetails(), /confirmed report is read-only/);
  });

  it("rejects cross-school and unauthenticated review attempts", async () => {
    await as(TEACHER_A);
    await rows(saveDetails());
    await rows(submit());
    for (const user of [ADMIN_B, TEACHER_B, STU_A, OUT]) {
      await as(user);
      await fails(review("approve"), /not permitted/);
      await fails(review("decline", "bad"), /not permitted/);
    }
    await as(TEACHER_B);
    await rows(saveDetails(B, LB1, TB));
    await rows(submit(B, LB1, TB));
    await as(ADMIN_A);
    await fails(
      review("approve", null, B, LB1, TB),
      /not permitted/,
    );
  });
});
