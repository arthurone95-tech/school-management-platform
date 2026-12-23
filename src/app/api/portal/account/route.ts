import type { NextResponse } from "next/server";

import { getLearnerDetail } from "@/lib/server/enrolment";
import { json } from "@/lib/server/http";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Returns the signed-in student's own record. The learner is resolved from the
 * verified session's auth user id, so no learner id is accepted from the
 * request and the endpoint cannot be aimed at another student.
 */
export async function GET(): Promise<NextResponse> {
  const supabase = await createSupabaseServerClient();
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) {
    return json({ ok: false, error: "Not signed in." }, 401);
  }

  const admin = createSupabaseAdminClient();
  const { data: learnerRow, error: learnerError } = await admin
    .from("learners")
    .select("id, school_id, portal_access_state, auth_user_id, status")
    .eq("auth_user_id", userData.user.id)
    .maybeSingle<{
      id: string;
      school_id: string;
      portal_access_state: string;
      auth_user_id: string | null;
      status: string;
    }>();

  if (learnerError || !learnerRow) {
    return json({ ok: false, error: "Your account could not be loaded." }, 404);
  }

  if (
    learnerRow.portal_access_state !== "active" ||
    learnerRow.status !== "active"
  ) {
    return json({ ok: false, error: "Your account is not active." }, 403);
  }

  const detail = await getLearnerDetail(
    admin as unknown as Parameters<typeof getLearnerDetail>[0],
    learnerRow.school_id,
    learnerRow.id,
  );

  if (!detail) {
    return json({ ok: false, error: "Your account could not be loaded." }, 404);
  }

  const { authUserId, ...profile } = detail;
  let lastSignInAt: string | null = null;
  if (authUserId) {
    try {
      const { data } = await admin.auth.admin.getUserById(authUserId);
      lastSignInAt = data.user?.last_sign_in_at ?? null;
    } catch {
      lastSignInAt = null;
    }
  }

  return json({ ok: true, learner: { ...profile, lastSignInAt } });
}