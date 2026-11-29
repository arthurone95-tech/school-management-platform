import type { NextResponse } from "next/server";

import { parseMemberDetailInput } from "@/lib/administration/requests";
import { json } from "@/lib/server/http";
import { resolveSchoolAccess } from "@/lib/server/school-access";
import { getSchoolMemberDetail } from "@/lib/server/staff-members";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Reads one staff member for the full-page profile (D-029).
 *
 * `POST` keeps the internal membership id out of the request line and therefore
 * out of server and proxy access logs. The read runs on the caller's session
 * client behind `member.manage`, is scoped to that school, and excludes school
 * administrators. Another school's membership is indistinguishable from one
 * that does not exist.
 */
export async function POST(request: Request): Promise<NextResponse> {
  const supabase = await createSupabaseServerClient();

  const access = await resolveSchoolAccess(supabase, "member.manage");
  if (!access.ok) {
    return json({ ok: false, error: access.message }, access.status);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Invalid request body." }, 400);
  }

  const parsed = parseMemberDetailInput(body);
  if (!parsed.ok) {
    return json({ ok: false, error: parsed.message }, 400);
  }

  const admin = createSupabaseAdminClient();
  const member = await getSchoolMemberDetail({
    supabase,
    admin,
    schoolId: access.schoolId,
    membershipId: parsed.value.membershipId,
  });

  if (!member) {
    return json(
      { ok: false, error: "That staff member does not exist in your school." },
      404,
    );
  }

  return json({ ok: true, member });
}
