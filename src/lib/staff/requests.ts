/**
 * Request parsing and validation for the staff endpoints.
 *
 * Pure and isomorphic (no Node-only or database imports) so the rules are
 * unit-tested without a database. These helpers only decide whether a request
 * is well formed; authentication, school membership and permission checks
 * happen in trusted server code (docs/DECISIONS.md D-021, D-024).
 */

import { PASSWORD_MAX_LENGTH } from "@/lib/portal/requests";
import { validatePassword } from "@/lib/auth/password-policy";
import { isValidInvitationTokenShape } from "@/lib/staff/invitations";

/** Longest address accepted for a staff invitation or sign-in. */
export const EMAIL_MAX_LENGTH = 254;

/**
 * Roles that may be assigned through a staff invitation (D-021). Platform Owner
 * is platform-level (not a school membership role) and is deliberately not
 * accepted here. The school owner is also not invitable: ownership is established
 * when a school is provisioned (D-037).
 */
export const STAFF_ROLES = ["school_administrator", "teacher"] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

/**
 * Every school-scoped staff membership role, including the owner. Sign-in and
 * session helpers use this set; invitation forms continue to use STAFF_ROLES.
 */
export const SCHOOL_STAFF_ROLES = [
  "school_owner",
  ...STAFF_ROLES,
] as const;
export type SchoolStaffRole = (typeof SCHOOL_STAFF_ROLES)[number];

export function isStaffRole(value: string): value is SchoolStaffRole {
  return (SCHOOL_STAFF_ROLES as readonly string[]).includes(value);
}

export function isInvitableStaffRole(value: string): value is StaffRole {
  return (STAFF_ROLES as readonly string[]).includes(value);
}

export interface StaffManagementPermissions {
  /** The caller's role label; used only for diagnostics, never as authority. */
  readonly callerRole: string;
  /** `member.manage` for the caller's active membership. */
  readonly canManageMembers: boolean;
  /** `ownership.manage` for the caller's active membership. */
  readonly canManageOwnership: boolean;
}

/**
 * Who may invite a given staff role. An administrator with `member.manage` may
 * invite teachers; `ownership.manage` additionally allows administrators. The
 * owner role itself can never be issued through an invitation.
 */
export function canAssignStaffRole(
  input: StaffManagementPermissions,
  requestedRole: string,
): boolean {
  if (!isInvitableStaffRole(requestedRole)) {
    return false;
  }
  if (requestedRole === "school_administrator") {
    return input.canManageOwnership;
  }
  return input.canManageMembers || input.canManageOwnership;
}

/**
 * Who may suspend, restore, revoke, or reassign one existing membership. The
 * school owner and the account named by schools.owner_user_id are protected:
 * they cannot be changed by anyone through these flows. Administrators may be
 * managed only by an owner; teachers may be managed by member managers.
 */
export function canManageStaffMembership(
  input: StaffManagementPermissions & {
    readonly targetRole: string;
    readonly isTargetSchoolOwnerAccount: boolean;
  },
): boolean {
  if (input.isTargetSchoolOwnerAccount || input.targetRole === "school_owner") {
    return false;
  }
  if (input.targetRole === "school_administrator") {
    return input.canManageOwnership;
  }
  if (input.targetRole === "teacher") {
    return input.canManageMembers || input.canManageOwnership;
  }
  return false;
}

export interface StaffSignInInput {
  readonly email: string;
  readonly password: string;
}

export interface StaffInviteInput {
  readonly email: string;
  readonly role: StaffRole;
  readonly firstName: string | null;
  readonly lastName: string | null;
  readonly gender: string | null;
  readonly qualification: string | null;
  readonly qualificationOther: string | null;
  readonly phone: string | null;
  readonly residentialAddress: string | null;
  readonly classId: string | null;
  readonly subjectIds: readonly string[];
}

export interface StaffInvitationTokenInput {
  readonly token: string;
}

export interface StaffInvitationAcceptInput {
  readonly token: string;
  readonly password: string;
}

export interface StaffInvitationRevokeInput {
  readonly invitationId: string;
}

