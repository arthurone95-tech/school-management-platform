import {
  isValidSchoolCode,
  normaliseSchoolCode,
} from "@/lib/domain/identifiers";

/** Browser-only reminder for the student portal; it is not a credential. */
export const PORTAL_SCHOOL_CODE_COOKIE = "smp_portal_school_code";

/** One year, so a returning student or parent does not retype the code. */
export const PORTAL_SCHOOL_CODE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

/**
 * Accepts a cookie or `?school=` value only when it is a valid school code.
 * A malicious or stale value is ignored rather than reflected into the form.
 */
export function normaliseRememberedSchoolCode(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const normalised = normaliseSchoolCode(value);
  return isValidSchoolCode(normalised) ? normalised : null;
}
