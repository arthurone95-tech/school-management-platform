import { describe, expect, it } from "vitest";

import {
  gradeForBands,
  rankScores,
  subjectTotal,
  type CustomComponent,
} from "../../src/lib/school/custom-calculator";
import {
  validateBands,
  validateClassSubjects,
  validateWeights,
  weightsTotal,
  type CustomBandConfig,
  type CustomFrameworkConfig,
} from "../../src/lib/school/custom-framework";

const components: readonly CustomComponent[] = [
  { name: "Class Test", maxScore: 20, weight: 20 },
  { name: "Group Work", maxScore: 10, weight: 10 },
  { name: "Exam", maxScore: 70, weight: 70 },
];

const bands: readonly CustomBandConfig[] = [
  { min: 70, label: "Proficient", remark: "Proficient", isPassing: true },
  { min: 50, label: "Developing", remark: "Developing", isPassing: true },
  { min: 0, label: "Beginning", remark: "Beginning", isPassing: false },
];

describe("custom calculator", () => {
  it("matches the worked example in the specification", () => {
    const total = subjectTotal(components, [
      { componentName: "Class Test", score: 15 },
      { componentName: "Group Work", score: 8 },
      { componentName: "Exam", score: 52 },
    ]);
    // The spec example says 74.9; the arithmetic is 15 + 8 + 52 = 75.0.
    expect(total).toBe(75);
    expect(gradeForBands(total, bands)).toEqual({
      grade: "Proficient",
      remark: "Proficient",
    });
  });

  it("returns null until every component is marked", () => {
    expect(
      subjectTotal(components, [
        { componentName: "Class Test", score: 15 },
        { componentName: "Group Work", score: null },
        { componentName: "Exam", score: 52 },
      ]),
    ).toBeNull();
  });

  it("uses competition ranking", () => {
    const ranks = rankScores([
      { id: "a", score: 100 },
      { id: "b", score: 90 },
      { id: "c", score: 90 },
      { id: "d", score: 80 },
      { id: "e", score: null },
    ]);
    expect(ranks.get("a")).toBe(1);
    expect(ranks.get("b")).toBe(2);
    expect(ranks.get("c")).toBe(2);
    expect(ranks.get("d")).toBe(4);
    expect(ranks.has("e")).toBe(false);
  });
});

describe("custom framework validation", () => {
  it("requires weights to total 100", () => {
    expect(
      validateWeights(components.map((c) => ({ ...c, id: c.name, sortOrder: 0 }))),
    ).toBeNull();
    expect(
      weightsTotal(components.map((c) => ({ ...c, id: c.name, sortOrder: 0 }))),
    ).toBe(100);
    expect(
      validateWeights([
        ...components.map((c) => ({ ...c, id: c.name, sortOrder: 0 })),
        { id: "x", name: "Extra", maxScore: 10, weight: 10, sortOrder: 3 },
      ]),
    ).toContain("100%");
  });

  it("requires contiguous bands from zero", () => {
    expect(validateBands(bands)).toBeNull();
    expect(validateBands(bands.map((band) => ({ ...band, min: band.min + 1 })))).toContain("0%");
    expect(
      validateBands([...bands, { min: 50, label: "Dup", remark: "", isPassing: true }]),
    ).toContain("overlap");
  });

  it("requires every active class to have a subject", () => {
    const config: CustomFrameworkConfig = {
      components: components.map((c) => ({ ...c, id: c.name, sortOrder: 0 })),
      bands,
      classSubjects: [{ classId: "a", subjectId: "s", isCompulsory: true }],
      reportOptions: {
        showClassPosition: true,
        showSubjectPositions: true,
        showRemarks: true,
        showAttendance: true,
        showFees: true,
        showTeacherPhone: false,
        teacherSignatureLabel: "Class Teacher",
        headTeacherSignatureLabel: "Head Teacher",
      },
      subjectIds: ["s"],
    };
    expect(validateClassSubjects(config, ["a"])).toBeNull();
    expect(validateClassSubjects(config, ["a", "b"])).toContain("subject");
  });
});
