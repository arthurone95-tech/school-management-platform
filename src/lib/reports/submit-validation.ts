/**
 * Pre-submission checks shared by the teacher's Results modal and the submit
 * API. The goal is to show the class teacher exactly which column or detail is
 * still empty before a report card is sent to the administrator.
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

export function missingSubmitFields(input: {
  readonly isCustom: boolean;
  readonly earlyYears: boolean;
  readonly subjects: readonly SubmitCheckSubject[];
  readonly details: SubmitCheckDetails;
}): string[] {
  const missing: string[] = [];

  for (const subject of input.subjects) {
    if (input.earlyYears) {
      if (!subject.rubric) {
        missing.push(`${subject.subjectName} — rating`);
      }
      continue;
    }
    if (subject.classScore === null) {
      missing.push(`${subject.subjectName} — class score`);
    }
    if (!input.isCustom && subject.examScore === null) {
      missing.push(`${subject.subjectName} — exam score`);
    }
  }

  const d = input.details;
  if (!d.conduct || d.conduct.trim() === "") missing.push("Conduct");
  if (!d.attitude || d.attitude.trim() === "") missing.push("Attitude");
  if (!d.interest || d.interest.trim() === "") missing.push("Interest");
  if (!d.teacherRemarks || d.teacherRemarks.trim() === "") {
    missing.push("Class teacher remarks");
  }
  if (!d.promotionDecision || d.promotionDecision.trim() === "") {
    missing.push("Promotion decision");
  }
  if (!d.nextTermBegins || d.nextTermBegins.trim() === "") {
    missing.push("Next term begins");
  }

  return missing;
}