/**
 * Uniform message for any unusable invitation link, so an unknown, malformed,
 * expired, revoked or already-used token cannot be told apart by probing.
 */
export const INVITATION_INVALID_MESSAGE =
  "That invitation link is not valid, has expired, or has already been used. Ask your school administrator for a new one.";

export type ParseResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly message: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readString(body: Record<string, unknown>, key: string): string | null {
  const value = body[key];
  return typeof value === "string" ? value : null;
}

/** Minimal address shape; real deliverability is decided by Supabase Auth. */
function isEmailLike(value: string): boolean {
  if (value.length === 0 || value.length > EMAIL_MAX_LENGTH) {
    return false;
  }
  const at = value.indexOf("@");
  if (at <= 0 || at === value.length - 1) {
    return false;
  }
  if (value.slice(at + 1).indexOf(".") === -1) {
    return false;
  }
  return true;
}

export function normaliseEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function parseStaffSignInInput(
  body: unknown,
): ParseResult<StaffSignInInput> {
  if (!isRecord(body)) {
    return { ok: false, message: "Enter your email and password." };
  }

  const rawEmail = readString(body, "email");
  const password = readString(body, "password");

  if (rawEmail === null || password === null) {
    return { ok: false, message: "Enter your email and password." };
  }

  const email = normaliseEmail(rawEmail);
  if (!isEmailLike(email)) {
    return { ok: false, message: STAFF_SIGN_IN_FAILURE_MESSAGE };
  }

  if (password.length === 0 || password.length > PASSWORD_MAX_LENGTH) {
    return { ok: false, message: STAFF_SIGN_IN_FAILURE_MESSAGE };
  }

  return { ok: true, value: { email, password } };
}

export const STAFF_QUALIFICATIONS = [
  "Senior High School (SHS)",
  "Diploma",
  "HND",
  "Bachelor's Degree",
  "Master's Degree",
  "PhD",
  "Others",
] as const;

export function parseStaffInviteInput(
  body: unknown,
): ParseResult<StaffInviteInput> {
  if (!isRecord(body)) {
    return {
      ok: false,
      message: "Enter the required staff invitation details.",
    };
  }

  const rawEmail = readString(body, "email");
  const role = readString(body, "role") ?? "teacher";

  if (rawEmail === null) {
    return {
      ok: false,
      message: "Enter the email address for the invitation.",
    };
  }

  const email = normaliseEmail(rawEmail);
  if (!isEmailLike(email)) {
    return { ok: false, message: "Enter a valid email address." };
  }

  if (!isInvitableStaffRole(role)) {
    return { ok: false, message: "Choose a valid staff role." };
  }

  // The Staff form collects profile details, but older shareable-link callers
  // (including the D-025 API contract) may send only email and role. Every
  // profile column is nullable, so omitted values stay null rather than
  // blocking an otherwise valid invitation.
  const firstNameRaw = readString(body, "firstName")?.trim() ?? "";
  const firstName = firstNameRaw.length > 0 ? firstNameRaw : null;
  const lastNameRaw = readString(body, "lastName")?.trim() ?? "";
  const lastName = lastNameRaw.length > 0 ? lastNameRaw : null;
  if ((firstName?.length ?? 0) > 80) {
    return { ok: false, message: "Enter a first name (1–80 characters)." };
  }
  if ((lastName?.length ?? 0) > 80) {
    return { ok: false, message: "Enter a last name (1–80 characters)." };
  }

  const genderRaw = readString(body, "gender")?.trim() ?? "";
  const gender = genderRaw.length > 0 ? genderRaw : null;
  if (gender !== null && !["male", "female", "other"].includes(gender)) {
    return { ok: false, message: "Choose a valid gender." };
  }

  const qualificationRaw = readString(body, "qualification")?.trim() ?? "";
  const qualification = qualificationRaw.length > 0 ? qualificationRaw : null;
  if (
    qualification !== null &&
    !STAFF_QUALIFICATIONS.includes(qualification as (typeof STAFF_QUALIFICATIONS)[number])
  ) {
    return { ok: false, message: "Choose a valid qualification." };
  }
  const qualificationOtherRaw = readString(body, "qualificationOther");
  const qualificationOther =
    qualification === "Others"
      ? (qualificationOtherRaw?.trim() ?? "")
      : null;
  if (qualification === "Others" && (qualificationOther ?? "").length < 1) {
    return {
      ok: false,
      message: "Enter the qualification details for Others.",
    };
  }

  const phoneRaw = readString(body, "phone")?.trim() ?? "";
  const phone = phoneRaw.length > 0 ? phoneRaw : null;
  if ((phone?.length ?? 0) > 40) {
    return { ok: false, message: "Enter a phone number (1–40 characters)." };
  }

  const residentialRaw = readString(body, "residentialAddress")?.trim() ?? "";
  const residentialAddress = residentialRaw.length > 0 ? residentialRaw : null;
  if ((residentialAddress?.length ?? 0) > 400) {
    return {
      ok: false,
      message: "Enter a residential address (1–400 characters).",
    };
  }

  const classIdRaw = readString(body, "classId");
  const classId =
    classIdRaw && classIdRaw.trim().length > 0 ? classIdRaw.trim() : null;

  const subjectIdsRaw = body["subjectIds"];
  const subjectIds = Array.isArray(subjectIdsRaw)
    ? subjectIdsRaw.filter((value): value is string => typeof value === "string")
    : [];

  return {
    ok: true,
    value: {
      email,
      role: role as StaffRole,
      firstName,
      lastName,
      gender,
      qualification,
      qualificationOther: qualification === "Others" ? qualificationOther : null,
      phone,
      residentialAddress,
      classId,
      subjectIds,
    },
  };
}

