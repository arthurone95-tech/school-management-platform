/**
 * Shared view types for class attendance (docs/DECISIONS.md D-030).
 *
 * Isomorphic (no database imports) so the server operations and the browser
 * client speak the same shapes, as in the Phase 3 administration areas.
 *
 * Least privilege note: a teacher sees the classes they are assigned to and
 * their own subjects within them. No learner personal data other than the
 * learner's id, registration number, name and gender (needed to mark and
 * organize a register) is exposed anywhere in these types.
 */

export type AttendanceStatus = "present" | "absent" | "late" | "excused";

export type LearnerGender = "male" | "female" | "other" | null;

/** The non-school kinds the calendar can hold (docs/DECISIONS.md D-039). */
export type NonSchoolKind = "holiday" | "midterm";

export interface AttendanceClassOption {
  readonly id: string;
  readonly name: string;
  readonly isActive: boolean;
  readonly gesLevel?: string | null;
}

export interface AttendanceSubjectOption {
  readonly id: string;
  readonly name: string;
  readonly code: string | null;
}

export interface AttendanceTermOption {
  readonly id: string;
  readonly name: string;
  readonly academicYearName: string;
  readonly startsOn: string;
  readonly endsOn: string;
  readonly status: string;
  readonly isCurrent: boolean;
}

export interface AttendanceSessionSummary {
  readonly id: string;
  readonly classId: string;
  readonly className: string;
  readonly subjectId: string | null;
  readonly subjectName: string | null;
  readonly termId: string | null;
  readonly termName: string | null;
  readonly sessionDate: string;
  readonly notes: string | null;
  readonly recordedCount: number;
  /** False when the caller may no longer correct it (a teacher's session older than today). */
  readonly isCorrectable: boolean;
}

export interface AttendanceRosterEntry {
  readonly learnerId: string;
  readonly registrationNumber: string;
  readonly fullName: string;
  readonly gender?: LearnerGender;
  /** Null until the register is submitted for this learner. */
  readonly status: AttendanceStatus | null;
  readonly note: string | null;
}

export interface AttendanceSessionDetail {
  readonly session: AttendanceSessionSummary;
  readonly roster: readonly AttendanceRosterEntry[];
}

/** One weekday column of a register week. */
export interface AttendanceWeekDay {
  readonly date: string;
  readonly weekdayLabel: string;
  readonly isNonSchool: boolean;
  readonly nonSchoolKind: NonSchoolKind | null;
  /** "Holiday" or "Midterm" when the day is closed. */
  readonly nonSchoolLabel: string | null;
  /** The calendar event's own title, shown as a hint. */
  readonly nonSchoolTitle: string | null;
  readonly isFuture: boolean;
  /** The register session for this class/day, once one has been opened. */
  readonly sessionId: string | null;
  /** How many attendance records the session holds; 0 means never saved. */
  readonly recordedCount: number;
  readonly presentBoys: number;
  readonly presentGirls: number;
  /** Learners whose gender is "other" or missing. Normally zero. */
  readonly presentOther: number;
  readonly presentTotal: number;
}

/**
 * A school week of one class's register. `timesOpen` is school-wide and
 * cumulative from the start of the term, excluding non-school days.
 */
export interface AttendanceWeek {
  readonly classId: string;
  readonly className: string;
  readonly termId: string | null;
  readonly termName: string | null;
  readonly termStartsOn: string | null;
  readonly termEndsOn: string | null;
  readonly weekStart: string;
  readonly weekEnd: string;
  readonly today: string;
  readonly days: readonly AttendanceWeekDay[];
  readonly timesOpen: number;
}

export interface AttendanceStatusCount {
  readonly status: AttendanceStatus;
  readonly count: number;
}

export interface AttendanceLearnerRow {
  readonly learnerId: string;
  readonly registrationNumber: string;
  readonly fullName: string;
  readonly present: number;
  readonly absent: number;
  readonly late: number;
  readonly excused: number;
  readonly sessionsRecorded: number;
}

export interface AttendanceClassReport {
  readonly classId: string;
  readonly className: string;
  readonly from: string;
  readonly to: string;
  readonly sessionCount: number;
  readonly totals: readonly AttendanceStatusCount[];
  readonly learners: readonly AttendanceLearnerRow[];
}

/** One weekday column of the administrator's read-only attendance matrix. */
export interface AttendanceMatrixDay {
  readonly date: string;
  readonly weekdayLabel: string;
  readonly isNonSchool: boolean;
  readonly nonSchoolLabel: string | null;
}

export interface AttendanceMatrixLearner {
  readonly learnerId: string;
  readonly registrationNumber: string;
  readonly fullName: string;
  /** Keyed by YYYY-MM-DD. Null means no register or no record for that day. */
  readonly statusByDate: Readonly<Record<string, AttendanceStatus | null>>;
}

/**
 * Read-only weekly attendance sheet for school owners and administrators:
 * learners as rows, Monday–Friday as columns.
 */
export interface AttendanceMatrix {
  readonly classId: string;
  readonly className: string;
  readonly weekStart: string;
  readonly weekEnd: string;
  readonly days: readonly AttendanceMatrixDay[];
  readonly learners: readonly AttendanceMatrixLearner[];
}
