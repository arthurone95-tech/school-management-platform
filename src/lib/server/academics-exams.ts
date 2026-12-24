import "server-only";

import type {
  ExamScheduleSummary,
  ExamTimetableSlotSummary,
} from "@/lib/administration/types";
import type { createSupabaseServerClient } from "@/lib/supabase/server";

import { examSubjectKey, examSubjectOptionsForClasses } from "./exam-subjects";

type ServerClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;

export type FailureReason = "not_found" | "duplicate" | "invalid" | "other";

export interface Failure {
  readonly ok: false;
  readonly reason: FailureReason;
  readonly message: string;
}

function classify(error: unknown): FailureReason {
  const code = (error as { code?: string } | null)?.code;
  switch (code) {
    case "23505":
      return "duplicate";
    case "23514":
    case "23503":
      return "invalid";
    default:
      return "other";
  }
}

function failureMessage(reason: FailureReason, subject: string): string {
  switch (reason) {
    case "duplicate":
      return `${subject} with that name already exists.`;
    case "invalid":
      return `That ${subject.toLowerCase()} is not valid.`;
    case "not_found":
      return `The ${subject.toLowerCase()} could not be found.`;
    default:
      return `The ${subject.toLowerCase()} could not be saved.`;
  }
}

// ---------------------------------------------------------------------------
// Exam schedules
// ---------------------------------------------------------------------------

interface ExamScheduleRow {
  readonly id: string;
  readonly term_id: string;
  readonly name: string;
  readonly starts_on: string;
  readonly ends_on: string;
  readonly status: string;
}

function toExamSchedule(row: ExamScheduleRow): ExamScheduleSummary {
  return {
    id: row.id,
    termId: row.term_id,
    name: row.name,
    startsOn: row.starts_on,
    endsOn: row.ends_on,
    status: row.status,
  };
}

export async function listExamSchedules(
  supabase: ServerClient,
  schoolId: string,
  termId: string | null,
): Promise<ExamScheduleSummary[] | null> {
  let query = supabase
    .from("exam_schedules")
    .select("id, term_id, name, starts_on, ends_on, status")
    .eq("school_id", schoolId)
    .order("starts_on", { ascending: true });

  if (termId !== null) {
    query = query.eq("term_id", termId);
  }

  const { data, error } = await query;
  if (error || !data) {
    return null;
  }
  return (data as ExamScheduleRow[]).map(toExamSchedule);
}

/**
 * Returns the timetable schedule for a term, creating it from the term's
 * examination window on first use (D-042). The term is the single source of
 * truth for the exam dates, so the schedule cannot drift from it.
 */
export async function ensureExamScheduleForTerm(input: {
  readonly supabase: ServerClient;
  readonly schoolId: string;
  readonly termId: string;
}): Promise<
  | { readonly ok: true; readonly schedule: ExamScheduleSummary }
  | {
      readonly ok: false;
      readonly reason: FailureReason;
      readonly message: string;
    }
