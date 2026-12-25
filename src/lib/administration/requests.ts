/**
 * Request parsing and validation for the Phase 3 administration endpoints
 * (school profile, academic years and terms, subjects, staff membership status
 * and staff assignments).
 *
 * Pure and isomorphic (no Node-only or database imports) so the rules are
 * unit-tested without a database. These helpers only decide whether a request
 * is well formed; authentication, school membership and the permission check
 * happen in trusted server code, and Row Level Security is the database-level
 * boundary (docs/DECISIONS.md D-029, docs/AGENTS.md 5).
 */

/** Shortest school name accepted (matches `public.schools.name`, migration 0001). */
export const SCHOOL_NAME_MIN_LENGTH = 2;
/** Longest school name accepted (matches `public.schools.name`, migration 0001). */
export const SCHOOL_NAME_MAX_LENGTH = 120;
/** Longest academic-year label accepted (matches migration 0005). */
export const ACADEMIC_YEAR_NAME_MAX_LENGTH = 80;
/** Longest term label accepted (matches migration 0005). */
export const TERM_NAME_MAX_LENGTH = 40;
/** Longest subject name accepted (matches migration 0005). */
export const SUBJECT_NAME_MAX_LENGTH = 80;
/** Longest subject short code accepted (matches migration 0005). */
export const SUBJECT_CODE_MAX_LENGTH = 20;

/** The membership-status actions an administrator may apply (D-023 pattern). */
export const MEMBER_STATUS_ACTIONS = ["suspend", "restore", "revoke"] as const;
export type MemberStatusAction = (typeof MEMBER_STATUS_ACTIONS)[number];

import { isIsoDate } from "@/lib/dates";
import { SIGNOFF_MODES, type SignOffMode } from "@/lib/administration/types";

export type ParseResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly message: string };

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function has(body: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(body, key);
}

function readString(body: Record<string, unknown>, key: string): string | null {
  const value = body[key];
  return typeof value === "string" ? value : null;
}

function isUuid(value: string): boolean {
  return UUID_PATTERN.test(value);
}

/** Trims a label and returns it only when it is non-empty and within `max`. */
function cleanLabel(raw: string, max: number): string | null {
  const trimmed = raw.trim();
  if (trimmed.length === 0 || trimmed.length > max) {
    return null;
  }
  return trimmed;
}

function idField(
  body: Record<string, unknown>,
  key: string,
  message: string,
): ParseResult<string> {
  const raw = readString(body, key);
  if (raw === null || !isUuid(raw.trim())) {
    return { ok: false, message };
  }
  return { ok: true, value: raw.trim() };
}

/**
 * Reads an optional ISO date. `undefined` means the field was not supplied;
 * `null` clears a previously stored window.
 */
function readOptionalIsoDate(
  body: Record<string, unknown>,
  key: string,
  label: string,
): ParseResult<string | null | undefined> {
  if (!has(body, key)) {
    return { ok: true, value: undefined };
  }
  const raw = readString(body, key);
  if (raw === null || raw.trim().length === 0) {
    return { ok: true, value: null };
  }
  if (!isIsoDate(raw)) {
    return { ok: false, message: `Enter a valid ${label} (YYYY-MM-DD).` };
  }
  return { ok: true, value: raw };
}

