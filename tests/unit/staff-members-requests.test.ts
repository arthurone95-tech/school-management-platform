import { describe, expect, it } from "vitest";

import { parseMemberDetailInput } from "@/lib/administration/requests";

const membershipId = "123e4567-e89b-12d3-a456-426614174000";

describe("parseMemberDetailInput", () => {
  it("accepts a UUID membership id", () => {
    const result = parseMemberDetailInput({ membershipId });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.membershipId).toBe(membershipId);
    }
  });

  it("trims surrounding whitespace", () => {
    const result = parseMemberDetailInput({ membershipId: `  ${membershipId}  ` });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.membershipId).toBe(membershipId);
    }
  });

  it("rejects a non-UUID id", () => {
    expect(parseMemberDetailInput({ membershipId: "not-a-uuid" }).ok).toBe(false);
  });

  it("rejects a missing id", () => {
    expect(parseMemberDetailInput({}).ok).toBe(false);
  });

  it("rejects a non-object body", () => {
    expect(parseMemberDetailInput(null).ok).toBe(false);
  });
});
