import "server-only";

import { redirect } from "next/navigation";
import { connection } from "next/server";

import { getAssessmentMode } from "@/lib/server/assessment-mode";
import { loadStaffContext } from "@/lib/server/staff-context";
import { createSupabaseServerClient } from "@/lib/supabase/server";

import { LearnerWorkspace } from "./learner-workspace";

/**
 * Teacher-only gate for the dedicated per-learner report workspace.
 *
 * The page checks the session, the `result.record` permission and the assigned
 * class teacher relationship before rendering. All save and submit APIs repeat
 * those checks, and the database policies remain the authoritative boundary.
 */
export async function LearnerGate({
  searchParams,
}: {
  readonly searchParams: Promise<{
    [key: string]: string | string[] | undefined;
  }>;
}) {
  await connection();

  const supabase = await createSupabaseServerClient();
  const context = await loadStaffContext(supabase);
  if (!context) {
    redirect("/sign-in");
  }

  const params = await searchParams;
  const first = (value: string | string[] | undefined): string | undefined =>
    typeof value === "string" && value.length > 0 ? value : undefined;
  const initialClassId = first(params.class);
  const initialTermId = first(params.term);
  const initialLearnerId = first(params.learner);

  const canRecord = await context.hasPermission("result.record");
  if (!canRecord || context.role === "school_administrator") {
    redirect("/dashboard/results");
  }
  if (!initialLearnerId) {
    redirect("/dashboard/results");
  }
  if (initialClassId) {
    const { data: assigned } = await supabase.rpc("is_assigned_class_teacher", {
      target_school_id: context.schoolId,
      target_class_id: initialClassId,
    });
    if (assigned !== true) {
      redirect("/dashboard/results");
    }
  }

  const assessmentMode = await getAssessmentMode(supabase, context.schoolId);
  if (!assessmentMode) {
    redirect("/dashboard");
  }

  return (
    <LearnerWorkspace
      assessmentMode={assessmentMode}
      schoolName={context.schoolName}
      initialClassId={initialClassId}
      initialTermId={initialTermId}
      initialLearnerId={initialLearnerId}
    />
  );
}
