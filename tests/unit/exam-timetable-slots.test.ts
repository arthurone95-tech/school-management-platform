import { describe, expect, it } from "vitest";

import {
  EXAM_SLOT_MAX_CLASSES,
  parseExamTimetableSlotCreateInput,
} from "@/lib/administration/requests";
import {
  createExamTimetableSlots,
  type ExamSlotSelectionInput,
} from "@/lib/server/academics-exams";
import {
  examSubjectOptionsForClasses,
  sharedExamSubjectOptions,
} from "@/lib/server/exam-subjects";

const CLASS_IDS = {
  basic1: "11111111-1111-4111-8111-111111111111",
  basic2: "11111111-1111-4111-8111-111111111112",
  basic9: "11111111-1111-4111-8111-111111111119",
  creche: "11111111-1111-4111-8111-111111111101",
};
const TERM_ID = "22222222-2222-4222-8222-222222222222";
const SCHEDULE_ID = "33333333-3333-4333-8333-333333333333";
const SCHOOL_ID = "44444444-4444-4444-8444-444444444444";

const baseBody = {
  termId: TERM_ID,
  examDate: "2026-12-08",
  startTime: "09:00",
  endTime: "10:30",
  roomName: "Room 5",
  supervisorId: null,
};

describe("parseExamTimetableSlotCreateInput", () => {
  it("still accepts a single-class request", () => {
    const result = parseExamTimetableSlotCreateInput({
      ...baseBody,
      classId: CLASS_IDS.basic1,
      subjectName: "MATHEMATICS",
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.selections).toEqual([
        {
          classId: CLASS_IDS.basic1,
          subjectId: null,
          subjectName: "MATHEMATICS",
        },
      ]);
    }
  });

  it("accepts multiple classes with different subjects", () => {
    const result = parseExamTimetableSlotCreateInput({
      ...baseBody,
      selections: [
        { classId: CLASS_IDS.basic1, subjectName: "MATHEMATICS" },
        { classId: CLASS_IDS.basic2, subjectName: "ENGLISH LANGUAGE" },
        { classId: CLASS_IDS.basic9, subjectName: "CAREER TECHNOLOGY" },
      ],
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.selections).toHaveLength(3);
      expect(result.value.selections[2]?.subjectName).toBe("CAREER TECHNOLOGY");
    }
  });

  it("rejects empty, duplicate, or incomplete class selections", () => {
    expect(
      parseExamTimetableSlotCreateInput({ ...baseBody, selections: [] }),
    ).toEqual({ ok: false, message: `Choose between 1 and ${EXAM_SLOT_MAX_CLASSES} classes.` });
    expect(
      parseExamTimetableSlotCreateInput({
        ...baseBody,
        selections: [
          { classId: CLASS_IDS.basic1, subjectName: "MATHEMATICS" },
          { classId: CLASS_IDS.basic1, subjectName: "MATHEMATICS" },
        ],
      }),
    ).toEqual({ ok: false, message: "A class was selected more than once." });
    expect(
      parseExamTimetableSlotCreateInput({
        ...baseBody,
        selections: [{ classId: CLASS_IDS.basic1, subjectName: null }],
      }),
    ).toEqual({
      ok: false,
      message: "Choose a subject for each selected class.",
    });
  });
});

interface FakeClass {
  readonly id: string;
  readonly name: string;
  readonly ges_level: string | null;
}

/** Minimal Supabase-shaped client for the option and slot-creation helpers. */
function fakeSupabase(
  classRows: FakeClass[],
  inserted: Record<string, unknown>[][] = [],
) {
  return {
    from(table: string) {
      let insertedRows: Record<string, unknown>[] | null = null;
      const query = {
        select() {
          return query;
        },
        eq() {
          return query;
        },
        order() {
          return query;
        },
        lt() {
          return query;
        },
        gt() {
          return query;
        },
        limit() {
          return query;
        },
        in(_column: string, values: string[]) {
          query.then = (resolve: (value: unknown) => unknown) =>
            Promise.resolve({
              data: classRows.filter((row) => values.includes(row.id)),
              error: null,
            }).then(resolve);
          return query;
        },
        maybeSingle() {
          if (table === "schools") {
            return Promise.resolve({
              data: { assessment_mode: "ges_standard" },
              error: null,
            });
          }
          return Promise.resolve({ data: classRows[0] ?? null, error: null });
        },
        insert(rows: Record<string, unknown>[]) {
          insertedRows = rows;
          inserted.push(rows);
          return query;
        },
        then(resolve: (value: unknown) => unknown) {
          if (insertedRows) {
            const rows = insertedRows;
            insertedRows = null;
            return Promise.resolve({
              data: rows.map((row, index) => ({
                ...row,
                id: `slot-${index}`,
                subjects: null,
                classes: classRows.find((c) => c.id === row["class_id"]) ?? null,
              })),
              error: null,
            }).then(resolve);
          }
          return Promise.resolve({ data: [], error: null }).then(resolve);
        },
      };
      return query;
    },
  };
}

