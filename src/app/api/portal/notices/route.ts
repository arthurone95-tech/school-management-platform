import type { NextResponse } from "next/server";

import { parseNoticeCategoryParam } from "@/lib/notices/requests";
import { json } from "@/lib/server/http";
import { listNotices } from "@/lib/server/notices";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Student Notice Board reads. The learner is derived from the verified auth
 * user; no school or learner id is accepted from the request. RLS then applies
 * the audience rule, including the learner's current class placement.
 */
export async function GET(request: Request): Promise<NextResponse> {
  const supabase = await createSupabaseServerClient();
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) {
    return json({ ok: false, error: "Not signed in." }, 401);
  }

  const admin = createSupabaseAdminClient();
  const { data: learner, error: learnerError } = await admin
    .from("learners")
    .select("id, school_id, portal_access_state, status")
    .eq("auth_user_id", userData.user.id)
    .maybeSingle<{
      id: string;
      school_id: string;
      portal_access_state: string;
      status: string;
    }>();

  if (learnerError || !learner) {
    return json({ ok: false, error: "Your account could not be loaded." }, 404);
  }
  if (learner.portal_access_state !== "active" || learner.status !== "active") {
    return json({ ok: false, error: "Your account is not active." }, 403);
  }

  const category = parseNoticeCategoryParam(
    new URL(request.url).searchParams.get("category"),
  );
  if (!category) {
    return json({ ok: false, error: "Choose a valid category." }, 400);
  }

  const notices = await listNotices({
    supabase,
    schoolId: learner.school_id,
    category,
    includeAudience: false,
  });
  if (!notices) {
    return json({ ok: false, error: "Notices could not be loaded." }, 500);
  }

  return json({ ok: true, notices });
}
