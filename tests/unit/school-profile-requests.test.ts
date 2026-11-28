import { describe, expect, it } from "vitest";

import { parseSchoolProfileUpdateInput } from "@/lib/administration/requests";

const baseInput = {
  name: "SCHOOL ACADEMY",
  officialEmail: "alex.mensah@company.com",
};

describe("parseSchoolProfileUpdateInput", () => {
  it("accepts a normal official email address", () => {
    const result = parseSchoolProfileUpdateInput(baseInput);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.officialEmail).toBe("alex.mensah@company.com");
    }
  });

  it("trims surrounding whitespace before validating the official email", () => {
    const result = parseSchoolProfileUpdateInput({
      ...baseInput,
      officialEmail: "  alex.mensah@company.com  ",
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.officialEmail).toBe("alex.mensah@company.com");
    }
  });

  it("rejects an address without an at sign", () => {
    const result = parseSchoolProfileUpdateInput({
      ...baseInput,
      officialEmail: "alex.mensah.company.com",
    });
    expect(result).toEqual({
      ok: false,
      message: "Enter a valid official email address.",
    });
  });

  it("accepts the remaining sign-off modes", () => {
    const draw = parseSchoolProfileUpdateInput({
      ...baseInput,
      signOffMode: "draw",
    });
    expect(draw.ok).toBe(true);
    if (draw.ok) {
      expect(draw.value.signOffMode).toBe("draw");
    }

    const stamp = parseSchoolProfileUpdateInput({
      ...baseInput,
      signOffMode: "stamp",
      headmasterName: "Ama Mensah",
      headmasterTitle: "Headteacher",
    });
    expect(stamp.ok).toBe(true);
    if (stamp.ok) {
      expect(stamp.value.signOffMode).toBe("stamp");
    }
  });

  it("rejects the removed cropped-image sign-off mode", () => {
    const result = parseSchoolProfileUpdateInput({
      ...baseInput,
      signOffMode: "image",
    });
    expect(result).toEqual({
      ok: false,
      message: "Choose a valid sign-off mode.",
    });
  });
});
