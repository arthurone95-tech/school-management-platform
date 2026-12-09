import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createTestDatabase } from "./harness";

/**
 * Verifies the database-level academic integrity rules added by
 * `20261209000001_academic_integrity.sql` (D-044). The rules must hold even when
 * the application layer is bypassed, so each case writes directly to the
 * database as the owner.
 */

const SCHOOL = "11111111-1111-4111-8111-111111111111";

const YEAR_1 = "aaaaaaaa-4444-4000-8000-000000000001";
const YEAR_2 = "aaaaaaaa-4444-4000-8000-000000000002";
const YEAR_3 = "aaaaaaaa-4444-4000-8000-000000000003";
const YEAR_4 = "aaaaaaaa-4444-4000-8000-000000000004";
const YEAR_5 = "aaaaaaaa-4444-4000-8000-000000000005";
const YEAR_6 = "aaaaaaaa-4444-4000-8000-000000000006";

const TERM_1 = "aaaaaaaa-5555-4000-8000-000000000001";
const TERM_2 = "aaaaaaaa-5555-4000-8000-000000000002";
const TERM_3 = "aaaaaaaa-5555-4000-8000-000000000003";
const TERM_4 = "aaaaaaaa-5555-4000-8000-000000000004";
const TERM_5 = "aaaaaaaa-5555-4000-8000-000000000005";
const TERM_6A = "aaaaaaaa-5555-4000-8000-000000000006";
const TERM_6B = "aaaaaaaa-5555-4000-8000-000000000007";

const SCHEDULE_3A = "aaaaaaaa-6666-4000-8000-000000000003";
const SCHEDULE_3B = "aaaaaaaa-6666-4000-8000-000000000004";
const SCHEDULE_4 = "aaaaaaaa-6666-4000-8000-000000000014";
const SCHEDULE_5 = "aaaaaaaa-6666-4000-8000-000000000005";

let db: PGlite;

async function addYear(
  id: string,
  name: string,
  startsOn = "2026-01-01",
  endsOn = "2026-12-31",
): Promise<void> {
  await db.exec(`
    insert into public.academic_years (id, school_id, name, starts_on, ends_on)
    values ('${id}', '${SCHOOL}', '${name}', '${startsOn}', '${endsOn}');
  `);
}

async function addTerm(input: {
  readonly id: string;
  readonly yearId: string;
  readonly name: string;
  readonly startsOn: string;
  readonly endsOn: string;
  readonly vacationStart?: string | null;
  readonly vacationEnd?: string | null;
  readonly examStart?: string | null;
  readonly examEnd?: string | null;
}): Promise<void> {
  const nullable = (value: string | null | undefined) =>
    value === null || value === undefined ? "null" : `'${value}'`;

  await db.exec(`
    insert into public.terms (
      id, school_id, academic_year_id, name, starts_on, ends_on,
      vacation_start, vacation_end, exam_start, exam_end
    ) values (
      '${input.id}', '${SCHOOL}', '${input.yearId}', '${input.name}',
      '${input.startsOn}', '${input.endsOn}',
      ${nullable(input.vacationStart)}, ${nullable(input.vacationEnd)},
      ${nullable(input.examStart)}, ${nullable(input.examEnd)}
    );
  `);
}

beforeAll(async () => {
  db = await createTestDatabase();
  await db.exec(`
    insert into public.schools (id, name, code)
    values ('${SCHOOL}', 'Integrity School', 'ALPHA01');
  `);
});

afterAll(async () => {
  await db.close();
});

