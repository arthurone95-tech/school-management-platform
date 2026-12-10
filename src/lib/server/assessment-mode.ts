import "server-only";

import type { AssessmentMode } from "@/lib/school/assessment-mode";
import { isAssessmentMode } from "@/lib/school/assessment-mode";
import type { createSupabaseServerClient } from "@/lib/supabase/server";

type ServerClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;

export interface AssessmentModeState {
  /** The framework currently used for results, including the safe default. */
  readonly mode: AssessmentMode;
  /** True only after an administrator explicitly chose a framework. */
  readonly configured: boolean;
}

/**
 * Reads the active assessment framework and whether an administrator has
 * explicitly chosen one. The `schools_select_members` policy limits the row to
 * a school the caller belongs to, so this cannot be pointed at another school.
 */
export async function getAssessmentModeState(
  supabase: ServerClient,
  schoolId: string,
): Promise<AssessmentModeState | null> {
  const { data, error } = await supabase
    .from("schools")
    .select("assessment_mode, assessment_mode_selected_at")
    .eq("id", schoolId)
    .maybeSingle<{
      assessment_mode: string;
      assessment_mode_selected_at: string | null;
    }>();

  if (error || !data || !isAssessmentMode(data.assessment_mode)) {
    return null;
  }
  return {
    mode: data.assessment_mode,
    configured: data.assessment_mode_selected_at !== null,
  };
}

/**
 * Reads the framework used for calculations. This deliberately selects only
 * `assessment_mode`, so result entry keeps working even if the optional
 * selection timestamp has not been deployed yet.
 */
export async function getAssessmentMode(
  supabase: ServerClient,
  schoolId: string,
): Promise<AssessmentMode | null> {
  const { data, error } = await supabase
    .from("schools")
    .select("assessment_mode")
    .eq("id", schoolId)
    .maybeSingle<{ assessment_mode: string }>();

  if (error || !data || !isAssessmentMode(data.assessment_mode)) {
    return null;
  }
  return data.assessment_mode;
}
