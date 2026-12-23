import "server-only";

import { redirect } from "next/navigation";
import { connection } from "next/server";

import { getAssessmentMode } from "@/lib/server/assessment-mode";
import { loadStaffContext } from "@/lib/server/staff-context";
import { createSupabaseServerClient } from "@/lib/supabase/server";

import { ResultsShell } from "./results-shell";

/**
 * Session-gated half of the results page (D-031).
 *
 * Same gate as the other dashboard pages: it reads the request cookies, so it
 * renders inside the page's `<Suspense>` boundary. A user-experience gate only —
 * the API routes repeat the identity, school and permission checks, and the
 * `can_access_class` policy is the boundary that actually holds.
 *
 * Three capabilities, shown according to what the gate established:
 *
 *   * `assessment.read` — see a class's assessments.
 *   * `assessment.manage` — set an assessment up and retire it.
 *   * `result.record` — record and correct marks.
 *   * `report.read` — the administrator-only whole-class summary.
 */
export async function ResultsGate({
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

  const [
    canReadAssessments,
    canManageAssessments,
    canRecordResults,
    canReadReport,
    canExportReport,
    canApplyPromotions,
  ] = await Promise.all([
    context.hasPermission("assessment.read"),
    context.hasPermission("assessment.manage"),
    context.hasPermission("result.record"),
    context.hasPermission("report.read"),
    context.hasPermission("report.export"),
    context.hasPermission("promotion.apply"),
  ]);

  if (!canReadAssessments && !canReadReport) {
    redirect("/dashboard");
  }

  const assessmentMode = await getAssessmentMode(supabase, context.schoolId);
  if (!assessmentMode) {
    redirect("/dashboard");
  }

  return (
    <ResultsShell
      assessmentMode={assessmentMode}
      email={context.email}
      role={context.role}
      schoolName={context.schoolName}
      canReadAssessments={canReadAssessments}
      canManageAssessments={canManageAssessments}
      canRecordResults={canRecordResults}
      canReadReport={canReadReport}
      canExportReport={canExportReport}
      canApplyPromotions={canApplyPromotions}
      initialClassId={initialClassId}
      initialTermId={initialTermId}
      initialLearnerId={initialLearnerId}
    />
  );
}