describe("term windows", () => {
  it("rejects a vacation that starts inside the term", async () => {
    await addYear(YEAR_1, "2026/27 Integrity 1");

    await expect(
      addTerm({
        id: TERM_1,
        yearId: YEAR_1,
        name: "Term 1",
        startsOn: "2026-09-01",
        endsOn: "2026-12-15",
        vacationStart: "2026-12-01",
        vacationEnd: "2026-12-20",
      }),
    ).rejects.toThrow(/terms_vacation_window_check/);
  });

  it("rejects an examination window that ends after the term", async () => {
    await addYear(YEAR_2, "2026/27 Integrity 2");

    await expect(
      addTerm({
        id: TERM_2,
        yearId: YEAR_2,
        name: "Term 1",
        startsOn: "2026-09-01",
        endsOn: "2026-12-15",
        examStart: "2026-12-01",
        examEnd: "2026-12-20",
      }),
    ).rejects.toThrow(/terms_exam_window_check/);
  });

  it("rejects a term that overlaps a sibling term's vacation", async () => {
    await addYear(YEAR_6, "2026/27 Integrity 6");
    await addTerm({
      id: TERM_6A,
      yearId: YEAR_6,
      name: "Term 1",
      startsOn: "2026-01-05",
      endsOn: "2026-04-30",
      vacationStart: "2026-05-01",
      vacationEnd: "2026-05-31",
    });

    await expect(
      addTerm({
        id: TERM_6B,
        yearId: YEAR_6,
        name: "Term 2",
        startsOn: "2026-05-10",
        endsOn: "2026-07-31",
      }),
    ).rejects.toThrow(/overlaps Term 1's vacation/);
  });
});

describe("exam schedules", () => {
  it("allows only one schedule per school and term", async () => {
    await addYear(YEAR_3, "2026/27 Integrity 3");
    await addTerm({
      id: TERM_3,
      yearId: YEAR_3,
      name: "Term 1",
      startsOn: "2026-09-01",
      endsOn: "2026-12-15",
      examStart: "2026-12-01",
      examEnd: "2026-12-10",
    });

    await db.exec(`
      insert into public.exam_schedules
        (id, school_id, term_id, name, starts_on, ends_on, status)
      values
        ('${SCHEDULE_3A}', '${SCHOOL}', '${TERM_3}', 'First', '2026-12-01', '2026-12-10', 'DRAFT');
    `);

    await expect(
      db.exec(`
        insert into public.exam_schedules
          (id, school_id, term_id, name, starts_on, ends_on, status)
        values
          ('${SCHEDULE_3B}', '${SCHOOL}', '${TERM_3}', 'Second', '2026-12-01', '2026-12-10', 'DRAFT');
      `),
    ).rejects.toThrow(/exam_schedules_one_per_term_idx|duplicate key/);

    await expect(
      db.exec(`
        update public.exam_schedules
        set status = 'SCHEDULED'
        where id = '${SCHEDULE_3A}';
      `),
    ).rejects.toThrow(/exam_schedules_status_check/);
  });

  it("requires the timetable dates to match the term window", async () => {
    await addYear(YEAR_4, "2026/27 Integrity 4");
    await addTerm({
      id: TERM_4,
      yearId: YEAR_4,
      name: "Term 1",
      startsOn: "2026-09-01",
      endsOn: "2026-12-15",
      examStart: "2026-12-01",
      examEnd: "2026-12-10",
    });

    await expect(
      db.exec(`
        insert into public.exam_schedules
          (id, school_id, term_id, name, starts_on, ends_on, status)
        values
          ('${SCHEDULE_4}', '${SCHOOL}', '${TERM_4}', 'Wrong dates', '2026-12-02', '2026-12-10', 'DRAFT');
      `),
    ).rejects.toThrow(/must match the term window/);
  });

  it("follows the term window and disappears when the window is cleared", async () => {
    await addYear(YEAR_5, "2026/27 Integrity 5");
    await addTerm({
      id: TERM_5,
      yearId: YEAR_5,
      name: "Term 1",
      startsOn: "2026-09-01",
      endsOn: "2026-12-15",
      examStart: "2026-12-01",
      examEnd: "2026-12-10",
    });
    await db.exec(`
      insert into public.exam_schedules
        (id, school_id, term_id, name, starts_on, ends_on, status)
      values
        ('${SCHEDULE_5}', '${SCHOOL}', '${TERM_5}', 'Term timetable', '2026-12-01', '2026-12-10', 'DRAFT');
    `);

    await db.exec(`
      update public.terms
      set exam_start = '2026-12-01', exam_end = '2026-12-12'
      where id = '${TERM_5}';
    `);
    const moved = await db.query<{ starts_on: string; ends_on: string }>(`
      select starts_on::text as starts_on, ends_on::text as ends_on
      from public.exam_schedules
      where id = '${SCHEDULE_5}';
    `);
    expect(moved.rows).toEqual([
      { starts_on: "2026-12-01", ends_on: "2026-12-12" },
    ]);

    await db.exec(`
      update public.terms
      set exam_start = null, exam_end = null
      where id = '${TERM_5}';
    `);
    const removed = await db.query(`
      select id from public.exam_schedules where id = '${SCHEDULE_5}';
    `);
    expect(removed.rows).toHaveLength(0);
  });
});

describe("calendar events", () => {
  it("rejects the retired EXAM event type", async () => {
    await expect(
      db.exec(`
        insert into public.academic_events
          (school_id, title, event_type, starts_on, ends_on)
        values
          ('${SCHOOL}', 'Legacy exam', 'EXAM', '2026-12-01', '2026-12-01');
      `),
    ).rejects.toThrow(/academic_events_event_type_check/);
  });
});
