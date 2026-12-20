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
  /** True only for a school the platform owner explicitly allowed to use custom. */
  readonly customAllowed: boolean;
}

/**
 * Reads the active assessment framework and whether an administrator has
 * explicitly chosen one. The `schools_select_members` policy limits the row to
 * a school the caller belongs to, so this cannot be pointed at another school.
 *
 * While custom assessment is paused, a school that was not explicitly allowed
 * is treated as having already chosen GES: the dashboard setup prompt and the
 * settings screen do not offer a choice the school is not permitted to make.
 */
export async function getAssessmentModeState(
  supabase: ServerClient,
  schoolId: string,
): Promise<AssessmentModeState | null> {
  const { data, error } = await supabase
    .from("schools")
    .select("assessment_mode, assessment_mode_selected_at, custom_assessment_allowed")
    .eq("id", schoolId)
    .maybeSingle<{
      assessment_mode: string;
      assessment_mode_selected_at: string | null;
      custom_assessment_allowed?: boolean | null;
    }>();

  if (error || !data || !isAssessmentMode(data.assessment_mode)) {
    return null;
  }
  const customAllowed = data.custom_assessment_allowed === true;
  if (!customAllowed) {
    return { mode: "ges_standard", configured: true, customAllowed: false };
  }
  return {
    mode: data.assessment_mode,
    configured: data.assessment_mode_selected_at !== null,
    customAllowed: true,
  };
}

/**
 * Returns whether the platform owner has explicitly allowed this school to use
 * the paused custom assessment framework. Returns null only when the school's
 * flag could not be read, so callers can fail closed or report an error.
 */
export async function isCustomAssessmentAllowed(
  supabase: ServerClient,
  schoolId: string,
): Promise<boolean | null> {
  const { data, error } = await supabase
    .from("schools")
    .select("custom_assessment_allowed")
    .eq("id", schoolId)
    .maybeSingle<{ custom_assessment_allowed: boolean | null }>();

  if (error || !data) return null;
  return data.custom_assessment_allowed === true;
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