const CLASSES: FakeClass[] = [
  { id: CLASS_IDS.basic1, name: "Basic 1", ges_level: "basic1" },
  { id: CLASS_IDS.basic2, name: "Basic 2", ges_level: "basic2" },
  { id: CLASS_IDS.basic9, name: "Basic 9", ges_level: "jhs3" },
  { id: CLASS_IDS.creche, name: "Creche", ges_level: "creche" },
];

describe("exam subject resolution and multi-class slot creation", () => {
  it("shares one subject list across classes in the same curriculum group", async () => {
    const result = await examSubjectOptionsForClasses(
      fakeSupabase(CLASSES) as never,
      SCHOOL_ID,
      [CLASS_IDS.basic1, CLASS_IDS.basic2],
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const shared = sharedExamSubjectOptions(result.classes);
    expect(shared.map((s) => s.name)).toContain("MATHEMATICS");
    expect(shared.map((s) => s.name)).not.toContain("CAREER TECHNOLOGY");
  });

  it("gives JHS and Creche different subject lists", async () => {
    const result = await examSubjectOptionsForClasses(
      fakeSupabase(CLASSES) as never,
      SCHOOL_ID,
      [CLASS_IDS.basic1, CLASS_IDS.basic9, CLASS_IDS.creche],
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const jhs = result.classes.find((c) => c.id === CLASS_IDS.basic9);
    const basic = result.classes.find((c) => c.id === CLASS_IDS.basic1);
    const creche = result.classes.find((c) => c.id === CLASS_IDS.creche);
    expect(jhs?.subjects.map((s) => s.name)).toContain("CAREER TECHNOLOGY");
    expect(basic?.subjects.map((s) => s.name)).not.toContain("CAREER TECHNOLOGY");
    expect(creche?.subjects.map((s) => s.name)).toContain("Fine Motor Skills");
    expect(sharedExamSubjectOptions(result.classes)).toHaveLength(0);
  });

  it("creates one row per selected class when subjects fit each class", async () => {
    const inserted: Record<string, unknown>[][] = [];
    const selections: ExamSlotSelectionInput[] = [
      { classId: CLASS_IDS.basic1, subjectId: null, subjectName: "MATHEMATICS" },
      { classId: CLASS_IDS.basic2, subjectId: null, subjectName: "MATHEMATICS" },
      {
        classId: CLASS_IDS.basic9,
        subjectId: null,
        subjectName: "CAREER TECHNOLOGY",
      },
    ];
    const result = await createExamTimetableSlots({
      supabase: fakeSupabase(CLASSES, inserted) as never,
      schoolId: SCHOOL_ID,
      examScheduleId: SCHEDULE_ID,
      selections,
      examDate: "2026-12-08",
      startTime: "09:00",
      endTime: "10:30",
      roomName: "Room 5",
      supervisorId: null,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.slots).toHaveLength(3);
    expect(inserted).toHaveLength(1);
    expect(inserted[0]?.map((row) => row["class_id"])).toEqual([
      CLASS_IDS.basic1,
      CLASS_IDS.basic2,
      CLASS_IDS.basic9,
    ]);
    expect(inserted[0]?.map((row) => row["subject_name"])).toEqual([
      "MATHEMATICS",
      "MATHEMATICS",
      "CAREER TECHNOLOGY",
    ]);
  });

  it("rejects a subject that does not belong to one of the selected classes", async () => {
    const inserted: Record<string, unknown>[][] = [];
    const result = await createExamTimetableSlots({
      supabase: fakeSupabase(CLASSES, inserted) as never,
      schoolId: SCHOOL_ID,
      examScheduleId: SCHEDULE_ID,
      selections: [
        { classId: CLASS_IDS.basic1, subjectId: null, subjectName: "MATHEMATICS" },
        {
          classId: CLASS_IDS.basic9,
          subjectId: null,
          subjectName: "CAREER TECHNOLOGY",
        },
      ],
      examDate: "2026-12-08",
      startTime: "09:00",
      endTime: "10:30",
      roomName: null,
      supervisorId: null,
    });
    expect(result.ok).toBe(true); // Career Technology is valid for Basic 9
    const invalid = await createExamTimetableSlots({
      supabase: fakeSupabase(CLASSES, inserted) as never,
      schoolId: SCHOOL_ID,
      examScheduleId: SCHEDULE_ID,
      selections: [
        { classId: CLASS_IDS.basic1, subjectId: null, subjectName: "MATHEMATICS" },
        { classId: CLASS_IDS.creche, subjectId: null, subjectName: "MATHEMATICS" },
      ],
      examDate: "2026-12-08",
      startTime: "09:00",
      endTime: "10:30",
      roomName: null,
      supervisorId: null,
    });
    expect(invalid).toEqual({
      ok: false,
      reason: "invalid",
      message:
        "A chosen subject is not offered for one of the selected classes. Pick a subject from each class's own list.",
    });
    expect(inserted).toHaveLength(1);
  });

  it("rejects a class from another school", async () => {
    const result = await examSubjectOptionsForClasses(
      fakeSupabase(CLASSES) as never,
      SCHOOL_ID,
      ["99999999-9999-4999-8999-999999999999"],
    );
    expect(result).toEqual({
      ok: false,
      reason: "not_found",
      message: "One of the selected classes could not be found.",
    });
  });
});