const INVITATION_UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Validates a token-only body (invitation preview/verification). */
export function parseStaffInvitationTokenInput(
  body: unknown,
): ParseResult<StaffInvitationTokenInput> {
  if (!isRecord(body)) {
    return { ok: false, message: INVITATION_INVALID_MESSAGE };
  }

  const token = readString(body, "token");
  if (!isValidInvitationTokenShape(token)) {
    return { ok: false, message: INVITATION_INVALID_MESSAGE };
  }

  return { ok: true, value: { token } };
}

/** Validates an acceptance body: the link token plus the chosen password. */
export function parseStaffInvitationAcceptInput(
  body: unknown,
  context?: { disallowed?: readonly (string | null | undefined)[] },
): ParseResult<StaffInvitationAcceptInput> {
  if (!isRecord(body)) {
    return { ok: false, message: INVITATION_INVALID_MESSAGE };
  }

  const token = readString(body, "token");
  if (!isValidInvitationTokenShape(token)) {
    return { ok: false, message: INVITATION_INVALID_MESSAGE };
  }

  const password = readString(body, "password");
  if (password === null) {
    return { ok: false, message: "Choose a password." };
  }
  // Staff (administrators, owners, teachers) use the staff policy: at least
  // STAFF_MIN_PASSWORD_LENGTH characters and not a common/guessable password.
  const policy = validatePassword(password, {
    audience: "staff",
    disallowed: context?.disallowed ?? [],
  });
  if (!policy.ok) {
    return {
      ok: false,
      message: policy.message ?? "Please choose a different password.",
    };
  }

  return { ok: true, value: { token, password } };
}

/** Validates a revoke body: the identifier of the live invitation. */
export function parseStaffInvitationRevokeInput(
  body: unknown,
): ParseResult<StaffInvitationRevokeInput> {
  if (!isRecord(body)) {
    return { ok: false, message: "Invalid request body." };
  }

  const raw = readString(body, "invitationId");
  if (raw === null || !INVITATION_UUID_PATTERN.test(raw.trim())) {
    return { ok: false, message: "Invalid request body." };
  }

  return { ok: true, value: { invitationId: raw.trim() } };
}

/** Uniform message for any failed staff sign-in. */
export const STAFF_SIGN_IN_FAILURE_MESSAGE = "Email or password is incorrect.";
