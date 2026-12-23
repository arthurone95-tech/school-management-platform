import { NextResponse, type NextRequest } from "next/server";

import { setPortalAccessState } from "@/lib/server/portal-accounts";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Suspend or restore a learner's portal access.
 *
 * Separate from deactivating the learner: deactivation is an enrolment status,
 * this is an access action (shared device, suspected password, parent request).
 * The caller needs `learner.portal.manage` in the learner's own school, and the
 * school always comes from the learner row, never from the request.
 */

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function json(body: unknown, status = 200): NextResponse {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const supabase = await createSupabaseServerClient();
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) {
    return json({ ok: false, error: "Not signed in." }, 401);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Invalid request." }, 400);
  }
  const record =
    typeof body === "object" && body !== null
      ? (body as Record<string, unknown>)
      : {};
  const learnerId = typeof record.learnerId === "string" ? record.learnerId : "";
  const action = record.action;
  if (
    !UUID_PATTERN.test(learnerId) ||
    (action !== "suspend" && action !== "restore")
  ) {
    return json({ ok: false, error: "Invalid request." }, 400);
  }

  const admin = createSupabaseAdminClient();
  const { data: learner, error: learnerError } = await admin
    .from("learners")
    .select("id, school_id")
    .eq("id", learnerId)
    .maybeSingle<{ id: string; school_id: string }>();
  if (learnerError || !learner) {
    return json({ ok: false, error: "Learner not found." }, 404);
  }

  const { data: allowed, error: permissionError } = await supabase.rpc(
    "has_school_permission",
    {
      target_school_id: learner.school_id,
      required_permission: "learner.portal.manage",
    },
  );
  if (permissionError || allowed !== true) {
    return json({ ok: false, error: "Not permitted." }, 403);
  }

  const result = await setPortalAccessState(admin, { learnerId, action });
  if (!result.ok) {
    return json({ ok: false, error: result.message }, 400);
  }
  return json({ ok: true, state: result.state });
}
