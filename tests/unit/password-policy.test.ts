import { describe, expect, it } from "vitest";

import {
  isPasswordAllowed,
  LEARNER_MIN_PASSWORD_LENGTH,
  PASSWORD_MAX_LENGTH,
  passwordRequirementText,
  STAFF_MIN_PASSWORD_LENGTH,
  validatePassword,
} from "@/lib/auth/password-policy";

const staff = { audience: "staff" as const };
const learner = { audience: "learner" as const };

describe("password length", () => {
  it("uses 10 characters for staff and 8 for learners", () => {
    expect(STAFF_MIN_PASSWORD_LENGTH).toBe(10);
    expect(LEARNER_MIN_PASSWORD_LENGTH).toBe(8);

    expect(validatePassword("Sunrise42", learner).ok).toBe(true);
    expect(validatePassword("Sunrise42", staff).ok).toBe(false);
    expect(validatePassword("Sunrise42!", staff).ok).toBe(true);
  });

  it("accepts exactly the minimum length", () => {
    expect(validatePassword("QuietRiv", learner).ok).toBe(true);
    expect(validatePassword("QuietRive", staff).ok).toBe(false);
    expect(validatePassword("QuietRiver", staff).ok).toBe(true);
  });

  it("rejects more than 128 characters for everyone", () => {
    const long = `a1B!${"x".repeat(PASSWORD_MAX_LENGTH)}`;
    expect(validatePassword(long, learner).ok).toBe(false);
    expect(validatePassword(long, staff).ok).toBe(false);
  });

  it("never trims or alters the password", () => {
    // 8 characters including the surrounding spaces: the length counts them.
    expect(validatePassword("  abcd  ", learner).ok).toBe(true);
    // The same value with the spaces removed is only 4 characters.
    expect(validatePassword("abcd", learner).ok).toBe(false);
  });

  it("rejects a non-string", () => {
    expect(validatePassword(undefined, staff).ok).toBe(false);
    expect(validatePassword(1234567890, staff).ok).toBe(false);
  });
});

describe("guessable passwords", () => {
  it("rejects one character repeated", () => {
    expect(validatePassword("aaaaaaaaaa", staff).ok).toBe(false);
    expect(validatePassword("11111111", learner).ok).toBe(false);
  });

  it("rejects simple sequences", () => {
    expect(validatePassword("1234567890", staff).ok).toBe(false);
    expect(validatePassword("abcdefghij", staff).ok).toBe(false);
    expect(validatePassword("qwertyuiop", staff).ok).toBe(false);
    expect(validatePassword("9876543210", staff).ok).toBe(false);
  });

  it("rejects common passwords case-insensitively", () => {
    expect(validatePassword("Password123", staff).ok).toBe(false);
    expect(validatePassword("password123", staff).ok).toBe(false);
    expect(validatePassword("letmein", learner).ok).toBe(false);
  });

  it("does not require symbols, digits or mixed case", () => {
    expect(validatePassword("correcthorsebattery", staff).ok).toBe(true);
    expect(validatePassword("correct horse battery", staff).ok).toBe(true);
  });
});

describe("person-specific values", () => {
  const context = {
    audience: "staff" as const,
    disallowed: ["ama.mensah@example.com", "amensah", "ALPHA01"],
  };

  it("rejects a password equal to or containing the email", () => {
    expect(validatePassword("ama.mensah@example.com", context).ok).toBe(false);
    expect(validatePassword("Xama.mensah@example.comY", context).ok).toBe(false);
  });

  it("rejects the email local part, the username or the school code", () => {
    expect(validatePassword("ama.mensah123", context).ok).toBe(false);
    expect(validatePassword("amensah2026!", context).ok).toBe(false);
    expect(validatePassword("alpha01-secret", context).ok).toBe(false);
  });

  it("ignores very short or empty context values", () => {
    expect(
      validatePassword("QuietRiver42", {
        audience: "staff",
        disallowed: ["", "ab", null, undefined],
      }).ok,
    ).toBe(true);
  });

  it("accepts an unrelated strong password", () => {
    expect(validatePassword("QuietRiver42", context).ok).toBe(true);
  });
});

describe("messages", () => {
  it("mentions the audience-specific minimum", () => {
    expect(passwordRequirementText("staff")).toContain("10");
    expect(passwordRequirementText("learner")).toContain("8");
  });

  it("returns a kind message for every rejection and none for success", () => {
    expect(validatePassword("short", staff).message).toMatch(/10 characters/);
    expect(validatePassword("password123", staff).message).toMatch(/common/i);
    expect(validatePassword("QuietRiver42", staff).message).toBeNull();
  });

  it("exposes a boolean guard", () => {
    expect(isPasswordAllowed("QuietRiver42", staff)).toBe(true);
    expect(isPasswordAllowed("password", staff)).toBe(false);
  });
});
