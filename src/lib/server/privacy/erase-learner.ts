import "server-only";

import type { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { createSupabaseServerClient } from "@/lib/supabase/server";

type Db = Awaited<ReturnType<typeof createSupabaseServerClient>>;
type Admin = ReturnType<typeof createSupabaseAdminClient>;

export type EraseResult =
  | { ok: true; authUserId: string | null }
  | { ok: false; status: number; message: string };

export async function eraseLearnerPersonalData(input: {
  readonly db: Db;
  readonly admin: Admin;
  readonly schoolId: string;
  readonly learnerId: string;
  readonly reason: string;
}): Promise<EraseResult> {
  const { data, error } = await input.db.rpc("erase_learner_personal_data", {
    p_school_id: input.schoolId,
    p_learner_id: input.learnerId,
    p_reason: input.reason,
  });

  if (error) {
    const msg = (error.message ?? "").toLowerCase();
    if (msg.includes("not_permitted")) return { ok: false, status: 403, message: "Not permitted." };
    if (msg.includes("learner_not_inactive")) return { ok: false, status: 409, message: "Only an inactive learner can be erased." };
    if (msg.includes("already_erased")) return { ok: false, status: 409, message: "This learner's personal data has already been erased." };
    if (msg.includes("learner_not_found")) return { ok: false, status: 404, message: "Learner not found." };
    if (msg.includes("reason_required")) return { ok: false, status: 400, message: "A reason is required." };
    return { ok: false, status: 500, message: "The learner could not be erased." };
  }

  const authUserId = (data as { auth_user_id?: string | null } | null)?.auth_user_id ?? null;

  // Remove the auth user AFTER the SQL step succeeded. If this fails, the
  // personal data is already erased and the account is unlinked; report clearly.
  if (authUserId) {
    const { error: delErr } = await input.admin.auth.admin.deleteUser(authUserId);
    if (delErr) {
      return { ok: false, status: 500, message: "Personal data was erased, but the sign-in account could not be removed. Contact support." };
    }
  }

  return { ok: true, authUserId };
}
