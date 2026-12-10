import { describe, expect, it } from "vitest";

import {
  IMPORTANT_AUDIT_TABLES,
  isImportantAuditTable,
  parseAuditScope,
} from "./important";

describe("audit scope", () => {
  it("defaults to the important view and accepts an explicit all view", () => {
    expect(parseAuditScope(null)).toBe("important");
    expect(parseAuditScope("important")).toBe("important");
    expect(parseAuditScope("all")).toBe("all");
    expect(parseAuditScope("something-else")).toBe("important");
  });

  it("keeps administrative tables and drops routine high-volume ones", () => {
    expect(isImportantAuditTable("learners")).toBe(true);
    expect(isImportantAuditTable("exam_timetable_slots")).toBe(true);
    expect(isImportantAuditTable("staff_invitations")).toBe(true);
    expect(isImportantAuditTable("report_cards")).toBe(true);
    expect(isImportantAuditTable("attendance_records")).toBe(false);
    expect(isImportantAuditTable("assessment_results")).toBe(false);
    expect(IMPORTANT_AUDIT_TABLES).not.toContain("attendance_sessions");
  });
});
