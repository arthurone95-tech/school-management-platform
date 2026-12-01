import { randomInt } from "node:crypto";

import { isValidSchoolCode } from "@/lib/domain/identifiers";

/**
 * Server-generated school code.
 *
 * The code is a readable tenant reference used with a username at student
 * sign-in (D-020). It is not a secret and not a password, but it must be
 * globally unique and stable for the life of the school (D-029).
 *
 * The alphabet matches the approved `^[A-HJ-NP-RT-Y0-9]{4,10}$` rule and omits
 * I, O, S and Z so codes remain easy to read aloud and transcribe.
 */
const SCHOOL_CODE_ALPHABET = "ABCDEFGHJKLMNPQRTUVWXY0123456789";

export const GENERATED_SCHOOL_CODE_LENGTH = 10;

export function generateSchoolCode(): string {
  let code = "";
  for (let index = 0; index < GENERATED_SCHOOL_CODE_LENGTH; index += 1) {
    code += SCHOOL_CODE_ALPHABET[randomInt(SCHOOL_CODE_ALPHABET.length)];
  }

  if (!isValidSchoolCode(code)) {
    throw new Error("Generated school code failed validation.");
  }
  return code;
}
