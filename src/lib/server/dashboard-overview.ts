import "server-only";

import { utcToday } from "@/lib/dates";
import type {
  DashboardOverview,
  OverviewClassCount,
  OverviewExam,
  OverviewNotice,
  OverviewNoticeCategory,
  OverviewNoticeGroup,
  OverviewNotices,
} from "@/lib/staff/dashboard-overview";
import type { createSupabaseServerClient } from "@/lib/supabase/server";

import { listExamSchedules } from "./academics-exams";

type ServerClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;

const NOTICE_PREVIEW_LIMIT = 3;

// The dashboard only needs the fields shown in a compact preview row. Audience
// targeting class names are resolved on the Notice Board itself, not here.
const NOTICE_COLUMNS =
  "id, category, title, priority, published_on, starts_on, ends_on, venue, audience";

interface NoticeRow {
  readonly id: string;
  readonly category: string;
  readonly title: string;
  readonly priority: string;
  readonly published_on: string;
  readonly starts_on: string | null;
  readonly ends_on: string | null;
  readonly venue: string | null;
  readonly audience: string;
}

const PRIORITY_RANK: Readonly<Record<string, number>> = {
  urgent: 0,
  important: 1,
  normal: 2,
};

function toOverviewNotice(row: NoticeRow): OverviewNotice {
  return {
    id: row.id,
    title: row.title,
    category: row.category as OverviewNoticeCategory,
    priority:
      row.priority === "urgent" || row.priority === "important"
        ? row.priority
        : "normal",
    publishedOn: row.published_on,
    startsOn: row.starts_on,
    endsOn: row.ends_on,
    venue: row.venue,
    audience: row.audience,
  };
}

function toNoticeGroup(result: {
  readonly data: unknown;
  readonly count: number | null;
}): OverviewNoticeGroup {
  const rows = (result.data as NoticeRow[] | null) ?? [];
  return {
    items: rows.map(toOverviewNotice),
    total: result.count ?? rows.length,
  };
}

/**
 * Whole-school figures for the administrator home screen.
 *
 * Every query is scoped to the school resolved from the signed-in user's
 * membership and runs on that user's session client. RLS applies the same
 * permission checks as the existing learner, class, academic and notice
 * screens, so this loader cannot be pointed at another school or used by a
 * teacher. It returns counts and labels only — no learner personal records.
 */
