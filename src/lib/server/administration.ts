import "server-only";

import type {
  AcademicYearSummary,
  SchoolProfile,
  SignOffMode,
  StaffAssignmentSummary,
  SubjectSummary,
  TermSummary,
} from "@/lib/administration/types";
import { isEarlyYearsClass, isEarlyYearsLevel } from "@/lib/school/subjects";
import type { createSupabaseServerClient } from "@/lib/supabase/server";

type ServerClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;

export type FailureReason = "not_found" | "duplicate" | "invalid" | "other";

export interface Failure {
  readonly ok: false;
  readonly reason: FailureReason;
  readonly message: string;
}

function classify(error: unknown): "duplicate" | "invalid" | "other" {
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

function readSignOffMode(
  value: unknown,
  signatureUrl: string | null,
): SignOffMode {
  if (value === "stamp" || value === "draw") return value;
  return signatureUrl ? "draw" : "stamp";
}

export async function getSchoolProfile(
  supabase: ServerClient,
  schoolId: string,
): Promise<SchoolProfile | null> {
  const { data, error } = await supabase
    .from("schools")
    .select(
      "id, name, code, status, physical_address, primary_phone, secondary_phone, official_email, website, logo_url, headmaster_signature_url, sign_off_mode, headmaster_name, headmaster_title",
    )
    .eq("id", schoolId)
    .maybeSingle();

  if (error || !data) {
    return null;
  }
  return {
    id: data.id as string,
    name: data.name as string,
    code: data.code as string,
    status: data.status as string,
    physicalAddress: (data.physical_address as string | null) ?? null,
    primaryPhone: (data.primary_phone as string | null) ?? null,
    secondaryPhone: (data.secondary_phone as string | null) ?? null,
    officialEmail: (data.official_email as string | null) ?? null,
    website: (data.website as string | null) ?? null,
    logoUrl: (data.logo_url as string | null) ?? null,
    headmasterSignatureUrl:
      (data.headmaster_signature_url as string | null) ?? null,
    signOffMode: readSignOffMode(
      data.sign_off_mode,
      (data.headmaster_signature_url as string | null) ?? null,
    ),
    headmasterName: (data.headmaster_name as string | null) ?? null,
    headmasterTitle: (data.headmaster_title as string | null) ?? null,
  };
}

export type UpdateSchoolProfileResult =
  | { readonly ok: true; readonly school: SchoolProfile }
  | {
      readonly ok: false;
      readonly reason: "not_found" | "invalid" | "other";
      readonly message: string;
    };

export async function updateSchoolProfile(options: {
  readonly supabase: ServerClient;
  readonly schoolId: string;
  readonly name: string;
  readonly physicalAddress?: string | null;
  readonly primaryPhone?: string | null;
  readonly secondaryPhone?: string | null;
  readonly officialEmail?: string | null;
  readonly website?: string | null;
  readonly logoUrl?: string | null;
  readonly headmasterSignatureUrl?: string | null;
  readonly signOffMode?: SignOffMode;
  readonly headmasterName?: string | null;
  readonly headmasterTitle?: string | null;
}): Promise<UpdateSchoolProfileResult> {
  const {
    supabase,
    schoolId,
    name,
    physicalAddress,
    primaryPhone,
    secondaryPhone,
    officialEmail,
    website,
    logoUrl,
    headmasterSignatureUrl,
    signOffMode,
    headmasterName,
    headmasterTitle,
  } = options;

  const patch: Record<string, unknown> = {
    name,
    physical_address: physicalAddress,
    primary_phone: primaryPhone,
    secondary_phone: secondaryPhone,
    official_email: officialEmail,
    website,
    logo_url: logoUrl,
  };
  if (headmasterSignatureUrl !== undefined) {
    patch.headmaster_signature_url = headmasterSignatureUrl;
  }
  if (signOffMode !== undefined) {
    patch.sign_off_mode = signOffMode;
  }
  if (headmasterName !== undefined) {
    patch.headmaster_name = headmasterName;
  }
  if (headmasterTitle !== undefined) {
    patch.headmaster_title = headmasterTitle;
  }

  const { data, error } = await supabase
    .from("schools")
    .update(patch)
    .eq("id", schoolId)
    .select(
      "id, name, code, status, physical_address, primary_phone, secondary_phone, official_email, website, logo_url, headmaster_signature_url, sign_off_mode, headmaster_name, headmaster_title",
    )
    .maybeSingle();

  if (error) {
    return {
      ok: false,
      reason: error.code === "23514" ? "invalid" : "other",
      message: "The school could not be updated.",
    };
  }
  if (!data) {
    return {
      ok: false,
      reason: "not_found",
      message: "The school could not be updated.",
    };
  }

  return {
    ok: true,
    school: {
      id: data.id as string,
      name: data.name as string,
      code: data.code as string,
      status: data.status as string,
      physicalAddress: (data.physical_address as string | null) ?? null,
      primaryPhone: (data.primary_phone as string | null) ?? null,
      secondaryPhone: (data.secondary_phone as string | null) ?? null,
      officialEmail: (data.official_email as string | null) ?? null,
      website: (data.website as string | null) ?? null,
      logoUrl: (data.logo_url as string | null) ?? null,
      headmasterSignatureUrl:
        (data.headmaster_signature_url as string | null) ?? null,
      signOffMode: readSignOffMode(
        data.sign_off_mode,
        (data.headmaster_signature_url as string | null) ?? null,
      ),
      headmasterName: (data.headmaster_name as string | null) ?? null,
      headmasterTitle: (data.headmaster_title as string | null) ?? null,
    },
  };
}

interface TermRow {
  readonly id: string;
  readonly name: string;
  readonly starts_on: string;
  readonly ends_on: string;
  readonly is_current: boolean;
  readonly status: string;
  readonly vacation_start: string | null;
  readonly vacation_end: string | null;
  readonly exam_start: string | null;
  readonly exam_end: string | null;
}

interface AcademicYearRow {
  readonly id: string;
  readonly name: string;
  readonly starts_on: string;
  readonly ends_on: string;
  readonly is_current: boolean;
  readonly status: string;
  readonly is_active: boolean;
  readonly terms: TermRow[] | null;
}

function toTerm(row: TermRow): TermSummary {
  return {
    id: row.id,
    name: row.name,
    startsOn: row.starts_on,
    endsOn: row.ends_on,
    isCurrent: row.is_current,
    status: row.status,
    vacationStart: row.vacation_start,
    vacationEnd: row.vacation_end,
    examStart: row.exam_start,
    examEnd: row.exam_end,
  };
}

function toAcademicYear(row: AcademicYearRow): AcademicYearSummary {
  const terms = (row.terms ?? []).map(toTerm);
  terms.sort((a, b) =>
    a.startsOn < b.startsOn ? -1 : a.startsOn > b.startsOn ? 1 : 0,
  );
  return {
    id: row.id,
    name: row.name,
    startsOn: row.starts_on,
    endsOn: row.ends_on,
    isCurrent: row.is_current,
    status: row.status,
    isActive: row.is_active,
    terms,
  };
}

export async function listAcademicYears(
  supabase: ServerClient,
  schoolId: string,
): Promise<AcademicYearSummary[] | null> {
  const { data, error } = await supabase
    .from("academic_years")
    .select(
      "id, name, starts_on, ends_on, is_current, status, is_active, terms ( id, name, starts_on, ends_on, is_current, status, vacation_start, vacation_end, exam_start, exam_end )",
    )
    .eq("school_id", schoolId)
    .order("starts_on", { ascending: false });

  if (error || !data) {
    return null;
  }
  return (data as AcademicYearRow[]).map(toAcademicYear);
}

export type AcademicYearResult =
  | { readonly ok: true; readonly academicYear: AcademicYearSummary }
  | {
      readonly ok: false;
      readonly reason: "not_found" | "duplicate" | "invalid" | "other";
      readonly message: string;
    };

function failureMessage(
  reason: "not_found" | "duplicate" | "invalid" | "other",
  subject: string,
): string {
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

/** Adds whole days to an ISO `YYYY-MM-DD` date without local-time drift. */
function addIsoDays(value: string, days: number): string {
  const date = new Date(`${value}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** A compact label used when the school leaves the academic-year name blank. */
function defaultAcademicYearName(startsOn: string, endsOn: string): string {
  const startYear = startsOn.slice(0, 4);
  const endYear = endsOn.slice(0, 4);
  return startYear === endYear ? startYear : `${startYear}/${endYear}`;
}

interface TermCalendarValues {
  readonly startsOn: string;
  readonly endsOn: string;
  readonly vacationStart: string | null;
  readonly vacationEnd: string | null;
  readonly examStart: string | null;
  readonly examEnd: string | null;
}

/**
 * Enforces the calendar shape (D-040): exams stay inside the term, while
 * vacation begins on the closing day or the day after.
 */
function termCalendarIssue(values: TermCalendarValues): string | null {
  const { startsOn, endsOn, vacationStart, vacationEnd, examStart, examEnd } =
    values;
  if (endsOn < startsOn) {
    return "The end date must be on or after the start date.";
  }
  if (examStart !== null && examStart < startsOn) {
    return "The exam period cannot start before the term.";
  }
  if (examEnd !== null && examEnd > endsOn) {
    return "The exam period cannot end after the term.";
  }
  if (examStart !== null && examEnd !== null && examEnd < examStart) {
    return "The exam period end date must be on or after its start date.";
  }
  if (vacationStart !== null && vacationStart < endsOn) {
    return "Vacation cannot start before the term ends. It begins on the term's closing day or the day after.";
  }
  if (vacationStart !== null && vacationStart > addIsoDays(endsOn, 1)) {
    return "Vacation must begin on the term's closing day or the day after it ends.";
  }
  if (vacationEnd !== null && vacationEnd < (vacationStart ?? endsOn)) {
    return "The vacation end date must be on or after its start date.";
  }
  return null;
}

interface SiblingTermRow {
  readonly id: string;
  readonly name: string;
  readonly starts_on: string;
  readonly ends_on: string;
  readonly vacation_start: string | null;
  readonly vacation_end: string | null;
}

function rangesOverlap(
  aStart: string,
  aEnd: string,
  bStart: string,
  bEnd: string,
): boolean {
  return aStart <= bEnd && bStart <= aEnd;
}

/**
 * Rejects a term that runs into another term's vacation in the same year, and
 * a vacation that runs into another term.
 */
async function termCalendarConflict(
  supabase: ServerClient,
  schoolId: string,
  academicYearId: string,
  values: TermCalendarValues,
  excludeTermId?: string,
): Promise<string | null> {
  const { data, error } = await supabase
    .from("terms")
    .select("id, name, starts_on, ends_on, vacation_start, vacation_end")
    .eq("school_id", schoolId)
    .eq("academic_year_id", academicYearId);

  if (error || !data) {
    return "The term calendar could not be checked. Please try again.";
  }

  for (const sibling of data as SiblingTermRow[]) {
    if (excludeTermId !== undefined && sibling.id === excludeTermId) {
      continue;
    }
    if (
      sibling.vacation_start !== null &&
      sibling.vacation_end !== null &&
      rangesOverlap(
        values.startsOn,
        values.endsOn,
        sibling.vacation_start,
        sibling.vacation_end,
      )
    ) {
      return `This term overlaps ${sibling.name}'s vacation (${sibling.vacation_start} to ${sibling.vacation_end}). Adjust the term dates or that vacation period.`;
    }
    if (
      values.vacationStart !== null &&
      values.vacationEnd !== null &&
      rangesOverlap(
        values.vacationStart,
        values.vacationEnd,
        sibling.starts_on,
        sibling.ends_on,
      )
    ) {
      return `This vacation overlaps ${sibling.name} (${sibling.starts_on} to ${sibling.ends_on}). Adjust the vacation or term dates.`;
    }
  }
  return null;
}

export async function createAcademicYear(input: {
  readonly supabase: ServerClient;
  readonly schoolId: string;
  readonly name?: string;
  readonly startsOn: string;
  readonly endsOn: string;
}): Promise<AcademicYearResult> {
  const name =
    input.name ?? defaultAcademicYearName(input.startsOn, input.endsOn);
  const { data, error } = await input.supabase
    .from("academic_years")
    .insert({
      school_id: input.schoolId,
      name,
      starts_on: input.startsOn,
      ends_on: input.endsOn,
    })
    .select("id, name, starts_on, ends_on, is_current, status, is_active")
    .maybeSingle();

  if (error || !data) {
    const reason = classify(error);
    return {
      ok: false,
      reason,
      message: failureMessage(reason, "Academic year"),
    };
  }

  return {
    ok: true,
    academicYear: toAcademicYear({ ...(data as AcademicYearRow), terms: [] }),
  };
}

export async function updateAcademicYear(input: {
  readonly supabase: ServerClient;
  readonly schoolId: string;
  readonly academicYearId: string;
  readonly name?: string;
  readonly startsOn?: string;
  readonly endsOn?: string;
  readonly isCurrent?: boolean;
  readonly status?: string;
}): Promise<AcademicYearResult> {
  const { supabase, schoolId, academicYearId } = input;

  if (input.isCurrent === true || input.status === "ACTIVE") {
    const { error: clearCurrentError } = await supabase
      .from("academic_years")
      .update({ is_current: false })
      .eq("school_id", schoolId)
      .eq("is_current", true)
      .neq("id", academicYearId);
    if (clearCurrentError) {
      return {
        ok: false,
        reason: "other",
        message: "The academic year could not be updated.",
      };
    }
  }

  if (input.status === "ACTIVE") {
    const { error: clearActiveError } = await supabase
      .from("academic_years")
      .update({ status: "UPCOMING", is_active: false })
      .eq("school_id", schoolId)
      .eq("status", "ACTIVE")
      .neq("id", academicYearId);
    if (clearActiveError) {
      return {
        ok: false,
        reason: "other",
        message: "The academic year could not be updated.",
      };
    }
  }

  const patch: Record<string, unknown> = {};
  if (input.name !== undefined) patch.name = input.name;
  if (input.startsOn !== undefined) patch.starts_on = input.startsOn;
  if (input.endsOn !== undefined) patch.ends_on = input.endsOn;
  if (input.isCurrent !== undefined) patch.is_current = input.isCurrent;
  if (input.status !== undefined) {
    patch.status = input.status;
    patch.is_active = input.status === "ACTIVE";
    if (input.status === "ACTIVE") patch.is_current = true;
    if (input.status === "CLOSED" || input.status === "UPCOMING") {
      patch.is_current = false;
    }
  }

  const { data, error } = await supabase
    .from("academic_years")
    .update(patch)
    .eq("id", academicYearId)
    .eq("school_id", schoolId)
    .select(
      "id, name, starts_on, ends_on, is_current, status, is_active, terms ( id, name, starts_on, ends_on, is_current, status, vacation_start, vacation_end, exam_start, exam_end )",
    )
    .maybeSingle();

  if (error) {
    const reason = classify(error);
    return {
      ok: false,
      reason,
      message: failureMessage(reason, "Academic year"),
    };
  }
  if (!data) {
    return {
      ok: false,
      reason: "not_found",
      message: failureMessage("not_found", "Academic year"),
    };
  }
  return { ok: true, academicYear: toAcademicYear(data as AcademicYearRow) };
}

export type TermResult =
  | { readonly ok: true; readonly term: TermSummary }
  | {
      readonly ok: false;
      readonly reason: "not_found" | "duplicate" | "invalid" | "other";
      readonly message: string;
    };

export async function createTerm(input: {
  readonly supabase: ServerClient;
  readonly schoolId: string;
  readonly academicYearId: string;
  readonly name: string;
  readonly startsOn: string;
  readonly endsOn: string;
  readonly vacationStart?: string | null;
  readonly vacationEnd?: string | null;
  readonly examStart?: string | null;
  readonly examEnd?: string | null;
}): Promise<TermResult> {
  const calendar: TermCalendarValues = {
    startsOn: input.startsOn,
    endsOn: input.endsOn,
    vacationStart: input.vacationStart ?? null,
    vacationEnd: input.vacationEnd ?? null,
    examStart: input.examStart ?? null,
    examEnd: input.examEnd ?? null,
  };
  const calendarIssue = termCalendarIssue(calendar);
  if (calendarIssue !== null) {
    return { ok: false, reason: "invalid", message: calendarIssue };
  }
  const conflict = await termCalendarConflict(
    input.supabase,
    input.schoolId,
    input.academicYearId,
    calendar,
  );
  if (conflict !== null) {
    return { ok: false, reason: "invalid", message: conflict };
  }

  const { data, error } = await input.supabase
    .from("terms")
    .insert({
      school_id: input.schoolId,
      academic_year_id: input.academicYearId,
      name: input.name,
      starts_on: input.startsOn,
      ends_on: input.endsOn,
      vacation_start: calendar.vacationStart,
      vacation_end: calendar.vacationEnd,
      exam_start: calendar.examStart,
      exam_end: calendar.examEnd,
    })
    .select(
      "id, name, starts_on, ends_on, is_current, status, vacation_start, vacation_end, exam_start, exam_end",
    )
    .maybeSingle();

  if (error || !data) {
    const reason = classify(error);
    return { ok: false, reason, message: failureMessage(reason, "Term") };
  }
  return { ok: true, term: toTerm(data as TermRow) };
}

export async function updateTerm(input: {
  readonly supabase: ServerClient;
  readonly schoolId: string;
  readonly termId: string;
  readonly name?: string;
  readonly startsOn?: string;
  readonly endsOn?: string;
  readonly isCurrent?: boolean;
  readonly status?: string;
  readonly vacationStart?: string | null;
  readonly vacationEnd?: string | null;
  readonly examStart?: string | null;
  readonly examEnd?: string | null;
}): Promise<TermResult> {
  const { supabase, schoolId, termId } = input;

  const { data: current, error: currentError } = await supabase
    .from("terms")
    .select(
      "academic_year_id, starts_on, ends_on, vacation_start, vacation_end, exam_start, exam_end",
    )
    .eq("id", termId)
    .eq("school_id", schoolId)
    .maybeSingle();

  if (currentError) {
    return {
      ok: false,
      reason: "other",
      message: "The term could not be updated.",
    };
  }
  if (!current) {
    return {
      ok: false,
      reason: "not_found",
      message: failureMessage("not_found", "Term"),
    };
  }

  const calendar: TermCalendarValues = {
    startsOn: input.startsOn ?? (current.starts_on as string),
    endsOn: input.endsOn ?? (current.ends_on as string),
    vacationStart:
      input.vacationStart !== undefined
        ? input.vacationStart
        : (current.vacation_start as string | null),
    vacationEnd:
      input.vacationEnd !== undefined
        ? input.vacationEnd
        : (current.vacation_end as string | null),
    examStart:
      input.examStart !== undefined
        ? input.examStart
        : (current.exam_start as string | null),
    examEnd:
      input.examEnd !== undefined
        ? input.examEnd
        : (current.exam_end as string | null),
  };

  const calendarChanged =
    input.startsOn !== undefined ||
    input.endsOn !== undefined ||
    input.vacationStart !== undefined ||
    input.vacationEnd !== undefined ||
    input.examStart !== undefined ||
    input.examEnd !== undefined;

  if (calendarChanged) {
    const calendarIssue = termCalendarIssue(calendar);
    if (calendarIssue !== null) {
      return { ok: false, reason: "invalid", message: calendarIssue };
    }
    const conflict = await termCalendarConflict(
      supabase,
      schoolId,
      current.academic_year_id as string,
      calendar,
      termId,
    );
    if (conflict !== null) {
      return { ok: false, reason: "invalid", message: conflict };
    }
  }

  if (input.isCurrent === true || input.status === "ACTIVE") {
    const { error: clearCurrentError } = await supabase
      .from("terms")
      .update({ is_current: false })
      .eq("school_id", schoolId)
      .eq("is_current", true)
      .neq("id", termId);
    if (clearCurrentError) {
      return {
        ok: false,
        reason: "other",
        message: "The term could not be updated.",
      };
    }
  }

  if (input.status === "ACTIVE") {
    const { error: clearActiveError } = await supabase
      .from("terms")
      .update({ status: "UPCOMING", is_current: false })
      .eq("school_id", schoolId)
      .eq("status", "ACTIVE")
      .neq("id", termId);
    if (clearActiveError) {
      return {
        ok: false,
        reason: "other",
        message: "The term could not be updated.",
      };
    }

    // Activating a term also orders its siblings: everything earlier is
    // closed, everything later is upcoming. Exactly one term is current.
    const { data: siblings, error: siblingsError } = await supabase
      .from("terms")
      .select("id, starts_on")
      .eq("school_id", schoolId)
      .eq("academic_year_id", current.academic_year_id as string)
      .neq("id", termId);
    if (siblingsError) {
      return {
        ok: false,
        reason: "other",
        message: "The term could not be updated.",
      };
    }

    const currentStart = current.starts_on as string;
    const earlier = (siblings ?? [])
      .filter((row) => (row.starts_on as string) < currentStart)
      .map((row) => row.id as string);
    const later = (siblings ?? [])
      .filter((row) => (row.starts_on as string) > currentStart)
      .map((row) => row.id as string);

    if (earlier.length > 0) {
      const { error } = await supabase
        .from("terms")
        .update({ status: "CLOSED", is_current: false })
        .eq("school_id", schoolId)
        .in("id", earlier);
      if (error) {
        return {
          ok: false,
          reason: "other",
          message: "The term could not be updated.",
        };
      }
    }
    if (later.length > 0) {
      // A deliberately closed term is not silently reopened.
      const { error } = await supabase
        .from("terms")
        .update({ status: "UPCOMING", is_current: false })
        .eq("school_id", schoolId)
        .neq("status", "CLOSED")
        .in("id", later);
      if (error) {
        return {
          ok: false,
          reason: "other",
          message: "The term could not be updated.",
        };
      }
    }
  }

  const patch: Record<string, unknown> = {};
  if (input.name !== undefined) patch.name = input.name;
  if (input.startsOn !== undefined) patch.starts_on = input.startsOn;
  if (input.endsOn !== undefined) patch.ends_on = input.endsOn;
  if (input.isCurrent !== undefined) patch.is_current = input.isCurrent;
  if (input.status !== undefined) {
    patch.status = input.status;
    if (input.status === "ACTIVE") patch.is_current = true;
    if (input.status === "CLOSED" || input.status === "UPCOMING") {
      patch.is_current = false;
    }
  }
  if (input.vacationStart !== undefined)
    patch.vacation_start = input.vacationStart;
  if (input.vacationEnd !== undefined) patch.vacation_end = input.vacationEnd;
  if (input.examStart !== undefined) patch.exam_start = input.examStart;
  if (input.examEnd !== undefined) patch.exam_end = input.examEnd;

  const { data, error } = await supabase
    .from("terms")
    .update(patch)
    .eq("id", termId)
    .eq("school_id", schoolId)
    .select(
      "id, name, starts_on, ends_on, is_current, status, vacation_start, vacation_end, exam_start, exam_end",
    )
    .maybeSingle();

  if (error) {
    if (error.code === "23505" && input.name === undefined) {
      return {
        ok: false,
        reason: "duplicate",
        message:
          "Could not activate this term due to an active-term state conflict. Please try again.",
      };
    }
    const reason = classify(error);
    return { ok: false, reason, message: failureMessage(reason, "Term") };
  }
  if (!data) {
    return {
      ok: false,
      reason: "not_found",
      message: failureMessage("not_found", "Term"),
    };
  }
  return { ok: true, term: toTerm(data as TermRow) };
}

export async function isTermClosed(
  supabase: ServerClient,
  schoolId: string,
  termId: string | null,
): Promise<boolean> {
  if (termId === null) {
    return false;
  }
  const { data } = await supabase
    .from("terms")
    .select("status")
    .eq("id", termId)
    .eq("school_id", schoolId)
    .maybeSingle<{ status: string }>();

  return data?.status === "CLOSED";
}

export async function isAcademicYearClosed(
  supabase: ServerClient,
  schoolId: string,
  academicYearId: string | null,
): Promise<boolean> {
  if (academicYearId === null) {
    return false;
  }
  const { data } = await supabase
    .from("academic_years")
    .select("status")
    .eq("id", academicYearId)
    .eq("school_id", schoolId)
    .maybeSingle<{ status: string }>();

  return data?.status === "CLOSED";
}

interface SubjectRow {
  readonly id: string;
  readonly name: string;
  readonly code: string | null;
  readonly is_active: boolean;
  readonly is_compulsory: boolean;
}

function toSubject(row: SubjectRow): SubjectSummary {
  return {
    id: row.id,
    name: row.name,
    code: row.code,
    isActive: row.is_active,
    is_compulsory: row.is_compulsory,
  };
}

export async function listSubjects(
  supabase: ServerClient,
  schoolId: string,
): Promise<SubjectSummary[] | null> {
  const { data, error } = await supabase
    .from("subjects")
    .select("id, name, code, is_active, is_compulsory")
    .eq("school_id", schoolId)
    .order("name", { ascending: true });

  if (error || !data) {
    return null;
  }
  return (data as SubjectRow[]).map(toSubject);
}

interface AssessmentComponentRow {
  readonly id: string;
  readonly school_id: string;
  readonly name: string;
  readonly default_weight: number;
  readonly description: string | null;
  readonly is_active: boolean;
  readonly created_at: string;
  readonly updated_at: string;
}

function toAssessmentComponent(
  row: AssessmentComponentRow,
): AssessmentComponentSummary {
  return {
    id: row.id,
    schoolId: row.school_id,
    name: row.name,
    defaultWeight: Number(row.default_weight),
    description: row.description ?? null,
    isActive: row.is_active,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const ASSESSMENT_COMPONENT_COLUMNS =
  "id, school_id, name, default_weight, description, is_active, created_at, updated_at";

export async function listAssessmentComponents(
  supabase: ServerClient,
  schoolId: string,
): Promise<AssessmentComponentSummary[] | null> {
  const { data, error } = await supabase
    .from("assessment_components")
    .select(ASSESSMENT_COMPONENT_COLUMNS)
    .eq("school_id", schoolId)
    .eq("is_active", true)
    .order("name", { ascending: true });

  if (error || !data) {
    return null;
  }
  return (data as AssessmentComponentRow[]).map(toAssessmentComponent);
}

export async function createAssessmentComponent(input: {
  readonly supabase: ServerClient;
  readonly schoolId: string;
  readonly name: string;
  readonly defaultWeight: number;
  readonly description?: string;
}): Promise<AssessmentComponentResult> {
  const { data, error } = await input.supabase
    .from("assessment_components")
    .insert({
      school_id: input.schoolId,
      name: input.name,
      default_weight: input.defaultWeight,
      description: input.description,
      is_active: true,
    })
    .select(ASSESSMENT_COMPONENT_COLUMNS)
    .maybeSingle();

  if (error || !data) {
    const reason = classify(error);
    return {
      ok: false,
      reason,
      message: failureMessage(reason, "Assessment Component"),
    };
  }
  return {
    ok: true,
    component: toAssessmentComponent(data as AssessmentComponentRow),
  };
}

export async function updateAssessmentComponent(input: {
  readonly supabase: ServerClient;
  readonly componentId: string;
  readonly schoolId: string;
  readonly name?: string;
  readonly defaultWeight?: number;
  readonly description?: string;
  readonly isActive?: boolean;
}): Promise<AssessmentComponentResult> {
  const patch: Record<string, unknown> = {};
  if (input.name !== undefined) patch.name = input.name;
  if (input.defaultWeight !== undefined)
    patch.default_weight = input.defaultWeight;
  if (input.description !== undefined) patch.description = input.description;
  if (input.isActive !== undefined) patch.is_active = input.isActive;

  const { data, error } = await input.supabase
    .from("assessment_components")
    .update(patch)
    .eq("id", input.componentId)
    .eq("school_id", input.schoolId)
    .select(ASSESSMENT_COMPONENT_COLUMNS)
    .maybeSingle();

  if (error) {
    const reason = classify(error);
    return {
      ok: false,
      reason,
      message: failureMessage(reason, "Assessment Component"),
    };
  }
  if (!data) {
    return {
      ok: false,
      reason: "not_found",
      message: "Assessment component not found.",
    };
  }
  return {
    ok: true,
    component: toAssessmentComponent(data as AssessmentComponentRow),
  };
}

export async function deleteAssessmentComponent(input: {
  readonly supabase: ServerClient;
  readonly componentId: string;
  readonly schoolId: string;
}): Promise<AssessmentComponentResult> {
  const { data, error } = await input.supabase
    .from("assessment_components")
    .delete()
    .eq("id", input.componentId)
    .eq("school_id", input.schoolId)
    .select(ASSESSMENT_COMPONENT_COLUMNS)
    .maybeSingle();

  if (error) {
    const reason = classify(error);
    return {
      ok: false,
      reason,
      message: failureMessage(reason, "Assessment Component"),
    };
  }
  if (!data) {
    return {
      ok: false,
      reason: "not_found",
      message: "Assessment component not found.",
    };
  }
  return {
    ok: true,
    component: toAssessmentComponent(data as AssessmentComponentRow),
  };
}

export interface AssessmentComponentSummary {
  readonly id: string;
  readonly schoolId: string;
  readonly name: string;
  readonly defaultWeight: number;
  readonly description?: string | null;
  readonly isActive: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export type AssessmentComponentResult =
  | { readonly ok: true; readonly component: AssessmentComponentSummary }
  | {
      readonly ok: false;
      readonly reason: "not_found" | "duplicate" | "invalid" | "other";
      readonly message: string;
    };

export type SubjectResult =
  | { readonly ok: true; readonly subject: SubjectSummary }
  | {
      readonly ok: false;
      readonly reason: "not_found" | "duplicate" | "invalid" | "other";
      readonly message: string;
    };

export async function createSubject(input: {
  readonly supabase: ServerClient;
  readonly schoolId: string;
  readonly name: string;
  readonly code: string | null;
  readonly isCompulsory?: boolean;
}): Promise<SubjectResult> {
  const { data, error } = await input.supabase
    .from("subjects")
    .insert({
      school_id: input.schoolId,
      name: input.name,
      code: input.code,
      is_compulsory: input.isCompulsory ?? true,
    })
    .select("id, name, code, is_active, is_compulsory")
    .maybeSingle();

  if (error || !data) {
    const reason = classify(error);
    return { ok: false, reason, message: failureMessage(reason, "Subject") };
  }
  return { ok: true, subject: toSubject(data as SubjectRow) };
}

export async function updateSubject(input: {
  readonly supabase: ServerClient;
  readonly schoolId: string;
  readonly subjectId: string;
  readonly name?: string;
  readonly code?: string | null;
  readonly isActive?: boolean;
  readonly isCompulsory?: boolean;
}): Promise<SubjectResult> {
  const patch: Record<string, unknown> = {};
  if (input.name !== undefined) patch.name = input.name;
  if (input.code !== undefined) patch.code = input.code;
  if (input.isActive !== undefined) patch.is_active = input.isActive;
  if (input.isCompulsory !== undefined)
    patch.is_compulsory = input.isCompulsory;

  const { data, error } = await input.supabase
    .from("subjects")
    .update(patch)
    .eq("id", input.subjectId)
    .eq("school_id", input.schoolId)
    .select("id, name, code, is_active, is_compulsory")
    .maybeSingle();

  if (error) {
    const reason = classify(error);
    return { ok: false, reason, message: failureMessage(reason, "Subject") };
  }
  if (!data) {
    return {
      ok: false,
      reason: "not_found",
      message: failureMessage("not_found", "Subject"),
    };
  }
  return { ok: true, subject: toSubject(data as SubjectRow) };
}

interface AssignmentRow {
  readonly id: string;
  readonly membership_id: string;
  readonly class_id: string | null;
  readonly subject_id: string | null;
}

export async function listAssignmentRows(
  supabase: ServerClient,
  schoolId: string,
): Promise<
  | {
      readonly id: string;
      readonly membershipId: string;
      readonly classId: string | null;
      readonly subjectId: string | null;
    }[]
  | null
> {
  const { data, error } = await supabase
    .from("staff_assignments")
    .select("id, membership_id, class_id, subject_id")
    .eq("school_id", schoolId);

  if (error || !data) {
    return null;
  }
  return (data as AssignmentRow[]).map((row) => ({
    id: row.id,
    membershipId: row.membership_id,
    classId: row.class_id,
    subjectId: row.subject_id,
  }));
}

export type AssignmentResult =
  | { readonly ok: true; readonly assignmentId: string }
  | {
      readonly ok: false;
      readonly reason: "not_found" | "duplicate" | "invalid" | "other";
      readonly message: string;
    };

export async function createAssignment(input: {
  readonly supabase: ServerClient;
  readonly schoolId: string;
  readonly membershipId: string;
  readonly classId: string | null;
  readonly subjectId: string | null;
  readonly subjectName?: string | null;
}): Promise<AssignmentResult> {
  const { data, error } = await input.supabase
    .from("staff_assignments")
    .insert({
      school_id: input.schoolId,
      membership_id: input.membershipId,
      class_id: input.classId,
      subject_id: input.subjectId,
      subject_name: input.subjectName ?? null,
    })
    .select("id")
    .maybeSingle();

  if (error || !data) {
    const reason = classify(error);
    return { ok: false, reason, message: failureMessage(reason, "Assignment") };
  }
  return { ok: true, assignmentId: (data as { id: string }).id };
}

export async function deleteAssignment(input: {
  readonly supabase: ServerClient;
  readonly schoolId: string;
  readonly assignmentId: string;
}): Promise<
  { readonly ok: true } | { readonly ok: false; readonly message: string }
> {
  const { data, error } = await input.supabase
    .from("staff_assignments")
    .delete()
    .eq("id", input.assignmentId)
    .eq("school_id", input.schoolId)
    .select("id")
    .maybeSingle();

  if (error) {
    return { ok: false, message: "The assignment could not be removed." };
  }
  if (!data) {
    return { ok: false, message: "That assignment no longer exists." };
  }
  return { ok: true };
}

export type { StaffAssignmentSummary };

export interface SubjectAssignmentInput {
  readonly subjectId: string | null;
  readonly subjectName: string | null;
}

/** Moves a teacher's subject rows to another class, merging duplicates. */
async function moveSubjectRows(
  supabase: ServerClient,
  schoolId: string,
  membershipId: string,
  fromClassId: string,
  toClassId: string,
): Promise<void> {
  const { data: subjectRows } = await supabase
    .from("staff_assignments")
    .select("id, subject_id, subject_name")
    .eq("school_id", schoolId)
    .eq("membership_id", membershipId)
    .eq("class_id", fromClassId)
    .or("subject_id.not.is.null,subject_name.not.is.null");

  for (const row of (subjectRows ?? []) as {
    id: string;
    subject_id: string | null;
    subject_name: string | null;
  }[]) {
    let existingQuery = supabase
      .from("staff_assignments")
      .select("id")
      .eq("school_id", schoolId)
      .eq("membership_id", membershipId)
      .eq("class_id", toClassId);
    existingQuery = row.subject_id
      ? existingQuery.eq("subject_id", row.subject_id)
      : existingQuery.eq("subject_name", row.subject_name);
    const { data: existing } = await existingQuery.maybeSingle<{ id: string }>();
    if (existing) {
      await supabase.from("staff_assignments").delete().eq("id", row.id).eq("school_id", schoolId);
    } else {
      await supabase
        .from("staff_assignments")
        .update({ class_id: toClassId })
        .eq("id", row.id)
        .eq("school_id", schoolId);
    }
  }
}

/** Replaces a teacher's subject rows in one class with exactly `subjects`. */
async function replaceSubjectRows(
  supabase: ServerClient,
  schoolId: string,
  membershipId: string,
  classId: string,
  subjects: readonly SubjectAssignmentInput[],
): Promise<void> {
  await supabase
    .from("staff_assignments")
    .delete()
    .eq("school_id", schoolId)
    .eq("membership_id", membershipId)
    .eq("class_id", classId)
    .or("subject_id.not.is.null,subject_name.not.is.null");

  const seen = new Set<string>();
  const rows = subjects
    .filter((subject) => subject.subjectId || subject.subjectName)
    .filter((subject) => {
      const key =
        subject.subjectId ??
        `name:${(subject.subjectName ?? "").trim().toLowerCase()}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .map((subject) => ({
      school_id: schoolId,
      membership_id: membershipId,
      class_id: classId,
      subject_id: subject.subjectId,
      subject_name: subject.subjectName,
    }));
  if (rows.length > 0) {
    await supabase.from("staff_assignments").insert(rows);
  }
}

export type ClassSwitchResult =
  | { readonly ok: true; readonly swapped: number }
  | {
      readonly ok: false;
      readonly reason: "not_found" | "invalid" | "other";
      readonly message: string;
    };

/**
 * Moves a teacher's class-teacher assignment (and their subject rows for that
 * class) to another class.
 *
 * If the target class already has a class teacher, the caller must say what to
 * do: `add` keeps both teachers, `swap` moves the other teacher to the source
 * class. Nothing is guessed.
 */
export async function switchTeacherClass(input: {
  readonly supabase: ServerClient;
  readonly schoolId: string;
  readonly membershipId: string;
  readonly fromClassId: string;
  readonly toClassId: string;
  readonly mode: "add" | "swap" | null;
  /** Subjects for the new class. An empty list means "all subjects". */
  readonly subjects?: readonly SubjectAssignmentInput[];
}): Promise<ClassSwitchResult> {
  const { supabase, schoolId, membershipId, fromClassId, toClassId, subjects } = input;

  if (fromClassId === toClassId) {
    return { ok: false, reason: "invalid", message: "Choose a different class." };
  }

  const { data: member } = await supabase
    .from("school_members")
    .select("id")
    .eq("id", membershipId)
    .eq("school_id", schoolId)
    .maybeSingle();
  if (!member) {
    return { ok: false, reason: "not_found", message: "That staff member does not exist in your school." };
  }

  const { data: classRows } = await supabase
    .from("classes")
    .select("id")
    .eq("school_id", schoolId)
    .in("id", [fromClassId, toClassId]);
  if ((classRows ?? []).length !== 2) {
    return { ok: false, reason: "not_found", message: "One of the classes does not exist in your school." };
  }

  const { data: mine } = await supabase
    .from("staff_assignments")
    .select("id")
    .eq("school_id", schoolId)
    .eq("membership_id", membershipId)
    .eq("class_id", fromClassId)
    .is("subject_id", null)
    .is("subject_name", null)
    .maybeSingle<{ id: string }>();
  if (!mine) {
    return {
      ok: false,
      reason: "invalid",
      message: "This teacher is not the class teacher of the source class.",
    };
  }

  const { data: targetTeachers } = await supabase
    .from("staff_assignments")
    .select("id, membership_id")
    .eq("school_id", schoolId)
    .eq("class_id", toClassId)
    .is("subject_id", null)
    .is("subject_name", null)
    .neq("membership_id", membershipId);
  const targets = (targetTeachers ?? []) as { id: string; membership_id: string }[];

  if (targets.length > 0 && input.mode === null) {
    return {
      ok: false,
      reason: "invalid",
      message: "That class already has a class teacher. Choose Add or Swap.",
    };
  }

  if (targets.length > 0 && input.mode === "swap") {
    for (const target of targets) {
      const { data: alreadyThere } = await supabase
        .from("staff_assignments")
        .select("id")
        .eq("school_id", schoolId)
        .eq("membership_id", target.membership_id)
        .eq("class_id", fromClassId)
        .is("subject_id", null)
        .is("subject_name", null)
        .maybeSingle();
      if (alreadyThere) {
        return {
          ok: false,
          reason: "invalid",
          message: "One of the target teachers already teaches the source class. Choose Add instead.",
        };
      }
    }
  }

  // Subjects of the source class: moved when no new selection was sent,
  // otherwise the administrator's selection for the target replaces them.
  if (subjects === undefined) {
    await moveSubjectRows(supabase, schoolId, membershipId, fromClassId, toClassId);
  }

  const { error: moveError } = await supabase
    .from("staff_assignments")
    .update({ class_id: toClassId })
    .eq("id", mine.id)
    .eq("school_id", schoolId);
  if (moveError) {
    return { ok: false, reason: "other", message: "The teacher could not be moved." };
  }

  if (subjects !== undefined) {
    await replaceSubjectRows(supabase, schoolId, membershipId, toClassId, subjects);
  }

  let swapped = 0;
  if (input.mode === "swap") {
    for (const target of targets) {
      const { error } = await supabase
        .from("staff_assignments")
        .update({ class_id: fromClassId })
        .eq("id", target.id)
        .eq("school_id", schoolId);
      if (!error) {
        swapped += 1;
        await moveSubjectRows(
          supabase,
          schoolId,
          target.membership_id,
          toClassId,
          fromClassId,
        );
      }
    }
  }

  return { ok: true, swapped };
}

export type SubjectSetResult =
  | { readonly ok: true; readonly saved: number }
  | { readonly ok: false; readonly reason: "not_found" | "invalid" | "other"; readonly message: string };

/**
 * Replaces the subjects a teacher teaches in one class. Early-years classes
 * are refused: their class teacher covers every learning area.
 */
export async function setTeacherSubjects(input: {
  readonly supabase: ServerClient;
  readonly schoolId: string;
  readonly membershipId: string;
  readonly classId: string;
  readonly subjects: readonly SubjectAssignmentInput[];
}): Promise<SubjectSetResult> {
  const { supabase, schoolId, membershipId, classId, subjects } = input;

  const { data: member } = await supabase
    .from("school_members")
    .select("id")
    .eq("id", membershipId)
    .eq("school_id", schoolId)
    .maybeSingle();
  if (!member) {
    return { ok: false, reason: "not_found", message: "That staff member does not exist in your school." };
  }

  const { data: klass } = await supabase
    .from("classes")
    .select("id, name, ges_level")
    .eq("id", classId)
    .eq("school_id", schoolId)
    .maybeSingle<{ id: string; name: string; ges_level: string | null }>();
  if (!klass) {
    return { ok: false, reason: "not_found", message: "That class does not exist in your school." };
  }

  const early =
    klass.ges_level !== null
      ? isEarlyYearsLevel(klass.ges_level)
      : isEarlyYearsClass(klass.name);
  if (early) {
    return {
      ok: false,
      reason: "invalid",
      message: "Early-years teachers cover all subjects; there is nothing to choose.",
    };
  }

  const { data: hasClassTeacher } = await supabase
    .from("staff_assignments")
    .select("id")
    .eq("school_id", schoolId)
    .eq("membership_id", membershipId)
    .eq("class_id", classId)
    .is("subject_id", null)
    .is("subject_name", null)
    .maybeSingle();
  if (!hasClassTeacher) {
    return {
      ok: false,
      reason: "invalid",
      message: "Assign the teacher to this class first.",
    };
  }

  const { error: deleteError } = await supabase
    .from("staff_assignments")
    .delete()
    .eq("school_id", schoolId)
    .eq("membership_id", membershipId)
    .eq("class_id", classId)
    .or("subject_id.not.is.null,subject_name.not.is.null");
  if (deleteError) {
    return { ok: false, reason: "other", message: "The subjects could not be saved." };
  }

  const seen = new Set<string>();
  const rows = subjects
    .filter((subject) => subject.subjectId || subject.subjectName)
    .filter((subject) => {
      const key = subject.subjectId ?? `name:${(subject.subjectName ?? "").trim().toLowerCase()}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .map((subject) => ({
      school_id: schoolId,
      membership_id: membershipId,
      class_id: classId,
      subject_id: subject.subjectId,
      subject_name: subject.subjectName,
    }));

  if (rows.length > 0) {
    const { error: insertError } = await supabase.from("staff_assignments").insert(rows);
    if (insertError) {
      return { ok: false, reason: "other", message: "The subjects could not be saved." };
    }
  }

  return { ok: true, saved: rows.length };
}
