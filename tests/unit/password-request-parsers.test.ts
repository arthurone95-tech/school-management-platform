import { describe, expect, it } from "vitest";

import { parseActivateInput } from "@/lib/portal/requests";
import { parseStaffInvitationAcceptInput } from "@/lib/staff/requests";

// 64 hex characters: the shape of a shareable invitation token.
const TOKEN = "a".repeat(64);
const CODE = "ABCDEFGHJKMNPQRT";

function activate(newPassword: string, confirmPassword = newPassword) {
  return parseActivateInput({
    code: CODE,
    newPassword,
    confirmPassword,
  });
}

function accept(password: string) {
  return parseStaffInvitationAcceptInput({ token: TOKEN, password });
}

describe("portal activation parser", () => {
  it("accepts a learner password of 8+ characters", () => {
    expect(activate("Sunrise42").ok).toBe(true);
  });

  it("rejects a password shorter than 8 characters", () => {
    const result = activate("Sun7");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toMatch(/8 characters/);
  });

  it("rejects a common password", () => {
    expect(activate("password123").ok).toBe(false);
  });

  it("rejects a mismatch before checking the policy", () => {
    const result = activate("Sunrise42", "Sunrise43");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toMatch(/do not match/);
  });

  it("rejects a password containing the learner's own school code or username", () => {
    const result = parseActivateInput(
      { code: CODE, newPassword: "alpha01-secret", confirmPassword: "alpha01-secret" },
      { disallowed: ["ALPHA01", "ama"] },
    );
    expect(result.ok).toBe(false);
  });
});

describe("staff invitation parser", () => {
  it("accepts a staff password of 10+ characters", () => {
    expect(accept("Sunrise42!").ok).toBe(true);
  });

  it("rejects a 9-character password (staff minimum is 10)", () => {
    const result = accept("Sunrise42");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toMatch(/10 characters/);
  });

  it("rejects a common password", () => {
    expect(accept("password123").ok).toBe(false);
  });

  it("rejects an invalid token shape", () => {
    const result = parseStaffInvitationAcceptInput({
      token: "not-a-token",
      password: "Sunrise42!",
    });
    expect(result.ok).toBe(false);
  });
});
