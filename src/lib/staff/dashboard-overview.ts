/**
 * Read-only shapes for the administrator school overview.
 *
 * Kept separate from the server loader so both the gate and the dashboard UI
 * can import the types without pulling server-only code into the client bundle.
 * Every figure is derived from the caller's own school on a permission-gated
 * session; the UI never chooses a school.
 */

export interface OverviewClassCount {
  readonly classId: string;
  readonly className: string;
  readonly count: number;
}

export interface OverviewExam {
  readonly id: string;
  readonly name: string;
  readonly startsOn: string;
  readonly endsOn: string;
  readonly status: string;
}

export type OverviewNoticeCategory = "event" | "announcement" | "news";

export interface OverviewNotice {
  readonly id: string;
  readonly title: string;
  readonly category: OverviewNoticeCategory;
  readonly priority: "normal" | "important" | "urgent";
  readonly publishedOn: string;
  readonly startsOn: string | null;
  readonly endsOn: string | null;
  readonly venue: string | null;
  readonly audience: string;
}

/**
 * A compact preview for one Notice Board category. `total` counts every
 * published item in that category, not just the rows carried in `items`, so the
 * dashboard can show "+N more" without loading the whole board.
 */
export interface OverviewNoticeGroup {
  readonly items: readonly OverviewNotice[];
  readonly total: number;
}

export interface OverviewNotices {
  readonly events: OverviewNoticeGroup;
  readonly announcements: OverviewNoticeGroup;
  readonly news: OverviewNoticeGroup;
}

export interface OverviewAttendance {
  /** Active classes with at least one register taken today. */
  readonly classesTaken: number;
  /** Active classes that could have had a register taken today. */
  readonly totalClasses: number;
}

export interface DashboardOverview {
  readonly maleLearners: number;
  readonly femaleLearners: number;
  readonly otherLearners: number;
  readonly activeLearners: number;
  readonly inactiveLearners: number;
  /** Active learners without a current class placement. */
  readonly unplacedLearners: number;
  readonly enrolmentByClass: readonly OverviewClassCount[];
  readonly notices: OverviewNotices;
  readonly attendance: OverviewAttendance;
  readonly upcomingExams: readonly OverviewExam[];
  /** True once an administrator explicitly chose a grading framework. */
  readonly gradingConfigured: boolean;
  readonly incomplete: boolean;
}
