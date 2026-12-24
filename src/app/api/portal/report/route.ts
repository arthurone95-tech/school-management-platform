import type { NextResponse } from "next/server";

import { getTermReport } from "@/lib/server/term-report";
import { json } from "@/lib/server/http";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: Request): Promise<NextResponse> {
  const supabase = await createSupabaseServerClient();
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) {
    return json({ ok: false, error: "Not signed in." }, 401);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Invalid request body." }, 400);
  }

  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return json({ ok: false, error: "Invalid request body." }, 400);
  }

  const termId = (body as Record<string, unknown>)["termId"];
  if (typeof termId !== "string" || !UUID_PATTERN.test(termId)) {
    return json({ ok: false, error: "Invalid term." }, 400);
  }

  const admin = createSupabaseAdminClient();
  const { data: learner, error: learnerError } = await admin
    .from("learners")
    .select("id, school_id, portal_access_state, status")
    .eq("auth_user_id", userData.user.id)
    .maybeSingle<{ id: string; school_id: string; portal_access_state: string; status: string }>();

  if (
    learnerError ||
    !learner ||
    learner.portal_access_state !== "active" ||
    learner.status !== "active"
  ) {
    return json({ ok: false, error: "Your account could not be loaded." }, 404);
  }

  const { data: allowed } = await supabase.rpc("portal_my_report", {
    p_term_id: termId,
  });
  if (!allowed) {
    return json({ ok: false, error: "That report is not available." }, 404);
  }

  // Trusted path: getTermReport reads the class and roster directly because the
  // admin client has no auth.uid() to satisfy accessible_classes and
  // class_roster. Authorization was already verified above by portal_my_report.
  const report = await getTermReport({
    supabase: admin as unknown as Parameters<typeof getTermReport>[0]["supabase"],
    schoolId: learner.school_id,
    learnerId: learner.id,
    termId,
    trusted: true,
  });

  if (!report) {
    return json({ ok: false, error: "The report card could not be loaded." }, 404);
  }

  return json({ ok: true, report });
}