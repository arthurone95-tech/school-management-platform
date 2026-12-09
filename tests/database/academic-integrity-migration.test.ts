import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createTestDatabase } from "./harness";

/**
 * Exercises the destructive normalization in
 * `20261209000001_academic_integrity.sql` against seeded pre-migration data.
 * The other database tests start from an empty database, so they verify the
 * resulting rules but not the merge and cleanup steps themselves.
 */

const MIGRATION = "20261209000001_academic_integrity.sql";
const MIGRATION_SQL = readFileSync(
  fileURLToPath(
    new URL(`../../supabase/migrations/${MIGRATION}`, import.meta.url),
  ),
  "utf8",
);

const SCHOOL = "11111111-1111-4111-8111-111111111111";

const YEAR = "aaaaaaaa-4444-4000-8000-000000000001";

const TERM_KEEP = "aaaaaaaa-5555-4000-8000-000000000001";
const TERM_INVALID = "aaaaaaaa-5555-4000-8000-000000000002";
const TERM_NO_WINDOW = "aaaaaaaa-5555-4000-8000-000000000003";
const TERM_OVERLAP = "aaaaaaaa-5555-4000-8000-000000000004";

const CLASS = "aaaaaaaa-6666-4000-8000-000000000001";
const SUBJECT = "aaaaaaaa-7777-4000-8000-000000000001";

const SCHEDULE_KEEP = "aaaaaaaa-8888-4000-8000-000000000001";
const SCHEDULE_DUPLICATE = "aaaaaaaa-8888-4000-8000-000000000002";
const SCHEDULE_INVALID = "aaaaaaaa-8888-4000-8000-000000000003";
const SCHEDULE_NO_WINDOW = "aaaaaaaa-8888-4000-8000-000000000004";

const SLOT_A = "aaaaaaaa-9999-4000-8000-000000000001";
const SLOT_B = "aaaaaaaa-9999-4000-8000-000000000002";
const SLOT_C = "aaaaaaaa-9999-4000-8000-000000000003";
const SLOT_D = "aaaaaaaa-9999-4000-8000-000000000004";
const SLOT_INVALID = "aaaaaaaa-9999-4000-8000-000000000005";
const SLOT_NO_WINDOW = "aaaaaaaa-9999-4000-8000-000000000006";

let db: PGlite;

beforeAll(async () => {
  db = await createTestDatabase({ before: MIGRATION });

  await db.exec(`
    insert into public.schools (id, name, code)
    values ('${SCHOOL}', 'Migration School', 'ALPHA01');

    insert into public.academic_years (id, school_id, name, starts_on, ends_on)
    values ('${YEAR}', '${SCHOOL}', '2026/27', '2026-01-01', '2027-07-31');

    insert into public.terms (
      id, school_id, academic_year_id, name, starts_on, ends_on,
      vacation_start, vacation_end, exam_start, exam_end
    ) values
      ('${TERM_KEEP}', '${SCHOOL}', '${YEAR}', 'Term 1', '2026-09-01', '2026-12-15', '2026-12-15', '2026-12-31', '2026-12-01', '2026-12-10'),
      ('${TERM_INVALID}', '${SCHOOL}', '${YEAR}', 'Term 2', '2026-09-01', '2026-12-15', '2026-12-01', '2026-12-20', '2026-12-01', '2026-12-20'),
      ('${TERM_NO_WINDOW}', '${SCHOOL}', '${YEAR}', 'Term 3', '2027-01-05', '2027-03-27', null, null, null, null),
      ('${TERM_OVERLAP}', '${SCHOOL}', '${YEAR}', 'Term 4', '2026-12-20', '2027-03-31', null, null, null, null);

    insert into public.classes (id, school_id, name)
    values ('${CLASS}', '${SCHOOL}', 'Primary 1');

    insert into public.subjects (id, school_id, name, code)
    values ('${SUBJECT}', '${SCHOOL}', 'English', 'ENG');

    insert into public.academic_events
      (school_id, title, event_type, starts_on, ends_on)
    values
      ('${SCHOOL}', 'Legacy examination', 'EXAM', '2026-12-01', '2026-12-01');

    insert into public.exam_schedules
      (id, school_id, term_id, name, starts_on, ends_on, status, created_at)
    values
      ('${SCHEDULE_KEEP}', '${SCHOOL}', '${TERM_KEEP}', 'Keep this one', '2026-12-01', '2026-12-10', 'SCHEDULED', '2026-11-01T00:00:00Z'),
      ('${SCHEDULE_DUPLICATE}', '${SCHOOL}', '${TERM_KEEP}', 'Duplicate', '2026-12-02', '2026-12-10', 'PUBLISHED', '2026-11-02T00:00:00Z'),
      ('${SCHEDULE_INVALID}', '${SCHOOL}', '${TERM_INVALID}', 'Invalid window', '2026-12-01', '2026-12-10', 'IN_PROGRESS', '2026-11-03T00:00:00Z'),
      ('${SCHEDULE_NO_WINDOW}', '${SCHOOL}', '${TERM_NO_WINDOW}', 'No window', '2027-02-01', '2027-02-05', 'COMPLETED', '2026-11-04T00:00:00Z');

    insert into public.exam_timetable_slots
      (id, school_id, exam_schedule_id, subject_id, class_id, exam_date, start_time, end_time)
    values
      ('${SLOT_A}', '${SCHOOL}', '${SCHEDULE_KEEP}', '${SUBJECT}', '${CLASS}', '2026-12-03', '09:00', '11:00'),
      ('${SLOT_B}', '${SCHOOL}', '${SCHEDULE_KEEP}', '${SUBJECT}', '${CLASS}', '2026-12-20', '09:00', '11:00'),
      ('${SLOT_C}', '${SCHOOL}', '${SCHEDULE_KEEP}', '${SUBJECT}', '${CLASS}', '2026-12-03', '09:00', '11:00'),
      ('${SLOT_D}', '${SCHOOL}', '${SCHEDULE_DUPLICATE}', '${SUBJECT}', '${CLASS}', '2026-12-04', '09:00', '11:00'),
      ('${SLOT_INVALID}', '${SCHOOL}', '${SCHEDULE_INVALID}', '${SUBJECT}', '${CLASS}', '2026-12-03', '09:00', '11:00'),
      ('${SLOT_NO_WINDOW}', '${SCHOOL}', '${SCHEDULE_NO_WINDOW}', '${SUBJECT}', '${CLASS}', '2027-02-02', '09:00', '11:00');
  `);

  await db.exec(MIGRATION_SQL);
});

