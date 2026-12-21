import type { NextResponse } from "next/server";

import { json } from "@/lib/server/http";
import {
  countActiveLearners,
  getSchoolLicenceState,
  isReadOnlyLicence,
  LEARNER_LIMIT_MESSAGE,
  READ_ONLY_MESSAGE,
} from "@/lib/server/licensing";
import type { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Server-side licence gates for learner writes.
 *
 * The database trigger and RLS helpers are the enforcement boundary; these
 * helpers exist so a route can return a clear, friendly message instead of a
 * raw Postgres error. They never trust the client's view of the plan.
 */

type ServerClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;

type Guard = { ok: true } | { ok: false; response: NextResponse };

/** Blocks ordinary writes while the school is read-only/expired/suspended. */
export async function guardLearnerWrite(
  supabase: ServerClient,
  schoolId: string,
): Promise<Guard> {
  const state = await getSchoolLicenceState(supabase, schoolId);
  if (!state) {
    return {
      ok: false,
      response: json({ ok: false, error: "School licence could not be checked." }, 500),
    };
  }
  if (isReadOnlyLicence(state)) {
    return {
      ok: false,
      response: json({ ok: false, error: READ_ONLY_MESSAGE }, 403),
    };
  }
  return { ok: true };
}

/**
 * Blocks a write that would create or reactivate an active learner when the
 * school is read-only or already at its active-learner limit.
 */
export async function guardLearnerCreate(
  supabase: ServerClient,
  schoolId: string,
): Promise<Guard> {
  const write = await guardLearnerWrite(supabase, schoolId);
  if (!write.ok) return write;

  const [state, active] = await Promise.all([
    getSchoolLicenceState(supabase, schoolId),
    countActiveLearners(supabase, schoolId),
  ]);
  if (!state || active === null) {
    return {
      ok: false,
      response: json({ ok: false, error: "Plan limits could not be checked." }, 500),
    };
  }
  if (state.learnerLimit !== null && active >= state.learnerLimit) {
    return {
      ok: false,
      response: json({ ok: false, error: LEARNER_LIMIT_MESSAGE }, 403),
    };
  }
  return { ok: true };
}
