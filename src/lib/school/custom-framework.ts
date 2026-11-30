/**
 * Validation and snapshot helpers for the custom assessment framework.
 * Pure and isomorphic so the setup page, the activation endpoint and tests
 * can share the same rules.
 */

export interface CustomComponentConfig {
  readonly id: string;
  readonly name: string;
  readonly maxScore: number;
  readonly weight: number;
  readonly sortOrder: number;
  readonly description?: string | null;
}

export interface CustomBandConfig {
  readonly min: number;
  readonly label: string;
  readonly remark: string;
  readonly isPassing: boolean;
}

export interface CustomClassSubjectConfig {
  readonly classId: string;
  readonly subjectId: string;
  readonly isCompulsory: boolean;
}

export interface CustomReportOptions {
  readonly showClassPosition: boolean;
  readonly showSubjectPositions: boolean;
  readonly showRemarks: boolean;
  readonly showAttendance: boolean;
  readonly showFees: boolean;
  readonly showTeacherPhone: boolean;
  readonly teacherSignatureLabel: string;
  readonly headTeacherSignatureLabel: string;
}

export interface CustomFrameworkConfig {
  readonly components: readonly CustomComponentConfig[];
  readonly bands: readonly CustomBandConfig[];
  readonly classSubjects: readonly CustomClassSubjectConfig[];
  readonly reportOptions: CustomReportOptions;
  readonly subjectIds: readonly string[];
}

export const DEFAULT_REPORT_OPTIONS: CustomReportOptions = {
  showClassPosition: true,
  showSubjectPositions: true,
  showRemarks: true,
  showAttendance: true,
  showFees: true,
  showTeacherPhone: false,
  teacherSignatureLabel: "Class Teacher",
  headTeacherSignatureLabel: "Head Teacher",
};

export function weightsTotal(
  components: readonly CustomComponentConfig[],
): number {
  return Math.round(components.reduce((sum, c) => sum + c.weight, 0) * 100) / 100;
}

export function validateWeights(
  components: readonly CustomComponentConfig[],
): string | null {
  if (components.length === 0) {
    return "Add at least one score component.";
  }
  for (const component of components) {
    if (!Number.isFinite(component.maxScore) || component.maxScore <= 0) {
      return `${component.name} needs a maximum score greater than zero.`;
    }
    if (!Number.isFinite(component.weight) || component.weight < 0) {
      return `${component.name} needs a valid weight.`;
    }
  }
  const total = weightsTotal(components);
  if (Math.abs(total - 100) > 0.01) {
    return `Component weights must add up to 100% (currently ${total}%).`;
  }
  return null;
}

export function validateBands(
  bands: readonly CustomBandConfig[],
): string | null {
  if (bands.length === 0) {
    return "Add at least one grading band.";
  }
  const sorted = [...bands].sort((a, b) => a.min - b.min);
  if (sorted[0]!.min !== 0) {
    return "Grading bands must start at 0%.";
  }
  let previous = -1;
  for (const band of sorted) {
    if (!Number.isFinite(band.min) || band.min < 0 || band.min > 100) {
      return "Grading band lower bounds must be between 0 and 100%.";
    }
    if (band.min <= previous) {
      return "Grading bands overlap or have the same lower bound.";
    }
    previous = band.min;
  }
  if (previous < 100 && previous !== sorted[sorted.length - 1]!.min) {
    return "Grading bands must reach 100%.";
  }
  return null;
}

export function validateClassSubjects(
  config: CustomFrameworkConfig,
  activeClassIds: readonly string[],
): string | null {
  if (activeClassIds.length === 0) {
    return "Create at least one active class.";
  }
  for (const classId of activeClassIds) {
    if (!config.classSubjects.some((entry) => entry.classId === classId)) {
      return "Every active class needs at least one subject.";
    }
  }
  return null;
}

export function makeSnapshot(
  config: CustomFrameworkConfig,
  version: number,
): CustomFrameworkConfig & { readonly version: number } {
  return {
    version,
    components: config.components.map((component) => ({ ...component })),
    bands: config.bands.map((band) => ({ ...band })),
    classSubjects: config.classSubjects.map((entry) => ({ ...entry })),
    reportOptions: { ...config.reportOptions },
    subjectIds: [...config.subjectIds],
  };
}
