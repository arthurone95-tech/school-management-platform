/**
 * Password policy (Batch 1, Task 1).
 *
 * Pure and isomorphic so it can be unit-tested and used by both server routes
 * and client forms. Passwords are NEVER trimmed, normalised, or altered.
 *
 * Rules (owner decision):
 * - staff/administrators/owners: min 10 characters; learners/parents: min 8.
 * - maximum 128 for everyone. No composition rules.
 * - reject passwords equal to or containing the person's email, username or
 *   school code; one character repeated; simple sequences; and a built-in list
 *   of common passwords.
 */

import { COMMON_PASSWORDS } from "./common-passwords";

export type PasswordAudience = "staff" | "learner";

export interface PasswordContext {
  /** "staff" (admins/owners/teachers) or "learner" (students/parents). */
  readonly audience: PasswordAudience;
  /** Values the password must not equal or contain (email, username, school code). */
  readonly disallowed?: readonly (string | null | undefined)[];
}

export interface PasswordPolicyResult {
  readonly ok: boolean;
  readonly message: string | null;
}

export const STAFF_MIN_PASSWORD_LENGTH = 10;
export const LEARNER_MIN_PASSWORD_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;

const COMMON_SET = new Set(COMMON_PASSWORDS.map((value) => value.toLowerCase()));

/** A short, kind message shown next to password fields. */
export function passwordRequirementText(audience: PasswordAudience): string {
  const min = audience === "staff" ? STAFF_MIN_PASSWORD_LENGTH : LEARNER_MIN_PASSWORD_LENGTH;
  return `At least ${min} characters. Use a password that is hard to guess. Do not use your name, email, username, school code, or a common password.`;
}

function isRepeatedSingleCharacter(password: string): boolean {
  if (password.length < 4) return false;
  const first = password[0];
  for (let i = 1; i < password.length; i += 1) {
    if (password[i] !== first) return false;
  }
  return true;
}

function isSequential(password: string): boolean {
  const lower = password.toLowerCase();
  const sequences = [
    "0123456789",
    "abcdefghijklmnopqrstuvwxyz",
    "qwertyuiop",
    "asdfghjkl",
    "zxcvbnm",
  ];
  if (lower.length < 5) return false;
  for (const seq of sequences) {
    const rev = seq.split("").reverse().join("");
    for (let start = 0; start <= seq.length - 5; start += 1) {
      for (let len = 5; len <= seq.length - start; len += 1) {
        const chunk = seq.slice(start, start + len);
        const chunkRev = rev.slice(rev.length - (start + len), rev.length - start);
        if (lower === chunk || lower === chunkRev) return true;
      }
    }
  }
  if (lower.length >= 5) {
    let asc = true;
    let desc = true;
    for (let i = 1; i < lower.length; i += 1) {
      const diff = lower.charCodeAt(i) - lower.charCodeAt(i - 1);
      if (diff !== 1) asc = false;
      if (diff !== -1) desc = false;
    }
    const allDigits = /^[0-9]+$/.test(lower);
    const allLetters = /^[a-z]+$/.test(lower);
    if ((asc || desc) && (allDigits || allLetters)) return true;
  }
  return false;
}

function normaliseToken(value: string): string {
  return value.trim().toLowerCase();
}

function containsDisallowed(
  password: string,
  disallowed: readonly (string | null | undefined)[],
): boolean {
  const lower = password.toLowerCase();
  for (const raw of disallowed) {
    if (typeof raw !== "string") continue;
    const token = normaliseToken(raw);
    if (token.length < 3) continue;
    const candidates = [token];
    const at = token.indexOf("@");
    if (at > 0) candidates.push(token.slice(0, at));
    for (const candidate of candidates) {
      if (candidate.length < 3) continue;
      if (lower === candidate || lower.includes(candidate)) return true;
    }
  }
  return false;
}

export function validatePassword(
  password: unknown,
  context: PasswordContext,
): PasswordPolicyResult {
  if (typeof password !== "string") {
    return { ok: false, message: "Enter a password." };
  }

  // Never trim or alter the password. Measure it exactly as given.
  const min = context.audience === "staff" ? STAFF_MIN_PASSWORD_LENGTH : LEARNER_MIN_PASSWORD_LENGTH;

  if (password.length < min) {
    return { ok: false, message: `Your password must be at least ${min} characters.` };
  }
  if (password.length > PASSWORD_MAX_LENGTH) {
    return { ok: false, message: `Your password must be ${PASSWORD_MAX_LENGTH} characters or fewer.` };
  }
  if (isRepeatedSingleCharacter(password)) {
    return { ok: false, message: "That password is too easy to guess. Please choose a different one." };
  }
  if (isSequential(password)) {
    return { ok: false, message: "That password is too easy to guess. Please choose a different one." };
  }
  if (COMMON_SET.has(password.toLowerCase())) {
    return { ok: false, message: "That password is too common. Please choose a different one." };
  }
  if (containsDisallowed(password, context.disallowed ?? [])) {
    return {
      ok: false,
      message: "Your password must not include your name, email address, username, or school code. Please choose a different one.",
    };
  }
  return { ok: true, message: null };
}

export function isPasswordAllowed(password: unknown, context: PasswordContext): boolean {
  return validatePassword(password, context).ok;
}