afterAll(async () => {
  await db.close();
});

describe("academic integrity migration", () => {
  it("converts legacy EXAM events to GENERAL", async () => {
    const events = await db.query<{ event_type: string }>(`
      select event_type from public.academic_events;
    `);
    expect(events.rows).toEqual([{ event_type: "GENERAL" }]);
  });

  it("clears invalid term windows and vacations overlapping a sibling term", async () => {
    const kept = await db.query<{
      vacation_start: string | null;
      vacation_end: string | null;
      exam_start: string | null;
      exam_end: string | null;
    }>(`
      select vacation_start::text as vacation_start,
             vacation_end::text as vacation_end,
             exam_start::text as exam_start,
             exam_end::text as exam_end
      from public.terms where id = '${TERM_KEEP}';
    `);
    expect(kept.rows).toEqual([
      {
        vacation_start: null,
        vacation_end: null,
        exam_start: "2026-12-01",
        exam_end: "2026-12-10",
      },
    ]);

    const invalid = await db.query<{
      vacation_start: string | null;
      vacation_end: string | null;
      exam_start: string | null;
      exam_end: string | null;
    }>(`
      select vacation_start::text as vacation_start,
             vacation_end::text as vacation_end,
             exam_start::text as exam_start,
             exam_end::text as exam_end
      from public.terms where id = '${TERM_INVALID}';
    `);
    expect(invalid.rows).toEqual([
      {
        vacation_start: null,
        vacation_end: null,
        exam_start: null,
        exam_end: null,
      },
    ]);
  });

  it("keeps one schedule per term and merges the duplicate's slots", async () => {
    const schedules = await db.query<{
      id: string;
      term_id: string;
      status: string;
      starts_on: string;
      ends_on: string;
    }>(`
      select id, term_id, status,
             starts_on::text as starts_on, ends_on::text as ends_on
      from public.exam_schedules
      order by id;
    `);
    expect(schedules.rows).toEqual([
      {
        id: SCHEDULE_KEEP,
        term_id: TERM_KEEP,
        status: "DRAFT",
        starts_on: "2026-12-01",
        ends_on: "2026-12-10",
      },
    ]);

    const slots = await db.query<{
      id: string;
      exam_schedule_id: string;
      exam_date: string;
    }>(`
      select id, exam_schedule_id, exam_date::text as exam_date
      from public.exam_timetable_slots
      order by id;
    `);
    expect(slots.rows).toEqual([
      {
        id: SLOT_A,
        exam_schedule_id: SCHEDULE_KEEP,
        exam_date: "2026-12-03",
      },
      {
        id: SLOT_D,
        exam_schedule_id: SCHEDULE_KEEP,
        exam_date: "2026-12-04",
      },
    ]);
  });

  it("removes schedules whose term has no examination window", async () => {
    const removed = await db.query<{ id: string }>(`
      select id from public.exam_schedules
      where id in ('${SCHEDULE_INVALID}', '${SCHEDULE_NO_WINDOW}');
    `);
    expect(removed.rows).toHaveLength(0);

    const orphanSlots = await db.query<{ id: string }>(`
      select id from public.exam_timetable_slots
      where exam_schedule_id in ('${SCHEDULE_INVALID}', '${SCHEDULE_NO_WINDOW}');
    `);
    expect(orphanSlots.rows).toHaveLength(0);
  });
});
