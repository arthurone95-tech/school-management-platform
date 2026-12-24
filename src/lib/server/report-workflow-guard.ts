import "server-only";

import type { createSupabaseServerClient } from "@/lib/supabase/server";

type ServerClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;

/**
 * Locks score writes once a report card has been submitted or approved.
 * Draft and declined cards remain editable by the class teacher.
 */
export async function reportCardLocksScoreEdits(input: {
  readonly supabase: ServerClient;
  readonly schoolId: string;
  readonly learnerId: string;
  readonly termId: string;
}): Promise<boolean> {
  const { data } = await input.supabase
    .from("report_cards")
    .select("status")
    .eq("school_id", input.schoolId)
    .eq("learner_id", input.learnerId)
    .eq("term_id", input.termId)
    .maybeSingle<{ status: string }>();

  return data?.status === "pending" || data?.status === "confirmed";
}

export const SCORE_LOCK_MESSAGE =
  "This report card has already been submitted and cannot be edited until the administrator declines it.";
