import { describe, expect, it } from "vitest";

import { isValidSchoolCode } from "@/lib/domain/identifiers";

import {
  GENERATED_SCHOOL_CODE_LENGTH,
  generateSchoolCode,
} from "./school-code";

describe("generateSchoolCode", () => {
  it("generates a valid, unambiguous school code", () => {
    for (let index = 0; index < 25; index += 1) {
      const code = generateSchoolCode();
      expect(code).toHaveLength(GENERATED_SCHOOL_CODE_LENGTH);
      expect(code).toBe(code.toUpperCase());
      expect(isValidSchoolCode(code)).toBe(true);
    }
  });

  it("does not produce a repeated code in a small sample", () => {
    const codes = new Set(
      Array.from({ length: 100 }, () => generateSchoolCode()),
    );
    expect(codes.size).toBeGreaterThan(95);
  });
});