/** Adds whole days to an ISO `YYYY-MM-DD` date without local-time drift. */
function addIsoDays(value: string, days: number): string {
  const date = new Date(`${value}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/**
 * Vacation sits after teaching ends. It may begin on the term's closing day or
 * the day after, and runs into the break; it must never fall inside the term.
 */
function validateVacationWindow(
  start: string | null | undefined,
  end: string | null | undefined,
  termEnd?: string,
): ParseResult<void> {
  if (
    start !== null &&
    start !== undefined &&
    end !== null &&
    end !== undefined &&
    end < start
  ) {
    return {
      ok: false,
      message: "The vacation end date must be on or after its start date.",
    };
  }
  if (start !== null && start !== undefined && termEnd !== undefined) {
    if (start < termEnd) {
      return {
        ok: false,
        message:
          "Vacation cannot start before the term ends. It begins on the term's closing day or the day after.",
      };
    }
    if (start > addIsoDays(termEnd, 1)) {
      return {
        ok: false,
        message:
          "Vacation must begin on the term's closing day or the day after it ends.",
      };
    }
  }
  if (
    end !== null &&
    end !== undefined &&
    termEnd !== undefined &&
    end < termEnd
  ) {
    return {
      ok: false,
      message:
        "Vacation cannot end before the term ends. It begins on the term's closing day or the day after.",
    };
  }
  return { ok: true, value: undefined };
}

/** Checks that an optional window is ordered and, where known, inside the term. */
function validateTermWindow(
  start: string | null | undefined,
  end: string | null | undefined,
  label: string,
  termStart?: string,
  termEnd?: string,
): ParseResult<void> {
  if (
    start !== null &&
    start !== undefined &&
    end !== null &&
    end !== undefined &&
    end < start
  ) {
    return {
      ok: false,
      message: `The ${label} end date must be on or after its start date.`,
    };
  }
  if (
    start !== null &&
    start !== undefined &&
    termStart !== undefined &&
    start < termStart
  ) {
    return { ok: false, message: `The ${label} cannot start before the term.` };
  }
  if (
    end !== null &&
    end !== undefined &&
    termEnd !== undefined &&
    end > termEnd
  ) {
    return { ok: false, message: `The ${label} cannot end after the term.` };
  }
  return { ok: true, value: undefined };
}

// ---------------------------------------------------------------------------
// School profile (area 1)
// ---------------------------------------------------------------------------

export function parseSchoolProfileUpdateInput(body: unknown): ParseResult<{
  name: string;
  physicalAddress: string | null;
  primaryPhone: string | null;
  secondaryPhone: string | null;
  officialEmail: string | null;
  website: string | null;
  logoUrl: string | null;
  headmasterSignatureUrl?: string | null;
  signOffMode?: SignOffMode;
  headmasterName?: string | null;
  headmasterTitle?: string | null;
  billOptionalItems?: string[];
}> {
  if (!isRecord(body)) {
    return { ok: false, message: "Enter the school name." };
  }

  const raw = readString(body, "name");
  const name = raw === null ? null : cleanLabel(raw, SCHOOL_NAME_MAX_LENGTH);
  if (name === null || name.length < SCHOOL_NAME_MIN_LENGTH) {
    return {
      ok: false,
      message: `Enter a school name of ${SCHOOL_NAME_MIN_LENGTH} to ${SCHOOL_NAME_MAX_LENGTH} characters.`,
    };
  }

  function optionalText(key: string, max: number): string | null {
    const rawValue = readString(body as Record<string, unknown>, key);
    if (rawValue === null) {
      return null;
    }
    const cleaned = cleanLabel(rawValue, max);
    if (cleaned === null) {
      return null;
    }
    return cleaned.length === 0 ? null : cleaned;
  }

  const officialEmail = optionalText("officialEmail", 120);
  if (
    officialEmail !== null &&
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(officialEmail)
  ) {
    return { ok: false, message: "Enter a valid official email address." };
  }

  let headmasterSignatureUrl: string | null | undefined;
  if (has(body as Record<string, unknown>, "headmasterSignatureUrl")) {
    const raw = (body as Record<string, unknown>)["headmasterSignatureUrl"];
    if (raw === null) {
      headmasterSignatureUrl = null;
    } else if (typeof raw === "string") {
      const cleaned = raw.trim();
      if (cleaned.length === 0) {
        headmasterSignatureUrl = null;
      } else if (cleaned.length > 500) {
        return { ok: false, message: "Invalid signature URL." };
      } else {
        headmasterSignatureUrl = cleaned;
      }
    } else {
      return { ok: false, message: "Invalid signature URL." };
    }
  }

  let signOffMode: SignOffMode | undefined;
  if (has(body as Record<string, unknown>, "signOffMode")) {
    const rawMode = (body as Record<string, unknown>)["signOffMode"];
    if (
      typeof rawMode !== "string" ||
      !SIGNOFF_MODES.includes(rawMode as SignOffMode)
    ) {
      return { ok: false, message: "Choose a valid sign-off mode." };
    }
    signOffMode = rawMode as SignOffMode;
  }

  const headmasterName = readOptionalTextField("headmasterName", 120);
  const headmasterTitle = readOptionalTextField("headmasterTitle", 80);

  if (signOffMode === "stamp" && (!headmasterName || !headmasterTitle)) {
    return {
      ok: false,
      message: "Enter the signatory name and title for the stamp mode.",
    };
  }

  let billOptionalItems: string[] | undefined;
  if (has(body as Record<string, unknown>, "billOptionalItems")) {
    const rawItems = (body as Record<string, unknown>)["billOptionalItems"];
    if (!Array.isArray(rawItems) || rawItems.length > 4) {
      return { ok: false, message: "Enter up to 4 bill items." };
    }
    const cleaned: string[] = [];
    for (const item of rawItems) {
      if (typeof item !== "string") {
        return { ok: false, message: "Enter a valid bill item name." };
      }
      const trimmed = item.trim();
      if (trimmed.length < 1 || trimmed.length > 60) {
        return { ok: false, message: "Each bill item name must be 1 to 60 characters." };
      }
      cleaned.push(trimmed);
    }
    billOptionalItems = cleaned;
  }

  return {
    ok: true,
    value: {
      name,
      physicalAddress: optionalText("physicalAddress", 240),
      primaryPhone: optionalText("primaryPhone", 40),
      secondaryPhone: optionalText("secondaryPhone", 40),
      officialEmail,
      website: optionalText("website", 120),
      logoUrl: optionalText("logoUrl", 500),
      ...(headmasterSignatureUrl !== undefined
        ? { headmasterSignatureUrl }
        : {}),
      ...(signOffMode !== undefined ? { signOffMode } : {}),
      ...(headmasterName !== undefined ? { headmasterName } : {}),
      ...(headmasterTitle !== undefined ? { headmasterTitle } : {}),
      ...(billOptionalItems !== undefined ? { billOptionalItems } : {}),
    },
  };

  function readOptionalTextField(
    key: string,
    max: number,
  ): string | null | undefined {
    if (!has(body as Record<string, unknown>, key)) {
      return undefined;
    }
    const rawValue = (body as Record<string, unknown>)[key];
    if (rawValue === null) {
      return null;
    }
    if (typeof rawValue !== "string") {
      return null;
    }
    const trimmed = rawValue.trim();
    if (trimmed.length === 0) {
      return null;
    }
    return trimmed.length <= max ? trimmed : null;
  }
}

// ---------------------------------------------------------------------------
// Academic years
// ---------------------------------------------------------------------------

export interface AcademicYearCreateInput {
  readonly name?: string;
  readonly startsOn: string;
  readonly endsOn: string;
}

export function parseAcademicYearCreateInput(
  body: unknown,
): ParseResult<AcademicYearCreateInput> {
  if (!isRecord(body)) {
    return {
      ok: false,
      message: "Enter the academic year's start and end dates.",
    };
  }

  const rawName = readString(body, "name");
  let name: string | undefined;
  if (rawName !== null) {
    const trimmed = rawName.trim();
    if (trimmed.length > 0) {
      const cleaned = cleanLabel(trimmed, ACADEMIC_YEAR_NAME_MAX_LENGTH);
      if (cleaned === null) {
        return {
          ok: false,
          message: `Enter a year name of 1 to ${ACADEMIC_YEAR_NAME_MAX_LENGTH} characters, or leave it blank.`,
        };
      }
      name = cleaned;
    }
  }

  const startsOn = readString(body, "startsOn");
  const endsOn = readString(body, "endsOn");
  if (startsOn === null || !isIsoDate(startsOn)) {
    return { ok: false, message: "Enter a valid start date (YYYY-MM-DD)." };
  }
  if (endsOn === null || !isIsoDate(endsOn)) {
    return { ok: false, message: "Enter a valid end date (YYYY-MM-DD)." };
  }
  if (endsOn < startsOn) {
    return {
      ok: false,
      message: "The end date must be on or after the start date.",
    };
  }

  return {
    ok: true,
    value: { ...(name !== undefined ? { name } : {}), startsOn, endsOn },
  };
}

export interface AcademicYearUpdateInput {
  readonly academicYearId: string;
  readonly name?: string;
  readonly startsOn?: string;
  readonly endsOn?: string;
  readonly isCurrent?: boolean;
  readonly status?: "UPCOMING" | "ACTIVE" | "CLOSED";
}

export function parseAcademicYearUpdateInput(
  body: unknown,
): ParseResult<AcademicYearUpdateInput> {
  if (!isRecord(body)) {
    return { ok: false, message: "Invalid request body." };
  }

  const id = idField(body, "academicYearId", "Invalid request body.");
  if (!id.ok) {
    return id;
  }

  const value: {
    academicYearId: string;
    name?: string;
    startsOn?: string;
    endsOn?: string;
    isCurrent?: boolean;
    status?: "UPCOMING" | "ACTIVE" | "CLOSED";
  } = { academicYearId: id.value };

  if (has(body, "name")) {
    const raw = readString(body, "name");
    const name =
      raw === null ? null : cleanLabel(raw, ACADEMIC_YEAR_NAME_MAX_LENGTH);
    if (name === null) {
      return {
        ok: false,
        message: `Enter a year name of 1 to ${ACADEMIC_YEAR_NAME_MAX_LENGTH} characters.`,
      };
    }
    value.name = name;
  }

  if (has(body, "startsOn")) {
    const startsOn = readString(body, "startsOn");
    if (startsOn === null || !isIsoDate(startsOn)) {
      return { ok: false, message: "Enter a valid start date (YYYY-MM-DD)." };
    }
    value.startsOn = startsOn;
  }

  if (has(body, "endsOn")) {
    const endsOn = readString(body, "endsOn");
    if (endsOn === null || !isIsoDate(endsOn)) {
      return { ok: false, message: "Enter a valid end date (YYYY-MM-DD)." };
    }
    value.endsOn = endsOn;
  }

  if (has(body, "isCurrent")) {
    const raw = body["isCurrent"];
    if (typeof raw !== "boolean") {
      return { ok: false, message: "Invalid request body." };
    }
    value.isCurrent = raw;
  }

  if (has(body, "status")) {
    const raw = readString(body, "status");
    if (raw !== "UPCOMING" && raw !== "ACTIVE" && raw !== "CLOSED") {
      return { ok: false, message: "Invalid status." };
    }
    value.status = raw;
  }

  if (
    value.name === undefined &&
    value.startsOn === undefined &&
    value.endsOn === undefined &&
    value.isCurrent === undefined &&
    value.status === undefined
  ) {
    return { ok: false, message: "Invalid request body." };
  }

  if (
    value.startsOn !== undefined &&
    value.endsOn !== undefined &&
    value.endsOn < value.startsOn
  ) {
    return {
      ok: false,
      message: "The end date must be on or after the start date.",
    };
  }

  return { ok: true, value };
}

// ---------------------------------------------------------------------------
// Terms
// ---------------------------------------------------------------------------

export interface TermCreateInput {
  readonly academicYearId: string;
  readonly name: string;
  readonly startsOn: string;
  readonly endsOn: string;
  readonly vacationStart?: string | null;
  readonly vacationEnd?: string | null;
  readonly examStart?: string | null;
  readonly examEnd?: string | null;
}

export function parseTermCreateInput(
  body: unknown,
): ParseResult<TermCreateInput> {
  if (!isRecord(body)) {
    return { ok: false, message: "Invalid request body." };
  }

  const year = idField(body, "academicYearId", "Invalid request body.");
  if (!year.ok) {
    return year;
  }

  const rawName = readString(body, "name");
  const name =
    rawName === null ? null : cleanLabel(rawName, TERM_NAME_MAX_LENGTH);
  if (name === null) {
    return {
      ok: false,
      message: `Enter a term name of 1 to ${TERM_NAME_MAX_LENGTH} characters.`,
    };
  }

  const startsOn = readString(body, "startsOn");
  const endsOn = readString(body, "endsOn");
  if (startsOn === null || !isIsoDate(startsOn)) {
    return { ok: false, message: "Enter a valid start date (YYYY-MM-DD)." };
  }
  if (endsOn === null || !isIsoDate(endsOn)) {
    return { ok: false, message: "Enter a valid end date (YYYY-MM-DD)." };
  }
  if (endsOn < startsOn) {
    return {
      ok: false,
      message: "The end date must be on or after the start date.",
    };
  }

  const vacationStart = readOptionalIsoDate(
    body,
    "vacationStart",
    "vacation start date",
  );
  if (!vacationStart.ok) return vacationStart;
  const vacationEnd = readOptionalIsoDate(
    body,
    "vacationEnd",
    "vacation end date",
  );
  if (!vacationEnd.ok) return vacationEnd;
  const examStart = readOptionalIsoDate(body, "examStart", "exam start date");
  if (!examStart.ok) return examStart;
  const examEnd = readOptionalIsoDate(body, "examEnd", "exam end date");
  if (!examEnd.ok) return examEnd;

  const vacationWindow = validateVacationWindow(
    vacationStart.value,
    vacationEnd.value,
    endsOn,
  );
  if (!vacationWindow.ok) return vacationWindow;
  const examWindow = validateTermWindow(
    examStart.value,
    examEnd.value,
    "exam period",
    startsOn,
    endsOn,
  );
  if (!examWindow.ok) return examWindow;

  return {
    ok: true,
    value: {
      academicYearId: year.value,
      name,
      startsOn,
      endsOn,
      ...(vacationStart.value !== undefined
        ? { vacationStart: vacationStart.value }
        : {}),
      ...(vacationEnd.value !== undefined
        ? { vacationEnd: vacationEnd.value }
        : {}),
      ...(examStart.value !== undefined ? { examStart: examStart.value } : {}),
      ...(examEnd.value !== undefined ? { examEnd: examEnd.value } : {}),
    },
  };
}

export interface TermUpdateInput {
  readonly termId: string;
  readonly name?: string;
  readonly startsOn?: string;
  readonly endsOn?: string;
  readonly isCurrent?: boolean;
  readonly vacationStart?: string | null;
  readonly vacationEnd?: string | null;
  readonly examStart?: string | null;
  readonly examEnd?: string | null;
}

export function parseTermUpdateInput(
  body: unknown,
): ParseResult<TermUpdateInput> {
  if (!isRecord(body)) {
    return { ok: false, message: "Invalid request body." };
  }

  const id = idField(body, "termId", "Invalid request body.");
  if (!id.ok) {
    return id;
  }

  const value: {
    termId: string;
    name?: string;
    startsOn?: string;
    endsOn?: string;
    isCurrent?: boolean;
    vacationStart?: string | null;
    vacationEnd?: string | null;
    examStart?: string | null;
    examEnd?: string | null;
  } = { termId: id.value };

  if (has(body, "name")) {
    const raw = readString(body, "name");
    const name = raw === null ? null : cleanLabel(raw, TERM_NAME_MAX_LENGTH);
    if (name === null) {
      return {
        ok: false,
        message: `Enter a term name of 1 to ${TERM_NAME_MAX_LENGTH} characters.`,
      };
    }
    value.name = name;
  }

  if (has(body, "startsOn")) {
    const startsOn = readString(body, "startsOn");
    if (startsOn === null || !isIsoDate(startsOn)) {
      return { ok: false, message: "Enter a valid start date (YYYY-MM-DD)." };
    }
    value.startsOn = startsOn;
  }

  if (has(body, "endsOn")) {
    const endsOn = readString(body, "endsOn");
    if (endsOn === null || !isIsoDate(endsOn)) {
      return { ok: false, message: "Enter a valid end date (YYYY-MM-DD)." };
    }
    value.endsOn = endsOn;
  }

  if (has(body, "isCurrent")) {
    const raw = body["isCurrent"];
    if (typeof raw !== "boolean") {
      return { ok: false, message: "Invalid request body." };
    }
    value.isCurrent = raw;
  }

  const vacationStart = readOptionalIsoDate(
    body,
    "vacationStart",
    "vacation start date",
  );
  if (!vacationStart.ok) return vacationStart;
  const vacationEnd = readOptionalIsoDate(
    body,
    "vacationEnd",
    "vacation end date",
  );
  if (!vacationEnd.ok) return vacationEnd;
  const examStart = readOptionalIsoDate(body, "examStart", "exam start date");
  if (!examStart.ok) return examStart;
  const examEnd = readOptionalIsoDate(body, "examEnd", "exam end date");
  if (!examEnd.ok) return examEnd;

  if (vacationStart.value !== undefined)
    value.vacationStart = vacationStart.value;
  if (vacationEnd.value !== undefined) value.vacationEnd = vacationEnd.value;
  if (examStart.value !== undefined) value.examStart = examStart.value;
  if (examEnd.value !== undefined) value.examEnd = examEnd.value;

  if (
    value.name === undefined &&
    value.startsOn === undefined &&
    value.endsOn === undefined &&
    value.isCurrent === undefined &&
    value.vacationStart === undefined &&
    value.vacationEnd === undefined &&
    value.examStart === undefined &&
    value.examEnd === undefined
  ) {
    return { ok: false, message: "Invalid request body." };
  }

  if (
    value.startsOn !== undefined &&
    value.endsOn !== undefined &&
    value.endsOn < value.startsOn
  ) {
    return {
      ok: false,
      message: "The end date must be on or after the start date.",
    };
  }

  const vacationWindow = validateVacationWindow(
    value.vacationStart,
    value.vacationEnd,
    value.endsOn,
  );
  if (!vacationWindow.ok) return vacationWindow;
  const examWindow = validateTermWindow(
    value.examStart,
    value.examEnd,
    "exam period",
    value.startsOn,
    value.endsOn,
  );
  if (!examWindow.ok) return examWindow;

  return { ok: true, value };
}

// ---------------------------------------------------------------------------
// Subjects
// ---------------------------------------------------------------------------

export interface SubjectCreateInput {
  readonly name: string;
  readonly code: string | null;
  readonly is_compulsory: boolean;
}

export function parseSubjectCreateInput(
  body: unknown,
): ParseResult<SubjectCreateInput> {
  if (!isRecord(body)) {
    return { ok: false, message: "Enter the subject name." };
  }

  const rawName = readString(body, "name");
  const name =
    rawName === null ? null : cleanLabel(rawName, SUBJECT_NAME_MAX_LENGTH);
  if (name === null) {
    return {
      ok: false,
      message: `Enter a subject name of 1 to ${SUBJECT_NAME_MAX_LENGTH} characters.`,
    };
  }

  const codeResult = readOptionalCode(body);
  if (!codeResult.ok) {
    return codeResult;
  }

  const is_compulsory = body["is_compulsory"] === true;
  return { ok: true, value: { name, code: codeResult.value, is_compulsory } };
}

export interface SubjectUpdateInput {
  readonly subjectId: string;
  readonly name?: string;
  readonly code?: string | null;
  readonly is_compulsory?: boolean;
  readonly isActive?: boolean;
}

export function parseSubjectUpdateInput(
  body: unknown,
): ParseResult<SubjectUpdateInput> {
  if (!isRecord(body)) {
    return { ok: false, message: "Invalid request body." };
  }

  const id = idField(body, "subjectId", "Invalid request body.");
  if (!id.ok) {
    return id;
  }

  const value: {
    subjectId: string;
    name?: string;
    code?: string | null;
    is_compulsory?: boolean;
    isActive?: boolean;
  } = { subjectId: id.value };

  if (has(body, "name")) {
    const raw = readString(body, "name");
    const name = raw === null ? null : cleanLabel(raw, SUBJECT_NAME_MAX_LENGTH);
    if (name === null) {
      return {
        ok: false,
        message: `Enter a subject name of 1 to ${SUBJECT_NAME_MAX_LENGTH} characters.`,
      };
    }
    value.name = name;
  }

  if (has(body, "code")) {
    const codeResult = readOptionalCode(body);
    if (!codeResult.ok) {
      return codeResult;
    }
    value.code = codeResult.value;
  }

  if (has(body, "is_compulsory")) {
    const raw = body["is_compulsory"];
    if (typeof raw !== "boolean") {
      return { ok: false, message: "Invalid request body." };
    }
    value.is_compulsory = raw;
  }

  if (has(body, "isActive")) {
    const raw = body["isActive"];
    if (typeof raw !== "boolean") {
      return { ok: false, message: "Invalid request body." };
    }
    value.isActive = raw;
  }

  if (
    value.name === undefined &&
    value.code === undefined &&
    value.isActive === undefined &&
    value.is_compulsory === undefined
  ) {
    return { ok: false, message: "Invalid request body." };
  }

  return { ok: true, value };
}

/** Reads `code` as a trimmed string or `null` (an empty value clears it). */
function readOptionalCode(
  body: Record<string, unknown>,
): ParseResult<string | null> {
  const raw = body["code"];
  if (raw === undefined || raw === null) {
    return { ok: true, value: null };
  }
  if (typeof raw !== "string") {
    return { ok: false, message: "Enter a valid subject code." };
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return { ok: true, value: null };
  }
  if (trimmed.length > SUBJECT_CODE_MAX_LENGTH) {
    return {
      ok: false,
      message: `A subject code can be at most ${SUBJECT_CODE_MAX_LENGTH} characters.`,
    };
  }
  return { ok: true, value: trimmed };
}

// ---------------------------------------------------------------------------
// Staff membership status
// ---------------------------------------------------------------------------

export interface MemberStatusInput {
  readonly membershipId: string;
  readonly action: MemberStatusAction;
}

export function parseMemberStatusInput(
  body: unknown,
): ParseResult<MemberStatusInput> {
  if (!isRecord(body)) {
    return { ok: false, message: "Invalid request body." };
  }

  const id = idField(body, "membershipId", "Invalid request body.");
  if (!id.ok) {
    return id;
  }

  const action = readString(body, "action");
  if (
    action === null ||
    !(MEMBER_STATUS_ACTIONS as readonly string[]).includes(action)
  ) {
    return { ok: false, message: "Choose a valid membership action." };
  }

  return {
    ok: true,
    value: { membershipId: id.value, action: action as MemberStatusAction },
  };
}

export interface MemberDetailInput {
  readonly membershipId: string;
}

/** Reads one staff membership id for the profile page. */
export function parseMemberDetailInput(
  body: unknown,
): ParseResult<MemberDetailInput> {
  if (!isRecord(body)) {
    return { ok: false, message: "Invalid request body." };
  }
  const id = idField(body, "membershipId", "Invalid staff member.");
  if (!id.ok) {
    return id;
  }
  return { ok: true, value: { membershipId: id.value } };
}

// ---------------------------------------------------------------------------
// Staff assignments
// ---------------------------------------------------------------------------

export interface AssignmentCreateInput {
  readonly membershipId: string;
  readonly classId: string | null;
  readonly subjectId: string | null;
  /**
   * A GES subject named directly (GES subjects are not rows in `subjects`).
   * Only valid together with a class and never together with `subjectId`.
   */
  readonly subjectName: string | null;
}

export function parseAssignmentCreateInput(
  body: unknown,
): ParseResult<AssignmentCreateInput> {
  if (!isRecord(body)) {
    return { ok: false, message: "Invalid request body." };
  }

  const member = idField(body, "membershipId", "Invalid request body.");
  if (!member.ok) {
    return member;
  }

  const classId = readNullableId(body, "classId");
  if (classId === undefined) {
    return { ok: false, message: "Invalid request body." };
  }
  const subjectId = readNullableId(body, "subjectId");
  if (subjectId === undefined) {
    return { ok: false, message: "Invalid request body." };
  }

  let subjectName: string | null = null;
  const rawSubjectName = body["subjectName"];
  if (
    rawSubjectName !== undefined &&
    rawSubjectName !== null &&
    rawSubjectName !== ""
  ) {
    if (
      typeof rawSubjectName !== "string" ||
      rawSubjectName.trim().length === 0 ||
      rawSubjectName.trim().length > 120
    ) {
      return { ok: false, message: "Invalid request body." };
    }
    subjectName = rawSubjectName.trim();
  }
  if (subjectName !== null && subjectId !== null) {
    return {
      ok: false,
      message:
        "Choose either a subject from the list or a named subject, not both.",
    };
  }
  if (subjectName !== null && classId === null) {
    return {
      ok: false,
      message: "Choose a class for the subject assignment.",
    };
  }

  if (classId === null && subjectId === null && subjectName === null) {
    return {
      ok: false,
      message: "Choose a class, a subject, or both for the assignment.",
    };
  }

  return {
    ok: true,
    value: { membershipId: member.value, classId, subjectId, subjectName },
  };
}

export interface AssignmentDeleteInput {
  readonly assignmentId: string;
}

export function parseAssignmentDeleteInput(
  body: unknown,
): ParseResult<AssignmentDeleteInput> {
  if (!isRecord(body)) {
    return { ok: false, message: "Invalid request body." };
  }
  const id = idField(body, "assignmentId", "Invalid request body.");
  if (!id.ok) {
    return id;
  }
  return { ok: true, value: { assignmentId: id.value } };
}

/** Returns a uuid, `null` for an empty value, or `undefined` when malformed. */
function readNullableId(
  body: Record<string, unknown>,
  key: string,
): string | null | undefined {
  const raw = body[key];
  if (raw === undefined || raw === null || raw === "") {
    return null;
  }
  if (typeof raw !== "string" || !isUuid(raw.trim())) {
    return undefined;
  }
  return raw.trim();
}

// ---------------------------------------------------------------------------
// Academic events
// ---------------------------------------------------------------------------

export function parseAcademicEventCreateInput(body: unknown): ParseResult<{
  termId: string | null;
  title: string;
  description: string | null;
  eventType: string;
  startsOn: string;
  endsOn: string;
}> {
  if (!isRecord(body)) {
    return { ok: false, message: "Invalid request body." };
  }

  const termRaw = body["termId"];
  const termId =
    termRaw === null || termRaw === undefined
      ? null
      : typeof termRaw === "string" && UUID_PATTERN.test(termRaw.trim())
        ? termRaw.trim()
        : null;
  if (termRaw !== null && termRaw !== undefined && termId === null) {
    return { ok: false, message: "Invalid term." };
  }

  const titleRaw = readString(body, "title");
  const title = titleRaw === null ? null : titleRaw.trim();
  if (title === null || title.length < 1 || title.length > 120) {
    return {
      ok: false,
      message: "Enter an event title of 1 to 120 characters.",
    };
  }

  function optText(key: string, max: number): string | null {
    const rawValue = readString(body as Record<string, unknown>, key);
    if (rawValue === null) return null;
    const trimmed = rawValue.trim();
    if (trimmed.length === 0 || trimmed.length > max) return null;
    return trimmed;
  }

  const description = optText("description", 500);

  const eventType = readString(body, "eventType") ?? "GENERAL";
  // Examinations live on the term and in the Examinations tab, so they are not
  // a calendar event type (D-044).
  if (
    ![
      "GENERAL",
      "HOLIDAY",
      "MIDTERM",
      "MEETING",
      "SPORTS",
      "CULTURAL",
      "OTHER",
    ].includes(eventType)
  ) {
    return { ok: false, message: "Invalid event type." };
  }

  const startsOn = readString(body, "startsOn");
  const endsOn = readString(body, "endsOn");
  if (startsOn === null || !isIsoDate(startsOn)) {
    return { ok: false, message: "Enter a valid start date." };
  }
  if (endsOn === null || !isIsoDate(endsOn)) {
    return { ok: false, message: "Enter a valid end date." };
  }
  if (startsOn > endsOn) {
    return { ok: false, message: "End date must be on or after start date." };
  }

  return {
    ok: true,
    value: { termId, title, description, eventType, startsOn, endsOn },
  };
}

// ---------------------------------------------------------------------------
// Exam timetable slots
// ---------------------------------------------------------------------------

export interface ExamSlotSubjectSelection {
  readonly classId: string;
  readonly subjectId: string | null;
  readonly subjectName: string | null;
}

/** Guard the size of a multi-class slot creation request. */
export const EXAM_SLOT_MAX_CLASSES = 30;

export function parseExamTimetableSlotCreateInput(body: unknown): ParseResult<{
  termId: string;
  selections: ExamSlotSubjectSelection[];
  examDate: string;
  startTime: string;
  endTime: string;
  roomName: string | null;
  supervisorId: string | null;
}> {
  if (!isRecord(body)) {
    return { ok: false, message: "Invalid request body." };
  }

  const termIdRaw = readString(body, "termId");
  if (termIdRaw === null || !UUID_PATTERN.test(termIdRaw.trim())) {
    return { ok: false, message: "Choose a term." };
  }

  function parseSelection(entry: unknown): ParseResult<ExamSlotSubjectSelection> {
    if (!isRecord(entry)) {
      return { ok: false, message: "Invalid class selection." };
    }
    const classIdRaw = readString(entry, "classId");
    if (classIdRaw === null || !UUID_PATTERN.test(classIdRaw.trim())) {
      return { ok: false, message: "Choose a class." };
    }
    const subjectIdRaw = readString(entry, "subjectId");
    const subjectId =
      subjectIdRaw === null || !UUID_PATTERN.test(subjectIdRaw.trim())
        ? null
        : subjectIdRaw.trim();
    const subjectNameRaw = readString(entry, "subjectName");
    const subjectName =
      subjectNameRaw === null ||
      subjectNameRaw.trim().length === 0 ||
      subjectNameRaw.trim().length > 120
        ? null
        : subjectNameRaw.trim();
    // A slot names either a school-defined subject (subjectId) or a GES/NaCCA
    // subject that has no row in public.subjects (subjectName).
    if ((subjectId === null) === (subjectName === null)) {
      return { ok: false, message: "Choose a subject for each selected class." };
    }
    return {
      ok: true,
      value: { classId: classIdRaw.trim(), subjectId, subjectName },
    };
  }

  let selections: ExamSlotSubjectSelection[];
  if (has(body, "selections")) {
    const raw = body["selections"];
    if (!Array.isArray(raw) || raw.length === 0 || raw.length > EXAM_SLOT_MAX_CLASSES) {
      return {
        ok: false,
        message: `Choose between 1 and ${EXAM_SLOT_MAX_CLASSES} classes.`,
      };
    }
    selections = [];
    const seen = new Set<string>();
    for (const entry of raw) {
      const parsed = parseSelection(entry);
      if (!parsed.ok) return parsed;
      if (seen.has(parsed.value.classId)) {
        return { ok: false, message: "A class was selected more than once." };
      }
      seen.add(parsed.value.classId);
      selections.push(parsed.value);
    }
  } else {
    const single = parseSelection(body);
    if (!single.ok) return single;
    selections = [single.value];
  }

  const examDate = readString(body, "examDate");
  if (examDate === null || !isIsoDate(examDate)) {
    return { ok: false, message: "Enter a valid exam date." };
  }

  const startTime = readString(body, "startTime");
  const endTime = readString(body, "endTime");
  if (startTime === null || !/^\d{2}:\d{2}$/.test(startTime)) {
    return { ok: false, message: "Enter a valid start time (HH:MM)." };
  }
  if (endTime === null || !/^\d{2}:\d{2}$/.test(endTime)) {
    return { ok: false, message: "Enter a valid end time (HH:MM)." };
  }
  if (startTime >= endTime) {
    return { ok: false, message: "End time must be after start time." };
  }

  function optText(key: string, max: number): string | null {
    const rawValue = readString(body as Record<string, unknown>, key);
    if (rawValue === null) return null;
    const trimmed = rawValue.trim();
    if (trimmed.length === 0 || trimmed.length > max) return null;
    return trimmed;
  }

  const roomName = optText("roomName", 80);

  const supervisorIdRaw = body["supervisorId"];
  const supervisorId =
    supervisorIdRaw === null || supervisorIdRaw === undefined
      ? null
      : typeof supervisorIdRaw === "string" &&
          UUID_PATTERN.test(supervisorIdRaw.trim())
        ? supervisorIdRaw.trim()
        : null;
  if (
    supervisorIdRaw !== null &&
    supervisorIdRaw !== undefined &&
    supervisorId === null
  ) {
    return { ok: false, message: "Invalid supervisor." };
  }

  return {
    ok: true,
    value: {
      termId: termIdRaw.trim(),
      selections,
      examDate,
      startTime,
      endTime,
      roomName,
      supervisorId,
    },
  };
}

// ---------------------------------------------------------------------------
// Term/year status transition
// ---------------------------------------------------------------------------

export function parseStatusTransitionInput(
  body: unknown,
): ParseResult<{ id: string; status: string; entityType: "year" | "term" }> {
  if (!isRecord(body)) {
    return { ok: false, message: "Invalid request body." };
  }

  const entityType = readString(body, "entityType");
  if (entityType !== "year" && entityType !== "term") {
    return { ok: false, message: "Invalid entity type." };
  }

  const idRaw = readString(body, "id");
  if (idRaw === null || !UUID_PATTERN.test(idRaw.trim())) {
    return { ok: false, message: "Invalid ID." };
  }

  const status = readString(body, "status");
  const validStatuses = ["UPCOMING", "ACTIVE", "CLOSED"];
  if (status === null || !validStatuses.includes(status)) {
    return { ok: false, message: "Invalid status." };
  }

  return {
    ok: true,
    value: { id: idRaw.trim(), status, entityType },
  };
}

// ---------------------------------------------------------------------------
// Exam timetable slot assignment
// ---------------------------------------------------------------------------

export interface ExamTimetableSlotUpdateInput {
  readonly slotId: string;
  readonly supervisorId?: string | null;
  readonly roomName?: string | null;
}

/** Parses supervisor/room reassignment without changing the exam itself. */
export function parseExamTimetableSlotUpdateInput(
  body: unknown,
): ParseResult<ExamTimetableSlotUpdateInput> {
  if (!isRecord(body)) {
    return { ok: false, message: "Invalid request body." };
  }

  const slot = idField(body, "slotId", "Invalid slot ID.");
  if (!slot.ok) {
    return slot;
  }

  const value: {
    slotId: string;
    supervisorId?: string | null;
    roomName?: string | null;
  } = { slotId: slot.value };

  if (has(body, "supervisorId")) {
    const raw = body["supervisorId"];
    if (raw === null || raw === undefined || raw === "") {
      value.supervisorId = null;
    } else if (typeof raw === "string" && UUID_PATTERN.test(raw.trim())) {
      value.supervisorId = raw.trim();
    } else {
      return { ok: false, message: "Invalid supervisor." };
    }
  }

  if (has(body, "roomName")) {
    const raw = readString(body, "roomName");
    if (raw === null || raw.trim().length === 0) {
      value.roomName = null;
    } else if (raw.trim().length <= 80) {
      value.roomName = raw.trim();
    } else {
      return {
        ok: false,
        message: "A room name can be at most 80 characters.",
      };
    }
  }

  if (value.supervisorId === undefined && value.roomName === undefined) {
    return { ok: false, message: "Choose a supervisor or a room to change." };
  }

  return { ok: true, value };
}
