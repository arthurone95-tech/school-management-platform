import type { NextResponse } from "next/server";

import { json } from "@/lib/server/http";
import { resolveSchoolMembership } from "@/lib/server/school-access";
import { signedAssetUrl } from "@/lib/security/private-storage";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Signed URL of the logo for the signed-in user's own school (staff or
 * learner). The school is taken from the session, never from the request.
 */
export async function GET(): Promise<NextResponse> {
  const supabase = await createSupabaseServerClient();
  const { data: userData, error } = await supabase.auth.getUser();
  if (error || !userData.user) {
    return json({ ok: false, error: "Not signed in." }, 401);
  }

  const admin = createSupabaseAdminClient();
  const { data: learner } = await admin
    .from("learners")
    .select("school_id, portal_access_state, status")
    .eq("auth_user_id", userData.user.id)
    .maybeSingle<{ school_id: string; portal_access_state: string; status: string }>();

  let schoolId: string;
  if (learner) {
    if (learner.portal_access_state !== "active" || learner.status !== "active") {
      return json({ ok: false, error: "Your account could not be loaded." }, 404);
    }
    schoolId = learner.school_id;
  } else {
    const membership = await resolveSchoolMembership(supabase);
    if (!membership.ok) {
      return json({ ok: false, error: membership.message }, membership.status);
    }
    schoolId = membership.schoolId;
  }

  const { data: school } = await admin
    .from("schools")
    .select("logo_url")
    .eq("id", schoolId)
    .maybeSingle<{ logo_url: string | null }>();

  // Only ever sign a file inside this school's own folder.
  const stored = school?.logo_url ?? null;
  const logoUrl = stored?.includes(`${schoolId}/`)
    ? await signedAssetUrl(
        admin as unknown as Parameters<typeof signedAssetUrl>[0],
        stored,
        60 * 60,
      )
    : null;

  return json({ ok: true, logoUrl });
}
