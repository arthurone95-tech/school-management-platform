import "server-only";

import { redirect } from "next/navigation";
import { connection } from "next/server";

import { IMPORTANT_AUDIT_TABLES } from "@/lib/audit/important";
import { utcDaysAgo, utcToday } from "@/lib/dates";
import { listAssessments } from "@/lib/server/academics";
import {
  listAttendanceClasses,
  listClassSubjects,
} from "@/lib/server/attendance";
import { getAssessmentMode } from "@/lib/server/assessment-mode";
import { loadDashboardOverview } from "@/lib/server/dashboard-overview";
import { loadStaffContext } from "@/lib/server/staff-context";
import { createSupabaseServerClient } from "@/lib/supabase/server";

import { DashboardClient, type DashboardMetrics } from "./dashboard-client";
import {
  TeacherDashboard,
  type TeacherAssessmentSummary,
  type TeacherDashboardData,
  type TeacherSubjectSummary,
} from "./teacher-dashboard";

type ServerClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;

/**
 * Loads only what a teacher is allowed to see.
 *
 * All three helpers run on the caller's own session client. Class and subject
 * discovery goes through the gated `accessible_classes` / `class_subjects`
 * functions because a teacher deliberately has no `class.read` or `subject.read`
 * (D-030); assessments are additionally limited by RLS through
 * `can_access_class`. Attendance is loaded by its own sidebar tab, not here.
 * Nothing here reads the whole-school counts used by the administrator home
 * screen, and no learner personal data is fetched.
 */
async function loadTeacherData(
  supabase: ServerClient,
  schoolId: string,
  teacherId: string,
): Promise<TeacherDashboardData> {
  const today = utcToday();
  const [classes, assessments, mode, schemeResult, todaySessionsResult] =
    await Promise.all([
      listAttendanceClasses(supabase, schoolId),
      listAssessments({
        supabase,
        schoolId,
        classId: null,
        includeInactive: false,
        framework: "custom",
      }),
      getAssessmentMode(supabase, schoolId),
      supabase
        .from("scheme_strands")
        .select("completed, class_id")
        .eq("school_id", schoolId)
        .eq("teacher_id", teacherId),
      supabase
        .from("attendance_sessions")
        .select("id, class_id, subject_id")
        .eq("school_id", schoolId)
        .eq("session_date", today),
    ]);

  const subjectLists = await Promise.all(
    (classes ?? []).map((klass) =>
      listClassSubjects(supabase, schoolId, klass.id),
    ),
  );

  const subjects = new Map<string, TeacherSubjectSummary>();
  for (const list of subjectLists) {
    for (const subject of list ?? []) {
      if (!subjects.has(subject.id)) {
        subjects.set(subject.id, {
          id: subject.id,
          name: subject.name,
          code: subject.code,
        });
      }
    }
  }

  const assessmentSummaries: TeacherAssessmentSummary[] = (assessments ?? [])
    .slice(0, 5)
    .map((assessment) => ({
      id: assessment.id,
      name: assessment.name,
      className: assessment.className,
      subjectName: assessment.subjectName,
      assessedOn: assessment.assessedOn,
      markedCount: assessment.markedCount,
      learnerCount: assessment.learnerCount,
      pendingCount: Math.max(
        0,
        assessment.learnerCount - assessment.markedCount,
      ),
      isActive: assessment.isActive,
    }));

  const schemeRows = (schemeResult.data ?? []) as Array<{
    completed: boolean;
    class_id: string;
  }>;
  const completedTopics = schemeRows.filter((row) => row.completed).length;
  const schemeClassCount = new Set(schemeRows.map((row) => row.class_id)).size;

  const activeClassIds = new Set(
    (classes ?? []).filter((klass) => klass.isActive).map((klass) => klass.id),
  );
  const todaySessionRows = (todaySessionsResult.data ?? []) as Array<{
    id: string;
    class_id: string;
    subject_id: string | null;
  }>;
  const todaySessions = todaySessionRows.filter((row) =>
    activeClassIds.has(row.class_id),
  );

  // Pick one representative session per class (prefer whole-class) to avoid
  // double-counting when a class has subject-specific sessions.
  const representativeSessionByClass = new Map<string, string>();
  for (const row of todaySessions) {
    const existing = representativeSessionByClass.get(row.class_id);
    if (!existing) {
      representativeSessionByClass.set(row.class_id, row.id);
      continue;
    }
    // Prefer a whole-class session (subject_id is null).
    const existingRow = todaySessions.find((s) => s.id === existing);
    if (existingRow?.subject_id && !row.subject_id) {
      representativeSessionByClass.set(row.class_id, row.id);
    }
  }

  const markedClassesToday = representativeSessionByClass.size;
  const totalActiveClasses = activeClassIds.size;
  const unmarkedClassesToday = Math.max(
    0,
    totalActiveClasses - markedClassesToday,
  );

  let markedPresentToday = 0;
  let markedAbsentToday = 0;
  const attendanceSessionIds = [...representativeSessionByClass.values()];
  let attendanceLoadFailed = Boolean(todaySessionsResult.error);
  if (attendanceSessionIds.length > 0) {
    const { data: recordRows, error: recordError } = await supabase
      .from("attendance_records")
      .select("session_id, status")
      .eq("school_id", schoolId)
      .in("session_id", attendanceSessionIds);
    attendanceLoadFailed = attendanceLoadFailed || Boolean(recordError);
    for (const row of (recordRows ?? []) as Array<{
      session_id: string;
      status: string;
    }>) {
      if (row.status === "present" || row.status === "late") {
        markedPresentToday += 1;
      } else if (row.status === "absent" || row.status === "excused") {
        markedAbsentToday += 1;
      }
    }
  }

  const incomplete =
    classes === null ||
    assessments === null ||
    mode === null ||
    subjectLists.some((list) => list === null) ||
    Boolean(schemeResult.error) ||
    attendanceLoadFailed;

  return {
    classes: (classes ?? []).map((klass) => ({
      id: klass.id,
      name: klass.name,
      gesLevel: klass.gesLevel ?? null,
      isActive: klass.isActive,
    })),
    subjects: [...subjects.values()].sort((a, b) =>
      a.name.localeCompare(b.name),
    ),
    assessments: assessmentSummaries,
    scheme: {
      completed: completedTopics,
      uncompleted: schemeRows.length - completedTopics,
      classCount: schemeClassCount,
    },
    attendance: {
      markedClasses: markedClassesToday,
      totalClasses: totalActiveClasses,
      unmarkedClasses: unmarkedClassesToday,
      present: markedPresentToday,
      notPresent: markedAbsentToday,
    },
    assessmentMode: mode,
    // A teacher has no `academic.read`, so the academic-year table is not a
    // permitted source for a term label here. The screen uses a neutral
    // description instead of showing a guessed term.
    activeTerm: null,
    loadError: incomplete
      ? "Some dashboard information could not be loaded."
      : null,
  };
}

