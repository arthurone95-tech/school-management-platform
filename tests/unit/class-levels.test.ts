import { describe, expect, it } from "vitest";

import {
  classDisplayName,
  gesLevelLabel,
  getSubjectsForClass,
  getSubjectsForLevel,
  isStreamCopyLevel,
  resolveAssessableSubjects,
  resolveIsEarlyYears,
  resolveSubjectsForClass,
} from "@/lib/school/subjects";

/**
 * Level-first resolution: `ges_level` decides subjects and the early-years
 * rubric; the class name is only a fallback when no level is stored.
 */
describe("class level resolution", () => {
  it("uses the level, not a custom name, for Basic classes", () => {
    expect(
      resolveAssessableSubjects({ gesLevel: "basic6", name: "Silver" }),
    ).toEqual(
      getSubjectsForLevel("basic6")
        .filter((entry) => !entry.isHeading)
        .map((entry) => entry.name),
    );
  });

  it("uses the level, not a custom name, for Basic 7-9 (jhs keys)", () => {
    expect(
      resolveSubjectsForClass({ gesLevel: "jhs1", name: "Form 2B" }),
    ).toEqual(getSubjectsForLevel("jhs1"));
  });

  it("recognises Basic 7-9 by name only when the level is missing", () => {
    expect(resolveSubjectsForClass({ gesLevel: null, name: "Basic 8" })).toEqual(
      getSubjectsForLevel("jhs2"),
    );
    expect(resolveSubjectsForClass({ gesLevel: null, name: "JHS 1" })).toEqual(
      getSubjectsForLevel("jhs1"),
    );
  });

  it("treats an early-years level as early even with a Basic name", () => {
    expect(resolveIsEarlyYears({ gesLevel: "kg2", name: "Basic 6" })).toBe(true);
    expect(resolveIsEarlyYears({ gesLevel: "basic6", name: "Kindergarten" })).toBe(
      false,
    );
  });

  it("allows copying only Basic 1-9 classes", () => {
    for (const level of [
      "basic1",
      "basic2",
      "basic3",
      "basic4",
      "basic5",
      "basic6",
      "jhs1",
      "jhs2",
      "jhs3",
    ]) {
      expect(isStreamCopyLevel(level)).toBe(true);
    }
    for (const level of [
      "creche",
      "nursery1",
      "nursery2",
      "kg1",
      "kg2",
      null,
      undefined,
    ]) {
      expect(isStreamCopyLevel(level)).toBe(false);
    }
  });

  it("labels the upper basic levels without JHS wording", () => {
    expect(gesLevelLabel("jhs1")).toBe("Basic 7");
    expect(gesLevelLabel("jhs2")).toBe("Basic 8");
    expect(gesLevelLabel("jhs3")).toBe("Basic 9");
    expect(getSubjectsForClass("Basic 9")).toEqual(getSubjectsForLevel("jhs3"));
  });

  it("keeps the level visible when a class has a custom name", () => {
    expect(classDisplayName("Diamond", "basic4")).toBe("Diamond · Basic 4");
    expect(classDisplayName("Basic 4", "basic4")).toBe("Basic 4");
    expect(classDisplayName("Basic 4B", "basic4")).toBe("Basic 4B · Basic 4");
    expect(classDisplayName("Diamond", null)).toBe("Diamond");
  });
});