> {
  const { supabase, schoolId, termId } = input;

  const { data: term, error: termError } = await supabase
    .from("terms")
    .select("id, name, exam_start, exam_end")
    .eq("id", termId)
    .eq("school_id", schoolId)
    .maybeSingle();

  if (termError) {
    return {
      ok: false,
      reason: "other",
      message: failureMessage("other", "Term"),
    };
  }
  if (!term) {
    return {
      ok: false,
      reason: "not_found",
      message: failureMessage("not_found", "Term"),
    };
  }

  const examStart = term.exam_start as string | null;
  const examEnd = term.exam_end as string | null;
  if (examStart === null || examEnd === null) {
    return {
      ok: false,
      reason: "invalid",
      message:
        "Set the examination dates on this term first (Academic Years & Terms → Edit term).",
    };
  }

  const { data: existing, error: existingError } = await supabase
    .from("exam_schedules")
    .select("id, term_id, name, starts_on, ends_on, status")
    .eq("school_id", schoolId)
    .eq("term_id", termId)
    .order("starts_on", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (existingError) {
    return {
      ok: false,
      reason: "other",
      message: failureMessage("other", "Exam schedule"),
    };
  }
  if (existing) {
    const row = existing as ExamScheduleRow;
    if (row.starts_on === examStart && row.ends_on === examEnd) {
      return { ok: true, schedule: toExamSchedule(row) };
    }
    // The term's examination window is authoritative, so follow it if the
    // term was edited after the timetable schedule was first created.
    const { data: synced, error: syncError } = await supabase
      .from("exam_schedules")
      .update({ starts_on: examStart, ends_on: examEnd })
      .eq("id", row.id)
      .eq("school_id", schoolId)
      .select("id, term_id, name, starts_on, ends_on, status")
      .maybeSingle();
    if (syncError || !synced) {
      const reason = classify(syncError);
      return {
        ok: false,
        reason,
        message: failureMessage(reason, "Exam schedule"),
      };
    }
    return { ok: true, schedule: toExamSchedule(synced as ExamScheduleRow) };
  }

  const name = `${term.name as string} examinations`.slice(0, 120);
  const { data, error } = await supabase
    .from("exam_schedules")
    .insert({
      school_id: schoolId,
      term_id: termId,
      name,
      starts_on: examStart,
      ends_on: examEnd,
    })
    .select("id, term_id, name, starts_on, ends_on, status")
    .maybeSingle();

  if (error || !data) {
    if ((error as { code?: string } | null)?.code === "23505") {
      // Another request created the term's schedule first. Return that row.
      const { data: raced } = await supabase
        .from("exam_schedules")
        .select("id, term_id, name, starts_on, ends_on, status")
        .eq("school_id", schoolId)
        .eq("term_id", termId)
        .maybeSingle();
      if (raced) {
        return { ok: true, schedule: toExamSchedule(raced as ExamScheduleRow) };
      }
    }
    const reason = classify(error);
    return {
      ok: false,
      reason,
      message: failureMessage(reason, "Exam schedule"),
    };
  }
  return { ok: true, schedule: toExamSchedule(data as ExamScheduleRow) };
}

/**
 * Updates only the timetable's publication status. Dates and names are derived
 * from the term, so they cannot be changed here (D-042, D-044).
 */
export async function setExamScheduleStatus(input: {
  readonly supabase: ServerClient;
  readonly schoolId: string;
  readonly scheduleId: string;
  readonly status: string;
}): Promise<
  | { readonly ok: true; readonly schedule: ExamScheduleSummary }
  | {
      readonly ok: false;
      readonly reason: FailureReason;
      readonly message: string;
    }
> {
  const { supabase, schoolId, scheduleId, status } = input;

  const { data, error } = await supabase
    .from("exam_schedules")
    .update({ status })
    .eq("id", scheduleId)
    .eq("school_id", schoolId)
    .select("id, term_id, name, starts_on, ends_on, status")
    .maybeSingle();

  if (error) {
    const reason = classify(error);
    return {
      ok: false,
      reason,
      message: failureMessage(reason, "Exam schedule"),
    };
  }
  if (!data) {
    return {
      ok: false,
      reason: "not_found",
      message: failureMessage("not_found", "Exam schedule"),
    };
  }
  return { ok: true, schedule: toExamSchedule(data as ExamScheduleRow) };
}

// ---------------------------------------------------------------------------
// Exam timetable slots
// ---------------------------------------------------------------------------

interface ExamTimetableSlotRow {
  readonly id: string;
  readonly exam_schedule_id: string;
  readonly subject_id: string | null;
  readonly subject_name: string | null;
  readonly subjects: unknown;
  readonly class_id: string;
  readonly classes: unknown;
  readonly exam_date: string;
  readonly start_time: string;
  readonly end_time: string;
  readonly room_name: string | null;
  readonly supervisor_id: string | null;
}

function embeddedName(value: unknown): string | null {
  if (Array.isArray(value)) {
    const first = value[0] as { name?: string } | undefined;
    return first?.name ?? null;
  }
  if (value && typeof value === "object" && "name" in value) {
    return (value as { name?: string }).name ?? null;
  }
  return null;
}

function toExamTimetableSlot(
  row: ExamTimetableSlotRow,
): ExamTimetableSlotSummary {
  return {
    id: row.id,
    examScheduleId: row.exam_schedule_id,
    subjectId: row.subject_id,
    subjectName: embeddedName(row.subjects) ?? row.subject_name ?? null,
    classId: row.class_id,
    className: embeddedName(row.classes),
    examDate: row.exam_date,
    startTime: row.start_time,
    endTime: row.end_time,
    roomName: row.room_name,
    supervisorId: row.supervisor_id,
  };
}

export async function listExamTimetableSlots(
  supabase: ServerClient,
  schoolId: string,
  examScheduleId: string,
): Promise<ExamTimetableSlotSummary[] | null> {
  const { data, error } = await supabase
    .from("exam_timetable_slots")
    .select(SLOT_SELECT_COLUMNS)
    .eq("school_id", schoolId)
    .eq("exam_schedule_id", examScheduleId)
    .order("exam_date", { ascending: true })
    .order("start_time", { ascending: true });

  if (error || !data) {
    return null;
  }
  return (data as unknown as ExamTimetableSlotRow[]).map(toExamTimetableSlot);
}

export interface ExamSlotSelectionInput {
  readonly classId: string;
  readonly subjectId: string | null;
  readonly subjectName: string | null;
}

const SLOT_SELECT_COLUMNS =
  "id, exam_schedule_id, subject_id, subject_name, subjects ( name ), class_id, classes ( name ), exam_date, start_time, end_time, room_name, supervisor_id";

/**
 * Creates one slot per selected class in a single insert, so several classes
 * sitting the same exam in the same period are saved together while remaining
 * separate class-scoped rows for the student timetable.
 *
 * Each subject is validated against the specific class's eligible options on
 * the server: a Basic 1 class cannot be given Career Technology, and a Creche
 * class cannot be given Mathematics.
 */
export async function createExamTimetableSlots(input: {
  readonly supabase: ServerClient;
  readonly schoolId: string;
  readonly examScheduleId: string;
  readonly selections: readonly ExamSlotSelectionInput[];
  readonly examDate: string;
  readonly startTime: string;
  readonly endTime: string;
  readonly roomName: string | null;
  readonly supervisorId: string | null;
}): Promise<
  | { readonly ok: true; readonly slots: ExamTimetableSlotSummary[] }
  | Failure
> {
  const classCheck = await examSubjectOptionsForClasses(
    input.supabase,
    input.schoolId,
    input.selections.map((selection) => selection.classId),
  );
  if (!classCheck.ok) {
    return classCheck;
  }

  const optionsByClass = new Map(
    classCheck.classes.map((klass) => [klass.id, klass.subjects]),
  );
  const rows: Record<string, unknown>[] = [];
  for (const selection of input.selections) {
    const options = optionsByClass.get(selection.classId) ?? [];
    const match = options.find((option) =>
      selection.subjectId !== null
        ? option.id === selection.subjectId
        : examSubjectKey(option.name) ===
          examSubjectKey(selection.subjectName ?? ""),
    );
    if (!match) {
      return {
        ok: false,
        reason: "invalid",
        message:
          "A chosen subject is not offered for one of the selected classes. Pick a subject from each class's own list.",
      };
    }
    rows.push({
      school_id: input.schoolId,
      exam_schedule_id: input.examScheduleId,
      subject_id: match.id,
      subject_name: match.id ? null : match.name,
      class_id: selection.classId,
      exam_date: input.examDate,
      start_time: input.startTime,
      end_time: input.endTime,
      room_name: input.roomName,
      supervisor_id: input.supervisorId,
    });
  }

  // Rooms and supervisors cannot be double-booked against existing sittings.
  // Classes created together in one combined sitting may share a room/supervisor.
  if (input.roomName !== null) {
    const { data: roomConflict } = await input.supabase
      .from("exam_timetable_slots")
      .select("id")
      .eq("school_id", input.schoolId)
      .eq("exam_date", input.examDate)
      .eq("room_name", input.roomName)
      .lt("start_time", input.endTime)
      .gt("end_time", input.startTime)
      .limit(1);

    if (roomConflict && roomConflict.length > 0) {
      return {
        ok: false,
        reason: "duplicate",
        message: "This room is already booked for that time slot.",
      };
    }
  }

  if (input.supervisorId !== null) {
    const { data: supervisorConflict } = await input.supabase
      .from("exam_timetable_slots")
      .select("id")
      .eq("school_id", input.schoolId)
      .eq("exam_date", input.examDate)
      .eq("supervisor_id", input.supervisorId)
      .lt("start_time", input.endTime)
      .gt("end_time", input.startTime)
      .limit(1);

    if (supervisorConflict && supervisorConflict.length > 0) {
      return {
        ok: false,
        reason: "duplicate",
        message: "This supervisor is already assigned for that time slot.",
      };
    }
  }

  const { data, error } = await input.supabase
    .from("exam_timetable_slots")
    .insert(rows)
    .select(SLOT_SELECT_COLUMNS);

  if (error || !data) {
    const reason = classify(error);
    return {
      ok: false,
      reason,
      message: failureMessage(reason, "Exam timetable slot"),
    };
  }
  return {
    ok: true,
    slots: (data as unknown as ExamTimetableSlotRow[]).map(toExamTimetableSlot),
  };
}

/** Single-class convenience wrapper around {@link createExamTimetableSlots}. */
export async function createExamTimetableSlot(input: {
  readonly supabase: ServerClient;
  readonly schoolId: string;
  readonly examScheduleId: string;
  readonly subjectId: string | null;
  readonly subjectName: string | null;
  readonly classId: string;
  readonly examDate: string;
  readonly startTime: string;
  readonly endTime: string;
  readonly roomName: string | null;
  readonly supervisorId: string | null;
}): Promise<
  | { readonly ok: true; readonly slot: ExamTimetableSlotSummary }
  | Failure
> {
  const { classId, subjectId, subjectName, ...rest } = input;
  const result = await createExamTimetableSlots({
    ...rest,
    selections: [{ classId, subjectId, subjectName }],
  });
  if (!result.ok) return result;
  return { ok: true, slot: result.slots[0] as ExamTimetableSlotSummary };
}

export async function updateExamTimetableSlot(input: {
  readonly supabase: ServerClient;
  readonly schoolId: string;
  readonly slotId: string;
  readonly supervisorId?: string | null;
  readonly roomName?: string | null;
}): Promise<
  | { readonly ok: true; readonly slot: ExamTimetableSlotSummary }
  | {
      readonly ok: false;
      readonly reason: FailureReason;
      readonly message: string;
    }
> {
  const { supabase, schoolId, slotId } = input;

  const { data: currentData, error: currentError } = await supabase
    .from("exam_timetable_slots")
    .select("exam_date, start_time, end_time, room_name, supervisor_id")
    .eq("id", slotId)
    .eq("school_id", schoolId)
    .maybeSingle();

  if (currentError) {
    return {
      ok: false,
      reason: "other",
      message: failureMessage("other", "Exam timetable slot"),
    };
  }
  if (!currentData) {
    return {
      ok: false,
      reason: "not_found",
      message: failureMessage("not_found", "Exam timetable slot"),
    };
  }

  const current = currentData as {
    exam_date: string;
    start_time: string;
    end_time: string;
    room_name: string | null;
    supervisor_id: string | null;
  };
  const nextRoom =
    input.roomName === undefined ? current.room_name : input.roomName;
  const nextSupervisor =
    input.supervisorId === undefined
      ? current.supervisor_id
      : input.supervisorId;

  if (nextRoom !== null) {
    const { data: roomConflict } = await supabase
      .from("exam_timetable_slots")
      .select("id")
      .eq("school_id", schoolId)
      .eq("exam_date", current.exam_date)
      .eq("room_name", nextRoom)
      .lt("start_time", current.end_time)
      .gt("end_time", current.start_time)
      .neq("id", slotId)
      .limit(1);
    if (roomConflict && roomConflict.length > 0) {
      return {
        ok: false,
        reason: "duplicate",
        message: "This room is already booked for that time slot.",
      };
    }
  }

  if (nextSupervisor !== null) {
    const { data: supervisorConflict } = await supabase
      .from("exam_timetable_slots")
      .select("id")
      .eq("school_id", schoolId)
      .eq("exam_date", current.exam_date)
      .eq("supervisor_id", nextSupervisor)
      .lt("start_time", current.end_time)
      .gt("end_time", current.start_time)
      .neq("id", slotId)
      .limit(1);
    if (supervisorConflict && supervisorConflict.length > 0) {
      return {
        ok: false,
        reason: "duplicate",
        message: "This supervisor is already assigned for that time slot.",
      };
    }
  }

  const { data, error } = await supabase
    .from("exam_timetable_slots")
    .update({ room_name: nextRoom, supervisor_id: nextSupervisor })
    .eq("id", slotId)
    .eq("school_id", schoolId)
    .select(
      "id, exam_schedule_id, subject_id, subject_name, subjects ( name ), class_id, classes ( name ), exam_date, start_time, end_time, room_name, supervisor_id",
    )
    .maybeSingle();

  if (error) {
    const reason = classify(error);
    return {
      ok: false,
      reason,
      message: failureMessage(reason, "Exam timetable slot"),
    };
  }
  if (!data) {
    return {
      ok: false,
      reason: "not_found",
      message: failureMessage("not_found", "Exam timetable slot"),
    };
  }
  return {
    ok: true,
    slot: toExamTimetableSlot(data as unknown as ExamTimetableSlotRow),
  };
}

export async function deleteExamTimetableSlot(input: {
  readonly supabase: ServerClient;
  readonly schoolId: string;
  readonly slotId: string;
}): Promise<
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly reason: FailureReason;
      readonly message: string;
    }
> {
  const { error } = await input.supabase
    .from("exam_timetable_slots")
    .delete()
    .eq("id", input.slotId)
    .eq("school_id", input.schoolId);

  if (error) {
    const reason = classify(error);
    return {
      ok: false,
      reason,
      message: failureMessage(reason, "Exam timetable slot"),
    };
  }
  return { ok: true };
}