export async function DashboardGate() {
  await connection();

  const supabase = await createSupabaseServerClient();
  const context = await loadStaffContext(supabase);
  if (!context) {
    redirect("/sign-in");
  }

  const schoolId = context.schoolId;

  if (context.role === "teacher") {
    return (
      <TeacherDashboard
        schoolName={context.schoolName}
        data={await loadTeacherData(supabase, schoolId, context.userId)}
      />
    );
  }

  const [
    { count: totalStudents },
    { count: totalTeachers },
    { count: totalClasses },
    { data: currentTermRows },
  ] = await Promise.all([
    supabase
      .from("learners")
      .select("id", { count: "exact", head: true })
      .eq("school_id", schoolId),
    supabase
      .from("school_members")
      .select("id", { count: "exact", head: true })
      .eq("school_id", schoolId)
      .eq("role", "teacher")
      .eq("status", "active"),
    supabase
      .from("classes")
      .select("id", { count: "exact", head: true })
      .eq("school_id", schoolId)
      .eq("is_active", true),
    // The dashboard shows the term the administrator actually activated, not
    // whichever term happens to contain today's date.
    supabase
      .from("terms")
      .select("name, academic_years ( name )")
      .eq("school_id", schoolId)
      .eq("is_current", true)
      .order("starts_on", { ascending: true })
      .limit(1),
  ]);

  const currentTerm = currentTermRows?.[0] ?? null;
  const activeTerm = currentTerm ? (currentTerm.name as string) : null;
  const activeTermYear = currentTerm
    ? ((currentTerm.academic_years as { name: string }[] | null)?.[0]?.name ??
      null)
    : null;

  const sevenDaysAgo = utcDaysAgo(7);
  const { count: recentActivityCount } = await supabase
    .from("audit_events")
    .select("id", { count: "exact", head: true })
    .eq("school_id", schoolId)
    // Setup done by the system (the owner account and default grade bands at
    // signup) has no signed-in actor and is not school activity.
    .not("actor_user_id", "is", null)
    // Routine attendance marks and individual results are recorded but are not
    // "recent activity" an administrator needs to review on the home screen.
    .in("target_table", [...IMPORTANT_AUDIT_TABLES])
    .gte("created_at", sevenDaysAgo);

  const metrics: DashboardMetrics = {
    totalStudents: totalStudents ?? 0,
    totalTeachers: totalTeachers ?? 0,
    totalClasses: totalClasses ?? 0,
    activeTerm,
    activeTermYear,
    recentActivityCount: recentActivityCount ?? 0,
  };

  const overview = await loadDashboardOverview(supabase, schoolId);

  return (
    <DashboardClient
      schoolName={context.schoolName}
      metrics={metrics}
      overview={overview}
    />
  );
}
