import type { NextResponse } from "next/server";

import { loadStaffContext } from "@/lib/server/staff-context";
import { getSchoolMemberDetail } from "@/lib/server/staff-members";
import { json } from "@/lib/server/http";
import {
  REPORT_SIGNATURE_TTL_SECONDS,
  signedAssetUrl,
} from "@/lib/security/private-storage";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Returns the signed-in staff member's own record.
 *
 * Unlike `/api/staff/members/detail`, this needs no `member.manage`
 * permission: it resolves the caller's own active membership from the verified
 * session and returns only that record. No membership id is accepted from the
 * request, so it cannot be aimed at another person.
 */
export async function GET(): Promise<NextResponse> {
  const supabase = await createSupabaseServerClient();
  const context = await loadStaffContext(supabase);
  if (!context) {
    return json({ ok: false, error: "Not signed in." }, 401);
  }

  const { data: membership, error: membershipError } = await supabase
    .from("school_members")
    .select("id")
    .eq("user_id", context.userId)
    .eq("status", "active")
    .maybeSingle<{ id: string }>();

  if (membershipError || !membership) {
    return json({ ok: false, error: "Your account could not be loaded." }, 404);
  }

  const admin = createSupabaseAdminClient();
  // Use the service client for the read so a teacher (who may not hold
  // member.manage) can still load their own record; the membership id and
  // school come from the verified session, not the request.
  const member = await getSchoolMemberDetail({
    supabase: admin as unknown as typeof supabase,
    admin,
    schoolId: context.schoolId,
    membershipId: membership.id,
    includeAdministrators: true,
  });

  if (!member) {
    return json({ ok: false, error: "Your account could not be loaded." }, 404);
  }

  // The avatar lives in the private bucket; sign it for this authorized reader.
  const profileImageUrl = await signedAssetUrl(
    supabase,
    member.profileImageUrl,
    REPORT_SIGNATURE_TTL_SECONDS,
  );

  return json({
    ok: true,
    member: { ...member, profileImageUrl },
  });
}