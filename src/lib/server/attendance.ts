import "server-only";

import type {
  AttendanceClassOption,
  AttendanceClassReport,
  AttendanceMatrix,
  AttendanceMatrixDay,
  AttendanceMatrixLearner,
  AttendanceRosterEntry,
  AttendanceSessionDetail,
  AttendanceSessionSummary,
  AttendanceStatus,
  AttendanceSubjectOption,
  AttendanceTermOption,
  AttendanceWeek,
  AttendanceWeekDay,
  LearnerGender,
  NonSchoolKind,
} from "@/lib/attendance/types";
import { ATTENDANCE_STATUSES } from "@/lib/attendance/requests";
import type { createSupabaseServerClient } from "@/lib/supabase/server";

type ServerClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;

export type FailureReason = "not_found" | "duplicate" | "invalid" | "other";
export type CorrectionRefusal = "closed_for_teacher";
export type CalendarRefusal = "non_school_day";
export type WriteReason = FailureReason | CorrectionRefusal | CalendarRefusal;

export interface WriteFailure {
  readonly ok: false;
  readonly reason: WriteReason;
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
      return `That ${subject.toLowerCase()} already exists.`;
    case "invalid":
      return `That ${subject.toLowerCase()} is not valid.`;
    case "not_found":
      return `The ${subject.toLowerCase()} could not be found.`;
    default:
      return `The ${subject.toLowerCase()} could not be saved.`;
  }
}

