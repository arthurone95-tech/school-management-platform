import { describe, expect, it } from "vitest";

import {
  missingSubmitFieldDetails,
  missingSubmitFields,
} from "@/lib/reports/submit-validation";
import {
  reportStatusBadgeClass,
  reportStatusLabel,
  reportWorkflowFromRow,
  submissionCountLabel,
} from "@/lib/reports/workflow";

const FULL_DETAILS = {
  conduct: "Good",
  attitude: "Keen",
  interest: "Sports",
  teacherRemarks: "Well done",
  promotionDecision: "promote",
  nextTermBegins: "2027-01-11",
};

describe("pre-submission missing-field prompt", () => {
  it("reports each unfilled score and report detail before submission", () => {
    const missing = missingSubmitFields({
      isCustom: false,
      earlyYears: false,
      subjects: [
        {
          subjectName: "English",
          classScore: 30,
          examScore: null,
        },
        {
          subjectName: "Mathematics",
          classScore: null,
          examScore: 40,
        },
      ],
      details: { ...FULL_DETAILS, conduct: "  ", teacherRemarks: null },
    });
    expect(missing).toEqual([
      "English — exam score",
      "Mathematics — class score",
      "Conduct",
      "Class teacher remarks",
    ]);
  });

  it("returns tab and field identifiers for jumping straight to each empty input", () => {
    const missing = missingSubmitFieldDetails({
      isCustom: false,
      earlyYears: false,
      subjects: [
        { subjectName: "English", classScore: 30, examScore: null },
      ],
      details: { ...FULL_DETAILS, conduct: "", teacherRemarks: null },
    });
    expect(missing).toEqual([
      {
        id: "examScore:English",
        label: "English — exam score",
        tab: "scores",
      },
      { id: "detail:conduct", label: "Conduct", tab: "details" },
      {
        id: "detail:teacherRemarks",
        label: "Class teacher remarks",
        tab: "details",
      },
    ]);
  });

  it("checks rubrics for early-years and only class scores for custom", () => {
    expect(
      missingSubmitFields({
        isCustom: false,
        earlyYears: true,
        subjects: [{ subjectName: "Fine Motor Skills", classScore: null, examScore: null }],
        details: FULL_DETAILS,
      }),
    ).toEqual(["Fine Motor Skills — rating"]);
    expect(
      missingSubmitFields({
        isCustom: true,
        earlyYears: false,
        subjects: [
          { subjectName: "Continuous Assessment 40%", classScore: 30, examScore: null },
        ],
        details: FULL_DETAILS,
      }),
    ).toEqual([]);
  });
});

describe("report workflow labels", () => {
  it("maps database statuses to the approved badge labels and colours", () => {
    expect(reportWorkflowFromRow({ status: "draft" }).status).toBe("in_progress");
    expect(reportStatusLabel("in_progress")).toBe("In progress");
    expect(reportStatusLabel("pending")).toBe("Pending");
    expect(reportStatusLabel("approved")).toBe("Approved");
    expect(reportStatusLabel("declined")).toBe("Declined");
    expect(reportStatusBadgeClass("approved")).toBe("badge badge--accepted");
    expect(reportStatusBadgeClass("declined")).toBe("badge badge--revoked");
    expect(submissionCountLabel(1)).toBeNull();
    expect(submissionCountLabel(2)).toBe("Second submission");
    expect(submissionCountLabel(3)).toBe("Third submission");
  });
});
