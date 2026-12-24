/**
 * Pre-submission checks shared by the teacher's Results workspace and the
 * submit API. The goal is to show the class teacher exactly which column or
 * detail is still empty before a report card is sent to the administrator.
 */

export interface SubmitCheckSubject {
  readonly subjectName: string;
  readonly classScore: number | null;
  readonly examScore: number | null;
  readonly rubric?: "VG" | "G" | "NH" | null;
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

export function missingSubmitFields(input: {
  readonly isCustom: boolean;
  readonly earlyYears: boolean;
  readonly subjects: readonly SubmitCheckSubject[];
  readonly details: SubmitCheckDetails;
}): string[] {
  return missingSubmitFieldDetails(input).map((item) => item.label);
}