export async function loadDashboardOverview(
  supabase: ServerClient,
  schoolId: string,
): Promise<DashboardOverview> {
  const today = utcToday();

  const [
    learnerResult,
    classResult,
    placementResult,
    exams,
    eventsResult,
    announcementsResult,
    newsResult,
    attendanceResult,
    frameworkResult,
  ] = await Promise.all([
    supabase
      .from("learners")
      .select("id, gender, status")
      .eq("school_id", schoolId),
    supabase
      .from("classes")
      .select("id, name, is_active")
      .eq("school_id", schoolId)
      .order("name"),
    supabase
      .from("learner_class_placements")
      .select("class_id, learner_id")
      .eq("school_id", schoolId)
      .is("ended_at", null),
    listExamSchedules(supabase, schoolId, null),
    // Events are Notice Board items with a date, venue and audience. Ongoing
    // events (started, not yet ended) lead, then the nearest upcoming date.
    supabase
      .from("notices")
      .select(NOTICE_COLUMNS, { count: "exact" })
      .eq("school_id", schoolId)
      .eq("category", "event")
      .eq("status", "published")
      .or(`starts_on.gte.${today},ends_on.gte.${today}`)
      .order("starts_on", { ascending: true })
      .limit(NOTICE_PREVIEW_LIMIT),
    // Announcements are read newest first, then urgent/important are pulled to
    // the front in memory. The cap keeps the dashboard query light while still
    // spanning far more than the three rows shown.
    supabase
      .from("notices")
      .select(NOTICE_COLUMNS, { count: "exact" })
      .eq("school_id", schoolId)
      .eq("category", "announcement")
      .eq("status", "published")
      .order("published_on", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(50),
    supabase
      .from("notices")
      .select(NOTICE_COLUMNS, { count: "exact" })
      .eq("school_id", schoolId)
      .eq("category", "news")
      .eq("status", "published")
      .order("published_on", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(NOTICE_PREVIEW_LIMIT),
    supabase
      .from("attendance_sessions")
      .select("class_id")
      .eq("school_id", schoolId)
      .eq("session_date", today),
    // The setup prompt is driven by an explicit choice, not by the safe GES
    // default stored in `assessment_mode`.
    supabase
      .from("schools")
      .select("assessment_mode_selected_at, custom_assessment_allowed")
      .eq("id", schoolId)
      .maybeSingle<{
        assessment_mode_selected_at: string | null;
        custom_assessment_allowed?: boolean | null;
      }>(),
  ]);

  const learnerRows = learnerResult.error
    ? null
    : (learnerResult.data as
        { id: string; gender: string; status: string }[] | null);
  const classRows = classResult.error
    ? null
    : (classResult.data as
        { id: string; name: string; is_active: boolean }[] | null);
  const placementRows = placementResult.error
    ? null
    : (placementResult.data as
        { class_id: string; learner_id: string }[] | null);

  let maleLearners = 0;
  let femaleLearners = 0;
  let otherLearners = 0;
  let activeLearners = 0;
  let inactiveLearners = 0;
  for (const learner of learnerRows ?? []) {
    if (learner.gender === "male") {
      maleLearners += 1;
    } else if (learner.gender === "female") {
      femaleLearners += 1;
    } else {
      otherLearners += 1;
    }
    if (learner.status === "active") {
      activeLearners += 1;
    } else {
      inactiveLearners += 1;
    }
  }

  const placementCounts = new Map<string, number>();
  const placedLearnerIds = new Set<string>();
  for (const placement of placementRows ?? []) {
    placementCounts.set(
      placement.class_id,
      (placementCounts.get(placement.class_id) ?? 0) + 1,
    );
    placedLearnerIds.add(placement.learner_id);
  }
  const unplacedLearners = (learnerRows ?? []).filter(
    (learner) =>
      learner.status === "active" && !placedLearnerIds.has(learner.id),
  ).length;
  const enrolmentByClass: OverviewClassCount[] = (classRows ?? []).map(
    (klass) => ({
      classId: klass.id,
      className: klass.name,
      count: placementCounts.get(klass.id) ?? 0,
    }),
  );

  // Attendance readiness: how many active classes already have a register for
  // today. A class may have several sessions (one per subject), so count the
  // distinct class rather than the rows.
  const activeClassIds = new Set(
    (classRows ?? [])
      .filter((klass) => klass.is_active)
      .map((klass) => klass.id),
  );
  const attendanceRows = attendanceResult.error
    ? null
    : (attendanceResult.data as { class_id: string }[] | null);
  const classesTaken = new Set(
    (attendanceRows ?? [])
      .map((row) => row.class_id)
      .filter((classId) => activeClassIds.has(classId)),
  ).size;

  const announcements = toNoticeGroup(announcementsResult);
  const notices: OverviewNotices = {
    events: toNoticeGroup(eventsResult),
    announcements: {
      total: announcements.total,
      items: [...announcements.items]
        .sort(
          (a, b) =>
            (PRIORITY_RANK[a.priority] ?? 2) - (PRIORITY_RANK[b.priority] ?? 2),
        )
        .slice(0, NOTICE_PREVIEW_LIMIT),
    },
    news: toNoticeGroup(newsResult),
  };

  const upcomingExams: OverviewExam[] = (exams ?? [])
    .filter((exam) => exam.endsOn >= today)
    .map((exam) => ({
      id: exam.id,
      name: exam.name,
      startsOn: exam.startsOn,
      endsOn: exam.endsOn,
      status: exam.status,
    }));

  // A school that the platform owner has not allowed to use custom assessment
  // is already fixed to GES, so the setup prompt must not ask it to choose a
  // framework it cannot select.
  const gradingConfigured =
    frameworkResult.error === null &&
    (frameworkResult.data?.custom_assessment_allowed !== true ||
      frameworkResult.data?.assessment_mode_selected_at != null);

  return {
    maleLearners,
    femaleLearners,
    otherLearners,
    activeLearners,
    inactiveLearners,
    unplacedLearners,
    enrolmentByClass,
    notices,
    attendance: {
      classesTaken,
      totalClasses: activeClassIds.size,
    },
    upcomingExams,
    gradingConfigured,
    incomplete:
      learnerResult.error !== null ||
      classResult.error !== null ||
      placementResult.error !== null ||
      exams === null ||
      eventsResult.error !== null ||
      announcementsResult.error !== null ||
      newsResult.error !== null ||
      attendanceResult.error !== null ||
      frameworkResult.error !== null,
  };
}
