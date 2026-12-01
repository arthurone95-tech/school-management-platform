import { describe, expect, it } from "vitest";

import { normaliseRememberedSchoolCode } from "@/lib/portal/school-code-cookie";

describe("normaliseRememberedSchoolCode", () => {
  it("normalises a valid remembered code", () => {
    expect(normaliseRememberedSchoolCode(" gh-1234 ")).toBe("GH1234");
  });

  it("ignores malformed, ambiguous or non-string values", () => {
    expect(normaliseRememberedSchoolCode("GH1")).toBeNull();
    expect(normaliseRememberedSchoolCode("GHIO12")).toBeNull();
    expect(normaliseRememberedSchoolCode(1234)).toBeNull();
    expect(normaliseRememberedSchoolCode(["GH1234"])).toBeNull();
  });
});
