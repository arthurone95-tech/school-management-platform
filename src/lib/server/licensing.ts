import "server-only";

import type { createSupabaseServerClient } from "@/lib/supabase/server";

export interface SchoolLicenceState {
  readonly readOnly: boolean;
  readonly subscriptionStatus: string;
  readonly licenceExpiresOn: string | null;
  readonly learnerLimit: number | null;
  readonly planName: string;
  readonly activeLearnerCount?: number;
}

export {
  READ_ONLY_MESSAGE,
  LEARNER_LIMIT_MESSAGE,
  GRACE_PERIOD_MESSAGE,
} from "@/lib/school/licence-messages";

type ServerClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;

export async function getSchoolLicenceState(
  supabase: ServerClient,
  schoolId: string,
): Promise<SchoolLicenceState | null> {
  const { data, error } = await supabase
    .from("schools")
    .select("plan_name, learner_limit, subscription_status, licence_expires_on, read_only")
    .eq("id", schoolId)
    .maybeSingle<{
      plan_name: string;
      learner_limit: number | null;
      subscription_status: string;
      licence_expires_on: string | null;
      read_only: boolean;
    }>();
  if (error || !data) return null;
  return {
    planName: data.plan_name ?? "pilot_free",
    learnerLimit: data.learner_limit ?? null,
    subscriptionStatus: data.subscription_status ?? "active",
    licenceExpiresOn: data.licence_expires_on ?? null,
    readOnly: data.read_only === true,
  };
}

export function isReadOnlyLicence(state: SchoolLicenceState): boolean {
  if (state.readOnly) return true;
  if (["expired", "suspended", "cancelled"].includes(state.subscriptionStatus)) return true;
  if (state.licenceExpiresOn) {
    const today = new Date().toISOString().slice(0, 10);
    if (state.licenceExpiresOn < today) return true;
  }
  return false;
}

export async function countActiveLearners(supabase: ServerClient, schoolId: string): Promise<number | null> {
  // Security-definer RPC: any active member may read the count (also while
  // read-only) without needing learner.read or seeing learner rows.
  const { data, error } = await supabase.rpc("school_active_learner_count", {
    target_school_id: schoolId,
  });
  if (error) return null;
  return typeof data === "number" ? data : null;
}