export async function listAttendanceClasses(
  supabase: ServerClient,
  schoolId: string,
): Promise<AttendanceClassOption[] | null> {
  const { data, error } = await supabase.rpc("accessible_classes", {
    target_school_id: schoolId,
  });

  if (error || !data) {
    return null;
  }
  return (
    data as {
      class_id: string;
      class_name: string;
      is_active: boolean;
      ges_level?: string | null;
    }[]
  )
    .map((row) => ({
      id: row.class_id,
      name: row.class_name,
      isActive: row.is_active,
      gesLevel: row.ges_level ?? null,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function listClassSubjects(
  supabase: ServerClient,
  schoolId: string,
  classId: string,
): Promise<AttendanceSubjectOption[] | null> {
  const { data, error } = await supabase.rpc("class_subjects", {
    target_school_id: schoolId,
    target_class_id: classId,
  });

  if (error || !data) {
    return null;
  }
  return (
    data as {
      subject_id: string;
      subject_name: string;
      subject_code: string | null;
    }[]
  ).map((row) => ({
    id: row.subject_id,
    name: row.subject_name,
    code: row.subject_code,
  }));
}

interface TermCalendarRow {
  readonly term_id: string;
  readonly term_name: string;
  readonly academic_year_name: string;
  readonly starts_on: string;
  readonly ends_on: string;
  readonly is_current: boolean;
  readonly status: string;
}

/**
 * The school's term calendar for an attendance reader. A teacher holds
 * `attendance.read` but no `academic.read`, so this reads the gated
 * `attendance_terms` function instead of the terms table.
 */
export async function listAttendanceTerms(
  supabase: ServerClient,
  schoolId: string,
): Promise<AttendanceTermOption[] | null> {
  const { data, error } = await supabase.rpc("attendance_terms", {
    target_school_id: schoolId,
  });

  if (error || !data) {
    return null;
  }
  return (data as TermCalendarRow[]).map((row) => ({
    id: row.term_id,
    name: row.term_name,
    academicYearName: row.academic_year_name,
    startsOn: row.starts_on,
    endsOn: row.ends_on,
    status: row.status,
    isCurrent: row.is_current,
  }));
}

interface SessionRow {
  readonly id: string;
  readonly class_id: string;
  readonly subject_id: string | null;
  readonly term_id: string | null;
  readonly session_date: string;
  readonly notes: string | null;
  readonly classes: { readonly name: string }[] | null;
  readonly subjects: { readonly name: string }[] | null;
  readonly terms: { readonly name: string }[] | null;
}

const SESSION_SELECT =
  "id, class_id, subject_id, term_id, session_date, notes, classes ( name ), subjects ( name ), terms ( name )";

function toSessionSummary(
  row: SessionRow,
  isCorrectable: boolean,
  recordedCount: number,
): AttendanceSessionSummary {
  return {
    id: row.id,
    classId: row.class_id,
    className: row.classes?.[0]?.name ?? "",
    subjectId: row.subject_id,
    subjectName: row.subjects?.[0]?.name ?? null,
    termId: row.term_id,
    termName: row.terms?.[0]?.name ?? null,
    sessionDate: row.session_date,
    notes: row.notes,
    recordedCount,
    isCorrectable,
  };
}

export async function listSessions(input: {
  readonly supabase: ServerClient;
  readonly schoolId: string;
  readonly sessionDate: string;
  readonly classId: string | null;
  readonly termId?: string | null;
  readonly canCorrectAnyDate: boolean;
  readonly today: string;
}): Promise<AttendanceSessionSummary[] | null> {
  const { supabase, schoolId, sessionDate, classId, termId } = input;

  let query = supabase
    .from("attendance_sessions")
    .select(SESSION_SELECT)
    .eq("school_id", schoolId)
    .eq("session_date", sessionDate);

  if (classId !== null) {
    query = query.eq("class_id", classId);
  }
  if (termId) {
    query = query.eq("term_id", termId);
  }

  const { data, error } = await query.order("id");

  if (error || !data) {
    return null;
  }

  const rows = data as SessionRow[];
  const counts = await countRecordsPerSession(supabase, schoolId, rows);
  const isCorrectable = input.canCorrectAnyDate || sessionDate === input.today;

  return rows.map((row) =>
    toSessionSummary(row, isCorrectable, counts.get(row.id) ?? 0),
  );
}

async function countRecordsPerSession(
  supabase: ServerClient,
  schoolId: string,
  rows: readonly SessionRow[],
): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  if (rows.length === 0) {
    return counts;
  }

  const sessionIds = rows.map((row) => row.id);
  const { data } = await supabase
    .from("attendance_records")
    .select("session_id")
    .eq("school_id", schoolId)
    .in("session_id", sessionIds);

  for (const row of (data ?? []) as { session_id: string }[]) {
    counts.set(row.session_id, (counts.get(row.session_id) ?? 0) + 1);
  }
  return counts;
}

export type SessionResult =
  | { readonly ok: true; readonly session: AttendanceSessionSummary }
  | WriteFailure;

export async function createSession(input: {
  readonly supabase: ServerClient;
  readonly schoolId: string;
  readonly classId: string;
  readonly subjectId: string | null;
  readonly termId?: string | null;
  readonly sessionDate: string;
  readonly notes: string | null;
  readonly canCorrectAnyDate: boolean;
  readonly today: string;
}): Promise<SessionResult> {
  const nonSchool = await isNonSchoolDay(
    input.supabase,
    input.schoolId,
    input.sessionDate,
  );
  if (nonSchool) {
    return {
      ok: false,
      reason: "non_school_day",
      message:
        "That date is a school holiday or midterm, so a register cannot be opened.",
    };
  }

  const { data, error } = await input.supabase
    .from("attendance_sessions")
    .insert({
      school_id: input.schoolId,
      class_id: input.classId,
      subject_id: input.subjectId,
      term_id: input.termId ?? null,
      session_date: input.sessionDate,
      notes: input.notes,
    })
    .select(SESSION_SELECT)
    .maybeSingle();

  if (error || !data) {
    const reason = classify(error);
    if (reason === "other" && isPolicyRefusal(error)) {
      return {
        ok: false,
        reason: "not_found",
        message: failureMessage("not_found", "Class"),
      };
    }
    if (reason === "duplicate") {
      return {
        ok: false,
        reason: "duplicate",
        message:
          "Attendance for that class and subject has already been recorded on this date.",
      };
    }
    return { ok: false, reason, message: failureMessage(reason, "Session") };
  }

  const row = data as SessionRow;
  return {
    ok: true,
    session: toSessionSummary(
      row,
      input.canCorrectAnyDate || input.sessionDate === input.today,
      0,
    ),
  };
}

function isPolicyRefusal(error: unknown): boolean {
  const code = (error as { code?: string } | null)?.code;
  return code === "42501" || code === "PGRST301";
}

export type RegisterResult =
  | { readonly ok: true; readonly detail: AttendanceSessionDetail }
  | WriteFailure;

function normalizeGender(raw: unknown): LearnerGender {
  if (typeof raw !== "string") return null;
  const v = raw.trim().toLowerCase();
  if (v === "male" || v === "m" || v === "boy") return "male";
  if (v === "female" || v === "f" || v === "girl") return "female";
  if (v === "other") return "other";
  return null;
}

export async function getRegister(input: {
  readonly supabase: ServerClient;
  readonly schoolId: string;
  readonly sessionId: string;
  readonly canCorrectAnyDate: boolean;
  readonly today: string;
}): Promise<RegisterResult> {
  const { supabase, schoolId, sessionId } = input;

  const { data: sessionData, error: sessionError } = await supabase
    .from("attendance_sessions")
    .select(SESSION_SELECT)
    .eq("id", sessionId)
    .eq("school_id", schoolId)
    .maybeSingle();

  if (sessionError) {
    return {
      ok: false,
      reason: "other",
      message: "The register could not be loaded.",
    };
  }
  if (!sessionData) {
    return {
      ok: false,
      reason: "not_found",
      message: failureMessage("not_found", "Session"),
    };
  }

  const session = sessionData as SessionRow;

  const [{ data: rosterData, error: rosterError }, { data: recordData }] =
    await Promise.all([
      supabase.rpc("class_roster", {
        target_school_id: schoolId,
        target_class_id: session.class_id,
      }),
      supabase
        .from("attendance_records")
        .select("learner_id, status, note")
        .eq("school_id", schoolId)
        .eq("session_id", sessionId),
    ]);

  if (rosterError || !rosterData) {
    return {
      ok: false,
      reason: "other",
      message: "The register could not be loaded.",
    };
  }

  const rosterRows = rosterData as {
    learner_id: string;
    registration_number: string;
    full_name: string;
    gender?: string | null;
  }[];

  const genderByLearner = new Map<string, LearnerGender>();
  for (const r of rosterRows) {
    genderByLearner.set(r.learner_id, normalizeGender(r.gender));
  }

  const recorded = new Map<
    string,
    { status: AttendanceStatus; note: string | null }
  >();
  for (const row of (recordData ?? []) as {
    learner_id: string;
    status: AttendanceStatus;
    note: string | null;
  }[]) {
    recorded.set(row.learner_id, { status: row.status, note: row.note });
  }

  const roster: AttendanceRosterEntry[] = rosterRows.map((row) => {
    const existing = recorded.get(row.learner_id);
    return {
      learnerId: row.learner_id,
      registrationNumber: row.registration_number,
      fullName: row.full_name,
      gender: genderByLearner.get(row.learner_id) ?? null,
      status: existing?.status ?? null,
      note: existing?.note ?? null,
    };
  });

  const isCorrectable =
    input.canCorrectAnyDate || session.session_date === input.today;

  return {
    ok: true,
    detail: {
      session: toSessionSummary(session, isCorrectable, recorded.size),
      roster,
    },
  };
}

export interface RegisterEntry {
  readonly learnerId: string;
  readonly status: AttendanceStatus;
  readonly note: string | null;
}

export type SubmitRegisterResult =
  | {
      readonly ok: true;
      readonly recorded: number;
      readonly detail: AttendanceSessionDetail;
    }
  | WriteFailure;

export async function submitRegister(input: {
  readonly supabase: ServerClient;
  readonly schoolId: string;
  readonly sessionId: string;
  readonly entries: readonly RegisterEntry[];
  readonly canCorrectAnyDate: boolean;
  readonly today: string;
}): Promise<SubmitRegisterResult> {
  const { supabase, schoolId, sessionId, entries } = input;

  const { data: sessionData, error: sessionError } = await supabase
    .from("attendance_sessions")
    .select("id, class_id, session_date")
    .eq("id", sessionId)
    .eq("school_id", schoolId)
    .maybeSingle();

  if (sessionError) {
    return {
      ok: false,
      reason: "other",
      message: "The register could not be saved.",
    };
  }
  if (!sessionData) {
    return {
      ok: false,
      reason: "not_found",
      message: failureMessage("not_found", "Session"),
    };
  }

  const session = sessionData as {
    id: string;
    class_id: string;
    session_date: string;
  };

  const nonSchool = await isNonSchoolDay(
    supabase,
    schoolId,
    session.session_date,
  );
  if (nonSchool) {
    return {
      ok: false,
      reason: "non_school_day",
      message:
        "That date is a school holiday or midterm, so the register cannot be changed.",
    };
  }

  if (!input.canCorrectAnyDate && session.session_date !== input.today) {
    return {
      ok: false,
      reason: "closed_for_teacher",
      message:
        "This register can no longer be changed by a teacher. Ask an administrator to correct it.",
    };
  }

  const { data: rosterData, error: rosterError } = await supabase.rpc(
    "class_roster",
    { target_school_id: schoolId, target_class_id: session.class_id },
  );

  if (rosterError || !rosterData) {
    return {
      ok: false,
      reason: "other",
      message: "The register could not be saved.",
    };
  }

  const rosterIds = new Set(
    (rosterData as { learner_id: string }[]).map((row) => row.learner_id),
  );

  const missing = entries.filter((entry) => !rosterIds.has(entry.learnerId));
  if (missing.length > 0) {
    return {
      ok: false,
      reason: "invalid",
      message:
        "The register must mark every learner currently in the class. Reload and try again.",
    };
  }

  const { data: existingData } = await supabase
    .from("attendance_records")
    .select("learner_id")
    .eq("school_id", schoolId)
    .eq("session_id", sessionId);

  const existingIds = new Set(
    (existingData ?? []).map(
      (row) => (row as { learner_id: string }).learner_id,
    ),
  );

  for (const entry of entries) {
    const row = {
      school_id: schoolId,
      session_id: sessionId,
      learner_id: entry.learnerId,
      status: entry.status,
      note: entry.note,
    };

    const result = existingIds.has(entry.learnerId)
      ? await supabase
          .from("attendance_records")
          .update({ status: entry.status, note: entry.note })
          .eq("school_id", schoolId)
          .eq("session_id", sessionId)
          .eq("learner_id", entry.learnerId)
      : await supabase.from("attendance_records").insert(row);

    if (result.error) {
      if (isPolicyRefusal(result.error)) {
        return {
          ok: false,
          reason: "not_found",
          message: failureMessage("not_found", "Session"),
        };
      }
      const reason = classify(result.error);
      return { ok: false, reason, message: failureMessage(reason, "Register") };
    }
  }

  const register = await getRegister({
    supabase,
    schoolId,
    sessionId,
    canCorrectAnyDate: input.canCorrectAnyDate,
    today: input.today,
  });

  if (!register.ok) {
    return register;
  }

  return {
    ok: true,
    recorded: entries.length,
    detail: register.detail,
  };
}

export async function buildClassReport(input: {
  readonly supabase: ServerClient;
  readonly schoolId: string;
  readonly classId: string;
  readonly from: string;
  readonly to: string;
}): Promise<AttendanceClassReport | null> {
  const { supabase, schoolId, classId, from, to } = input;

  const { data: classData, error: classError } = await supabase
    .from("classes")
    .select("id, name")
    .eq("id", classId)
    .eq("school_id", schoolId)
    .maybeSingle();

  if (classError || !classData) {
    return null;
  }

  const { data: sessionData, error: sessionError } = await supabase
    .from("attendance_sessions")
    .select("id")
    .eq("school_id", schoolId)
    .eq("class_id", classId)
    .gte("session_date", from)
    .lte("session_date", to);

  if (sessionError) {
    return null;
  }

  const sessionIds = ((sessionData ?? []) as { id: string }[]).map(
    (row) => row.id,
  );
  const sessionCount = sessionIds.length;

  const { data: rosterData } = await supabase.rpc("class_roster", {
    target_school_id: schoolId,
    target_class_id: classId,
  });

  const roster = (rosterData ?? []) as {
    learner_id: string;
    registration_number: string;
    full_name: string;
  }[];

  const totals: Record<AttendanceStatus, number> = {
    present: 0,
    absent: 0,
    late: 0,
    excused: 0,
  };

  const perLearner = new Map<
    string,
    { present: number; absent: number; late: number; excused: number }
  >();

  if (sessionIds.length > 0) {
    const { data: recordData, error: recordError } = await supabase
      .from("attendance_records")
      .select("learner_id, status")
      .eq("school_id", schoolId)
      .in("session_id", sessionIds);

    if (recordError) {
      return null;
    }

    for (const row of (recordData ?? []) as {
      learner_id: string;
      status: AttendanceStatus;
    }[]) {
      if (!(ATTENDANCE_STATUSES as readonly string[]).includes(row.status)) {
        continue;
      }
      const status = row.status as AttendanceStatus;
      totals[status] += 1;

      const counts = perLearner.get(row.learner_id) ?? {
        present: 0,
        absent: 0,
        late: 0,
        excused: 0,
      };
      counts[status] += 1;
      perLearner.set(row.learner_id, counts);
    }
  }

  return {
    classId,
    className: (classData as { name: string }).name,
    from,
    to,
    sessionCount,
    totals: ATTENDANCE_STATUSES.map((status) => ({
      status,
      count: totals[status],
    })),
    learners: roster.map((row) => {
      const counts = perLearner.get(row.learner_id) ?? {
        present: 0,
        absent: 0,
        late: 0,
        excused: 0,
      };
      return {
        learnerId: row.learner_id,
        registrationNumber: row.registration_number,
        fullName: row.full_name,
        present: counts.present,
        absent: counts.absent,
        late: counts.late,
        excused: counts.excused,
        sessionsRecorded:
          counts.present + counts.absent + counts.late + counts.excused,
      };
    }),
  };
}

// ---------------------------------------------------------------------------
// Week view (the class attendance book)
// ---------------------------------------------------------------------------

const WEEKDAY_DAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri"] as const;

/** Advances an ISO `YYYY-MM-DD` date by whole days, in UTC. */
function shiftIsoDate(value: string, days: number): string {
  const parsed = Date.parse(`${value}T00:00:00Z`);
  return new Date(parsed + days * 86_400_000).toISOString().slice(0, 10);
}

/** The Monday of the week containing `value` (ISO `YYYY-MM-DD`). */
function startOfIsoWeek(value: string): string {
  const parsed = Date.parse(`${value}T00:00:00Z`);
  const day = new Date(parsed).getUTCDay();
  const daysSinceMonday = day === 0 ? 6 : day - 1;
  return shiftIsoDate(value, -daysSinceMonday);
}

/** 0 = Sunday … 6 = Saturday. */
function weekdayIndex(value: string): number {
  return new Date(Date.parse(`${value}T00:00:00Z`)).getUTCDay();
}

interface NonSchoolRow {
  readonly day: string;
  readonly kind: string;
  readonly title: string;
}

/**
 * True when the date falls inside a HOLIDAY or MIDTERM calendar event.
 * Returns false when the lookup errors; the database policy is the enforcement
 * point that still blocks the write.
 */
async function isNonSchoolDay(
  supabase: ServerClient,
  schoolId: string,
  date: string,
): Promise<boolean> {
  const { data, error } = await supabase.rpc("is_non_school_day", {
    target_school_id: schoolId,
    target_date: date,
  });
  return !error && data === true;
}

/**
 * HOLIDAY and MIDTERM dates in a range, for a caller with `attendance.read`.
 * A missing function (migration not yet applied) yields no closed days.
 */
async function listNonSchoolDays(
  supabase: ServerClient,
  schoolId: string,
  from: string,
  to: string,
): Promise<NonSchoolRow[]> {
  if (to < from) {
    return [];
  }
  const { data, error } = await supabase.rpc("attendance_non_school_days", {
    target_school_id: schoolId,
    range_start: from,
    range_end: to,
  });
  if (error || !data) {
    return [];
  }
  return (data as NonSchoolRow[]).map((row) => ({
    day: row.day,
    kind: row.kind,
    title: row.title,
  }));
}

/** Counts Mon–Fri dates in [from, to] that are not in `closedDates`. */
function countSchoolDays(
  from: string,
  to: string,
  closedDates: ReadonlySet<string>,
): number {
  let count = 0;
  let cursor = from;
  while (cursor <= to) {
    const dow = weekdayIndex(cursor);
    if (dow >= 1 && dow <= 5 && !closedDates.has(cursor)) {
      count += 1;
    }
    cursor = shiftIsoDate(cursor, 1);
  }
  return count;
}

interface WeekSessionRow {
  readonly id: string;
  readonly session_date: string;
  readonly subject_id: string | null;
}

interface PresentCounts {
  boys: number;
  girls: number;
  other: number;
  total: number;
}

/**
 * One class's attendance book for a Monday–Friday week.
 *
 * `timesOpen` is school-wide and cumulative: every Mon–Fri from the term's
 * start through the end of this week (capped at today), minus HOLIDAY and
 * MIDTERM dates. It never depends on the class or assessment framework.
 */
export async function getClassWeek(input: {
  readonly supabase: ServerClient;
  readonly schoolId: string;
  readonly classId: string;
  readonly termId: string | null;
  readonly weekStart: string;
  readonly today: string;
}): Promise<AttendanceWeek | null> {
  const { supabase, schoolId, classId, today } = input;
  const weekStart = startOfIsoWeek(input.weekStart);
  const weekEnd = shiftIsoDate(weekStart, 4);

  const [classResult, termResult] = await Promise.all([
    supabase.rpc("accessible_classes", { target_school_id: schoolId }),
    supabase.rpc("attendance_terms", { target_school_id: schoolId }),
  ]);

  const classRow = ((classResult.data ?? []) as {
    class_id: string;
    class_name: string;
  }[]).find((row) => row.class_id === classId);
  if (classResult.error || !classRow) {
    return null;
  }

  const terms = (termResult.data ?? []) as TermCalendarRow[];
  const term = input.termId
    ? (terms.find((row) => row.term_id === input.termId) ?? null)
    : (terms.find((row) => row.is_current) ?? null);

  const [weekClosed, sessionResult] = await Promise.all([
    listNonSchoolDays(supabase, schoolId, weekStart, weekEnd),
    supabase
      .from("attendance_sessions")
      .select("id, session_date, subject_id")
      .eq("school_id", schoolId)
      .eq("class_id", classId)
      .gte("session_date", weekStart)
      .lte("session_date", weekEnd),
  ]);

  if (sessionResult.error) {
    return null;
  }

  const closedByDate = new Map<string, NonSchoolRow>();
  for (const row of weekClosed) {
    if (!closedByDate.has(row.day)) {
      closedByDate.set(row.day, row);
    }
  }

  const sessionsByDate = new Map<string, WeekSessionRow[]>();
  for (const row of (sessionResult.data ?? []) as WeekSessionRow[]) {
    const list = sessionsByDate.get(row.session_date) ?? [];
    list.push(row);
    sessionsByDate.set(row.session_date, list);
  }

  // The session a register is read from: the whole-class one when present,
  // otherwise the only subject session that day.
  const displaySessionByDate = new Map<string, string>();
  for (const [date, list] of sessionsByDate) {
    const wholeClass = list.find((session) => session.subject_id === null);
    if (wholeClass) {
      displaySessionByDate.set(date, wholeClass.id);
    } else if (list.length === 1 && list[0]) {
      displaySessionByDate.set(date, list[0].id);
    }
  }

  const rosterResult = await supabase.rpc("class_roster", {
    target_school_id: schoolId,
    target_class_id: classId,
  });
  const genderByLearner = new Map<string, LearnerGender>();
  for (const row of (rosterResult.data ?? []) as {
    learner_id: string;
    gender?: string | null;
  }[]) {
    genderByLearner.set(row.learner_id, normalizeGender(row.gender));
  }

  const presentBySession = new Map<string, PresentCounts>();
  const recordedBySession = new Map<string, number>();
  const displaySessionIds = [...displaySessionByDate.values()];
  if (displaySessionIds.length > 0) {
    const { data: recordData } = await supabase
      .from("attendance_records")
      .select("session_id, learner_id, status")
      .eq("school_id", schoolId)
      .in("session_id", displaySessionIds);

    for (const row of (recordData ?? []) as {
      session_id: string;
      learner_id: string;
      status: string;
    }[]) {
      recordedBySession.set(
        row.session_id,
        (recordedBySession.get(row.session_id) ?? 0) + 1,
      );
      if (row.status !== "present") {
        continue;
      }
      if (!genderByLearner.has(row.learner_id)) {
        // A learner who has since left the class does not count in its book.
        continue;
      }
      const counts = presentBySession.get(row.session_id) ?? {
        boys: 0,
        girls: 0,
        other: 0,
        total: 0,
      };
      const gender = genderByLearner.get(row.learner_id) ?? null;
      if (gender === "male") {
        counts.boys += 1;
      } else if (gender === "female") {
        counts.girls += 1;
      } else {
        counts.other += 1;
      }
      counts.total += 1;
      presentBySession.set(row.session_id, counts);
    }
  }

  const days: AttendanceWeekDay[] = WEEKDAY_DAY_LABELS.map((label, index) => {
    const date = shiftIsoDate(weekStart, index);
    const closed = closedByDate.get(date);
    const kind: NonSchoolKind | null =
      closed?.kind === "midterm"
        ? "midterm"
        : closed?.kind === "holiday"
          ? "holiday"
          : null;
    const sessionId = displaySessionByDate.get(date) ?? null;
    const counts = sessionId
      ? presentBySession.get(sessionId)
      : undefined;
    return {
      date,
      weekdayLabel: label,
      isNonSchool: closed !== undefined,
      nonSchoolKind: kind,
      nonSchoolLabel: kind === "midterm" ? "Midterm" : kind === "holiday" ? "Holiday" : null,
      nonSchoolTitle: closed?.title ?? null,
      isFuture: date > today,
      sessionId,
      recordedCount: sessionId ? (recordedBySession.get(sessionId) ?? 0) : 0,
      presentBoys: counts?.boys ?? 0,
      presentGirls: counts?.girls ?? 0,
      presentOther: counts?.other ?? 0,
      presentTotal: counts?.total ?? 0,
    };
  });

  let timesOpen = 0;
  if (term) {
    const through = [weekEnd, today, term.ends_on].sort()[0] ?? term.ends_on;
    if (through >= term.starts_on) {
      const termClosed = await listNonSchoolDays(
        supabase,
        schoolId,
        term.starts_on,
        through,
      );
      timesOpen = countSchoolDays(
        term.starts_on,
        through,
        new Set(termClosed.map((row) => row.day)),
      );
    }
  }

  return {
    classId,
    className: classRow.class_name,
    termId: term?.term_id ?? null,
    termName: term?.term_name ?? null,
    termStartsOn: term?.starts_on ?? null,
    termEndsOn: term?.ends_on ?? null,
    weekStart,
    weekEnd,
    today,
    days,
    timesOpen,
  };
}

/**
 * Read-only weekly attendance matrix for school owners and administrators
 * (learners as rows, Monday–Friday as columns).
 *
 * Reuses the same scope helpers as the teacher's week book: `accessible_classes`
 * decides which class the caller may see, `class_roster` returns only id,
 * registration number and name, and `attendance_non_school_days` supplies the
 * calendar. Nothing here writes attendance.
 */
export async function getClassAttendanceMatrix(input: {
  readonly supabase: ServerClient;
  readonly schoolId: string;
  readonly classId: string;
  readonly weekStart: string;
}): Promise<AttendanceMatrix | null> {
  const { supabase, schoolId, classId } = input;
  const weekStart = startOfIsoWeek(input.weekStart);
  const weekEnd = shiftIsoDate(weekStart, 4);

  const [classResult, closedDays, sessionResult, rosterResult] =
    await Promise.all([
      supabase.rpc("accessible_classes", { target_school_id: schoolId }),
      listNonSchoolDays(supabase, schoolId, weekStart, weekEnd),
      supabase
        .from("attendance_sessions")
        .select("id, session_date, subject_id")
        .eq("school_id", schoolId)
        .eq("class_id", classId)
        .gte("session_date", weekStart)
        .lte("session_date", weekEnd),
      supabase.rpc("class_roster", {
        target_school_id: schoolId,
        target_class_id: classId,
      }),
    ]);

  const classRow = ((classResult.data ?? []) as {
    class_id: string;
    class_name: string;
  }[]).find((row) => row.class_id === classId);
  if (classResult.error || !classRow || sessionResult.error) {
    return null;
  }

  const closedByDate = new Map<string, NonSchoolRow>();
  for (const row of closedDays) {
    if (!closedByDate.has(row.day)) closedByDate.set(row.day, row);
  }

  const sessionsByDate = new Map<string, WeekSessionRow[]>();
  for (const row of (sessionResult.data ?? []) as WeekSessionRow[]) {
    const list = sessionsByDate.get(row.session_date) ?? [];
    list.push(row);
    sessionsByDate.set(row.session_date, list);
  }

  // Same rule as the week book: the whole-class register wins; otherwise a
  // single subject session for that day.
  const displaySessionByDate = new Map<string, string>();
  for (const [date, list] of sessionsByDate) {
    const wholeClass = list.find((session) => session.subject_id === null);
    if (wholeClass) {
      displaySessionByDate.set(date, wholeClass.id);
    } else if (list.length === 1 && list[0]) {
      displaySessionByDate.set(date, list[0].id);
    }
  }

  const dateBySession = new Map<string, string>();
  for (const [date, sessionId] of displaySessionByDate) {
    dateBySession.set(sessionId, date);
  }

  const statusByLearner = new Map<string, Record<string, AttendanceStatus>>();
  const sessionIds = [...displaySessionByDate.values()];
  if (sessionIds.length > 0) {
    const { data: recordData } = await supabase
      .from("attendance_records")
      .select("session_id, learner_id, status")
      .eq("school_id", schoolId)
      .in("session_id", sessionIds);

    for (const row of (recordData ?? []) as {
      session_id: string;
      learner_id: string;
      status: string;
    }[]) {
      const date = dateBySession.get(row.session_id);
      if (!date) continue;
      if (!(ATTENDANCE_STATUSES as readonly string[]).includes(row.status)) {
        continue;
      }
      const byDate = statusByLearner.get(row.learner_id) ?? {};
      byDate[date] = row.status as AttendanceStatus;
      statusByLearner.set(row.learner_id, byDate);
    }
  }

  const days: AttendanceMatrixDay[] = WEEKDAY_DAY_LABELS.map((label, index) => {
    const date = shiftIsoDate(weekStart, index);
    const closed = closedByDate.get(date);
    return {
      date,
      weekdayLabel: label,
      isNonSchool: closed !== undefined,
      nonSchoolLabel: closed
        ? closed.kind === "midterm"
          ? "Midterm"
          : closed.kind === "holiday"
            ? "Holiday"
            : closed.title
        : null,
    };
  });

  const learners: AttendanceMatrixLearner[] = (
    (rosterResult.data ?? []) as {
      learner_id: string;
      registration_number: string;
      full_name: string;
    }[]
  ).map((row) => {
    const recorded = statusByLearner.get(row.learner_id) ?? {};
    const statusByDate: Record<string, AttendanceStatus | null> = {};
    for (const day of days) {
      statusByDate[day.date] = recorded[day.date] ?? null;
    }
    return {
      learnerId: row.learner_id,
      registrationNumber: row.registration_number,
      fullName: row.full_name,
      statusByDate,
    };
  });

  return {
    classId,
    className: classRow.class_name,
    weekStart,
    weekEnd,
    days,
    learners,
  };
}
