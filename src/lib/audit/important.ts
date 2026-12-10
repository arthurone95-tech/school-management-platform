/**
 * Which audit tables count as administrative history.
 *
 * The audit trail itself is append-only and complete: this list only decides
 * what the History screen and the dashboard's "Recent activity" summary show
 * by default. Routine, high-volume rows (attendance marks, individual
 * assessment results, lesson-plan strands) are still recorded and remain
 * available through the "All activity" view, but they would drown out the
 * changes an administrator actually needs to review.
 */
export const IMPORTANT_AUDIT_TABLES = [
  "academic_events",
  "academic_years",
  "classes",
  "exam_schedules",
  "exam_timetable_slots",
  "grade_bands",
  "learner_class_placements",
  "learners",
  "notices",
  "report_cards",
  "school_members",
  "staff_assignments",
  "staff_invitations",
  "subjects",
  "terms",
] as const;

export type AuditScope = "important" | "all";

export function parseAuditScope(value: string | null): AuditScope {
  return value === "all" ? "all" : "important";
}

export function isImportantAuditTable(table: string): boolean {
  return (IMPORTANT_AUDIT_TABLES as readonly string[]).includes(table);
}
