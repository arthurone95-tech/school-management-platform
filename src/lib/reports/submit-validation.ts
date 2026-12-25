/**
 * Checks used by the teacher's Results workspace and the submit API.
 *
 * Subject scores are advisory: a school may not offer every subject (for
 * example UCMAS or Physical Education), so the class teacher can acknowledge
 * and continue past empty scores on the Scores tab. Only Report details are
 * mandatory before a report card can be submitted to the administrator.
 */

export interface SubmitCheckSubject {
  readonly subjectName: string;
  readonly classScore: number | null;
  readonly examScore: number | null;
  readonly rubric?: "VG" | "G" | "NH" | "GOLD" | "SILVER" | "BRONZE" | null;
}

export interface SubmitCheckDetails {
  readonly conduct: string | null;
  readonly attitude: string | null;
  readonly interest: string | null;
  readonly teacherRemarks: string | null;
  readonly promotionDecision: string | null;
  readonly nextTermBegins: string | null;
}

export type MissingSubmitTab = "scores" | "details";

export interface MissingSubmitField {
  /** Stable identifier used to focus the exact input after jumping to its tab. */
  readonly id: string;
  readonly label: string;
  readonly tab: MissingSubmitTab;
}

const DETAIL_FIELDS: ReadonlyArray<{
  readonly key: keyof SubmitCheckDetails;
  readonly label: string;
}> = [
  { key: "conduct", label: "Conduct" },
  { key: "attitude", label: "Attitude" },
  { key: "interest", label: "Interest" },
  { key: "teacherRemarks", label: "Class teacher remarks" },
  { key: "promotionDecision", label: "Promotion decision" },
  { key: "nextTermBegins", label: "Next term begins" },
];

/**
 * Structured form of the pre-submission checklist. The teacher's sticky
 * feedback bar uses `tab` and `id` to jump straight to each empty input.
 */
export function missingSubmitFieldDetails(input: {
  readonly isCustom: boolean;
  readonly earlyYears: boolean;
  readonly subjects: readonly SubmitCheckSubject[];
  readonly details: SubmitCheckDetails;
}): MissingSubmitField[] {
  const missing: MissingSubmitField[] = [];

  for (const subject of input.subjects) {
    if (input.earlyYears) {
      if (!subject.rubric) {
        missing.push({
          id: `rubric:${subject.subjectName}`,
          label: `${subject.subjectName} — rating`,
          tab: "scores",
        });
      }
      continue;
    }
    if (subject.classScore === null) {
      missing.push({
        id: `classScore:${subject.subjectName}`,
        label: `${subject.subjectName} — class score`,
        tab: "scores",
      });
    }
    if (!input.isCustom && subject.examScore === null) {
      missing.push({
        id: `examScore:${subject.subjectName}`,
        label: `${subject.subjectName} — exam score`,
        tab: "scores",
      });
    }
  }

  const d = input.details;
  for (const field of DETAIL_FIELDS) {
    const value = d[field.key];
    if (!value || value.trim() === "") {
      missing.push({
        id: `detail:${field.key}`,
        label: field.label,
        tab: "details",
      });
    }
  }

  return missing;
}

/** Mandatory Report details fields required to leave tab 2 and to submit. */
export function missingReportDetailFields(
  details: SubmitCheckDetails,
): MissingSubmitField[] {
  return missingSubmitFieldDetails({
    isCustom: false,
    earlyYears: false,
    subjects: [],
    details,
  }).filter((item) => item.tab === "details");
}

export function missingReportDetailLabels(
  details: SubmitCheckDetails,
): string[] {
  return missingReportDetailFields(details).map((item) => item.label);
}

export function missingSubmitFields(input: {
  readonly isCustom: boolean;
  readonly earlyYears: boolean;
  readonly subjects: readonly SubmitCheckSubject[];
  readonly details: SubmitCheckDetails;
}): string[] {
  return missingSubmitFieldDetails(input).map((item) => item.label);
}
