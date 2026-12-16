import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import {
  actAsAnonymous,
  actAsSystem,
  actAsUser,
  createTestDatabase,
} from "./harness";

/**
 * Verifies `20261210000002_support_reports.sql`.
 *
 * A technical issue report belongs to exactly one school and to the
 * administrator who filed it. These checks cover the school boundary, the
 * reporter attribution and the rule that a report is a record rather than a
 * deletable message. PGlite is not Supabase, so they supplement rather than
 * replace live verification.
 */

const SCHOOL_A = "11111111-1111-4111-8111-111111111111";
const SCHOOL_B = "22222222-2222-4222-8222-222222222222";

const ADMIN_A = "aaaaaaaa-0000-4000-8000-000000000001";
const ADMIN_B = "bbbbbbbb-0000-4000-8000-000000000001";
const TEACHER_A = "aaaaaaaa-0000-4000-8000-000000000002";
const OUTSIDER = "cccccccc-0000-4000-8000-000000000001";

const MEMBERSHIP_ADMIN_A = "aaaaaaaa-3333-4000-8000-000000000001";
const MEMBERSHIP_TEACHER_A = "aaaaaaaa-3333-4000-8000-000000000002";
const MEMBERSHIP_ADMIN_B = "bbbbbbbb-3333-4000-8000-000000000001";

const REPORT_A = "aaaaaaaa-4444-4000-8000-000000000001";
const REPORT_B = "bbbbbbbb-4444-4000-8000-000000000001";

let db: PGlite;

beforeAll(async () => {
  db = await createTestDatabase();

  await db.exec(`
    insert into public.schools (id, name, code) values
      ('${SCHOOL_A}', 'Alpha Basic School', 'ALPHA01'),
      ('${SCHOOL_B}', 'Brave Basic School', 'BRAVE12');

    insert into auth.users (id) values
      ('${ADMIN_A}'), ('${ADMIN_B}'), ('${TEACHER_A}'), ('${OUTSIDER}');

    insert into public.school_members (id, school_id, user_id, role, status) values
      ('${MEMBERSHIP_ADMIN_A}', '${SCHOOL_A}', '${ADMIN_A}', 'school_administrator', 'active'),
      ('${MEMBERSHIP_TEACHER_A}', '${SCHOOL_A}', '${TEACHER_A}', 'teacher', 'active'),
      ('${MEMBERSHIP_ADMIN_B}', '${SCHOOL_B}', '${ADMIN_B}', 'school_administrator', 'active');
  `);

  await actAsUser(db, ADMIN_A);
  await db.exec(`
    insert into public.support_reports (
      id, school_id, created_by, issue, affected_page, browser
    ) values (
      '${REPORT_A}', '${SCHOOL_A}', '${ADMIN_A}',
      'The examinations form refuses to save a term.',
      'Academics > Examinations', 'Google Chrome'
    );
  `);

  await actAsUser(db, ADMIN_B);
  await db.exec(`
    insert into public.support_reports (
      id, school_id, created_by, issue, affected_page
    ) values (
      '${REPORT_B}', '${SCHOOL_B}', '${ADMIN_B}',
      'Report cards show the wrong signature block.',
      'Reports > Cards'
    );
  `);
});

afterAll(async () => {
  await db.close();
});

beforeEach(async () => {
  await actAsSystem(db);
});

async function visibleReportIds(userId: string): Promise<string[]> {
  await actAsUser(db, userId);
  const result = await db.query<{ id: string }>(
    `select id from public.support_reports order by id;`,
  );
  return result.rows.map((row) => row.id);
}

describe("support reports", () => {
  it("lets an administrator read only their own school's reports", async () => {
    await expect(visibleReportIds(ADMIN_A)).resolves.toEqual([REPORT_A]);
    await expect(visibleReportIds(ADMIN_B)).resolves.toEqual([REPORT_B]);
  });

  it("hides reports from teachers and outsiders", async () => {
    await expect(visibleReportIds(TEACHER_A)).resolves.toEqual([]);
    await expect(visibleReportIds(OUTSIDER)).resolves.toEqual([]);
  });

  it("refuses a report written into another school", async () => {
    await actAsUser(db, ADMIN_A);
    await expect(
      db.exec(`
        insert into public.support_reports (
          id, school_id, created_by, issue, affected_page
        ) values (
          'aaaaaaaa-4444-4000-8000-000000000002', '${SCHOOL_B}', '${ADMIN_A}',
          'Trying to write outside my own school.',
          'Dashboard'
        );
      `),
    ).rejects.toThrow();
  });

  it("refuses a report attributed to another administrator", async () => {
    await actAsUser(db, ADMIN_A);
    await expect(
      db.exec(`
        insert into public.support_reports (
          id, school_id, created_by, issue, affected_page
        ) values (
          'aaaaaaaa-4444-4000-8000-000000000003', '${SCHOOL_A}', '${ADMIN_B}',
          'Trying to file on behalf of somebody else.',
          'Dashboard'
        );
      `),
    ).rejects.toThrow();
  });

  it("refuses a report from a teacher", async () => {
    await actAsUser(db, TEACHER_A);
    await expect(
      db.exec(`
        insert into public.support_reports (
          id, school_id, created_by, issue, affected_page
        ) values (
          'aaaaaaaa-4444-4000-8000-000000000004', '${SCHOOL_A}', '${TEACHER_A}',
          'A teacher should not be able to file this.',
          'Dashboard'
        );
      `),
    ).rejects.toThrow();
  });

  it("rejects a description that is too short", async () => {
    await actAsUser(db, ADMIN_A);
    await expect(
      db.exec(`
        insert into public.support_reports (
          id, school_id, created_by, issue, affected_page
        ) values (
          'aaaaaaaa-4444-4000-8000-000000000005', '${SCHOOL_A}', '${ADMIN_A}',
          'short', 'Dashboard'
        );
      `),
    ).rejects.toThrow();
  });

  it("lets an administrator triage but not delete a report", async () => {
    await actAsUser(db, ADMIN_A);
    await db.exec(`
      update public.support_reports
      set status = 'resolved'
      where id = '${REPORT_A}';
    `);

    const updated = await db.query<{ status: string }>(
      `select status from public.support_reports where id = '${REPORT_A}';`,
    );
    expect(updated.rows[0]?.status).toBe("resolved");

    await expect(
      db.exec(`delete from public.support_reports where id = '${REPORT_A}';`),
    ).rejects.toThrow();
  });

  it("does not expose reports to anonymous callers", async () => {
    await actAsAnonymous(db);
    await expect(
      db.query(`select id from public.support_reports;`),
    ).rejects.toThrow();
  });
});
