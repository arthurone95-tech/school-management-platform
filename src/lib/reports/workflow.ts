/**
 * Report card submission and review states shared by the teacher and
 * administrator views.
 *
 * Database `report_cards.status` values:
 *   draft     -> in_progress
 *   pending   -> pending
 *   confirmed -> approved (published to the student portal and promotions)
 *   declined  -> declined
 */

export type ReportWorkflowStatus =
  | "in_progress"
  | "pending"
  | "approved"
  | "declined";

export interface ReportWorkflowInfo {
  readonly status: ReportWorkflowStatus;
  readonly submissionCount: number;
  readonly declinedReason: string | null;
  readonly submittedAt: string | null;
  readonly declinedAt: string | null;
  readonly confirmedAt: string | null;
}

export interface ReportWorkflowRow {
  readonly [key: string]: unknown;
  readonly status?: string | null;
  readonly submission_count?: number | null;
  readonly declined_reason?: string | null;
  readonly submitted_at?: string | null;
  readonly declined_at?: string | null;
  readonly confirmed_at?: string | null;
}

export const EMPTY_REPORT_WORKFLOW: ReportWorkflowInfo = {
  status: "in_progress",
  submissionCount: 0,
  declinedReason: null,
  submittedAt: null,
  declinedAt: null,
  confirmedAt: null,
};

export function reportWorkflowFromRow(
  row: ReportWorkflowRow | null | undefined,
): ReportWorkflowInfo {
  if (!row) return EMPTY_REPORT_WORKFLOW;
  const status: ReportWorkflowStatus =
    row.status === "pending"
      ? "pending"
      : row.status === "confirmed"
        ? "approved"
        : row.status === "declined"
          ? "declined"
          : "in_progress";
  return {
    status,
    submissionCount:
      typeof row.submission_count === "number" ? row.submission_count : 0,
    declinedReason: row.declined_reason ?? null,
    submittedAt: row.submitted_at ?? null,
    declinedAt: row.declined_at ?? null,
    confirmedAt: row.confirmed_at ?? null,
  };
}

const WORD_ORDINALS: Record<number, string> = {
  2: "Second submission",
  3: "Third submission",
  4: "Fourth submission",
  5: "Fifth submission",
};

/** Returns a visible resubmission marker from the second submission onward. */
export function submissionCountLabel(count: number): string | null {
  if (count < 2) return null;
  return WORD_ORDINALS[count] ?? `${count}th submission`;
}

export function reportStatusLabel(status: ReportWorkflowStatus): string {
  switch (status) {
    case "in_progress":
      return "In progress";
    case "pending":
      return "Pending";
    case "approved":
      return "Approved";
    case "declined":
      return "Declined";
  }
}

export function reportStatusBadgeClass(status: ReportWorkflowStatus): string {
  switch (status) {
    case "in_progress":
      return "badge badge--neutral";
    case "pending":
      return "badge badge--pending";
    case "approved":
      return "badge badge--accepted";
    case "declined":
      return "badge badge--revoked";
  }
}
