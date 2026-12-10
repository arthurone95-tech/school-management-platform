import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createTestDatabase } from "./harness";

/**
 * Verifies `20261210000001_exam_slot_subject_name.sql`.
 *
 * GES/NaCCA subjects are not rows in `public.subjects`, so an exam slot must be
 * able to name one directly. The constraint keeps the two sources exclusive:
 * exactly one of `subject_id` and `subject_name` is set.
 */

const SCHOOL = "11111111-1111-4111-8111-111111111111";
const CLASS = "22222222-2222-4222-8222-222222222222";
const YEAR = "33333333-3333-4333-8333-333333333333";
const TERM = "44444444-4444-4444-8444-444444444444";
const SCHEDULE = "55555555-5555-4555-8555-555555555555";
const SUBJECT = "66666666-6666-4666-8666-666666666666";

let db: PGlite;

beforeAll(async () => {
  db = await createTestDatabase();
  await db.exec(`
    insert into public.schools (id, name, code)
    values ('${SCHOOL}', 'Exam School', 'EXAM01');
    insert into public.classes (id, school_id, name, ges_level)
    values ('${CLASS}', '${SCHOOL}', 'Basic 1', 'basic1');
    insert into public.academic_years (id, school_id, name, starts_on, ends_on)
    values ('${YEAR}', '${SCHOOL}', '2026/27', '2026-09-01', '2027-07-31');
    insert into public.terms
      (id, school_id, academic_year_id, name, starts_on, ends_on, exam_start, exam_end)
    values
      ('${TERM}', '${SCHOOL}', '${YEAR}', 'Term 1', '2026-09-01', '2026-12-15', '2026-12-01', '2026-12-10');
    insert into public.subjects (id, school_id, name)
    values ('${SUBJECT}', '${SCHOOL}', 'Mathematics');
    insert into public.exam_schedules
      (id, school_id, term_id, name, starts_on, ends_on, status)
    values
      ('${SCHEDULE}', '${SCHOOL}', '${TERM}', 'End of term', '2026-12-01', '2026-12-10', 'DRAFT');
  `);
});

afterAll(async () => {
  await db.close();
});

async function insertSlot(
  subjectId: string | null,
  subjectName: string | null,
) {
  await db.query(
    `insert into public.exam_timetable_slots
       (school_id, exam_schedule_id, subject_id, subject_name, class_id,
        exam_date, start_time, end_time)
     values ($1, $2, $3, $4, $5, '2026-12-02', '09:00', '11:00');`,
    [SCHOOL, SCHEDULE, subjectId, subjectName, CLASS],
  );
}

describe("exam timetable slot subject source", () => {
  it("accepts a school-defined subject by id", async () => {
    await expect(insertSlot(SUBJECT, null)).resolves.toBeUndefined();
  });

  it("accepts a GES/NaCCA subject by name without a subjects row", async () => {
    await expect(insertSlot(null, "English Language")).resolves.toBeUndefined();
  });

  it("stores the named subject", async () => {
    await insertSlot(null, "Integrated Science");
    const result = await db.query<{
      subject_id: string | null;
      subject_name: string;
    }>(
      `select subject_id, subject_name
       from public.exam_timetable_slots
       where subject_name = 'Integrated Science';`,
    );
    expect(result.rows).toEqual([
      { subject_id: null, subject_name: "Integrated Science" },
    ]);
  });

  it("rejects a slot with neither a subject id nor a name", async () => {
    await expect(insertSlot(null, null)).rejects.toThrow(/constraint/i);
  });

  it("rejects a slot that sets both a subject id and a name", async () => {
    await expect(insertSlot(SUBJECT, "Mathematics")).rejects.toThrow(
      /constraint/i,
    );
  });

  it("rejects a blank subject name", async () => {
    await expect(insertSlot(null, "   ")).rejects.toThrow(/constraint/i);
  });

  it("rejects an over-long subject name", async () => {
    await expect(insertSlot(null, "x".repeat(121))).rejects.toThrow(
      /constraint/i,
    );
  });
});
