import { NextResponse, type NextRequest } from "next/server";

import { parseStaffInvitationRevokeInput } from "@/lib/staff/requests";
import {
  getStaffInvitationRole,
  revokeStaffInvitation,
} from "@/lib/server/staff-invitations";
import {
  hasSchoolPermission,
  resolveSchoolAccess,
} from "@/lib/server/school-access";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Revokes a live staff invitation (D-025).
 *
 * Only an active staff manager whose own membership is in the invitation's
 * school may revoke it. Teachers require `member.manage`; administrator
 * invitations additionally require `ownership.manage`, and ownership is never
 * issued through an invitation. The school is resolved from the caller's own
 * membership (never from the request). The shared link stops working immediately; the pending account
 * and membership remain in a non-functional `invited` state (no password,
 * unconfirmed email) until replaced or removed.
 */

function json(body: unknown, status = 200): NextResponse {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const supabase = await createSupabaseServerClient();

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Invalid request." }, 400);
  }

  const parsed = parseStaffInvitationRevokeInput(body);
  if (!parsed.ok) {
    return json({ ok: false, error: parsed.message }, 400);
  }

  const access = await resolveSchoolAccess(supabase, "member.manage");
  if (!access.ok) {
    return json({ ok: false, error: access.message }, access.status);
  }
  const { schoolId, userId } = access;
  const canManageOwnership = await hasSchoolPermission(
    supabase,
    schoolId,
    "ownership.manage",
  );

  const admin = createSupabaseAdminClient();
  const invitationRole = await getStaffInvitationRole(admin, {
    schoolId,
    invitationId: parsed.value.invitationId,
  });
  if (invitationRole === null) {
    return json({ ok: false, error: "Invitation not found." }, 404);
  }
  if (invitationRole === "school_owner" || (invitationRole === "school_administrator" && !canManageOwnership)) {
    return json(
      { ok: false, error: "Only the school owner can manage administrator invitations." },
      403,
    );
  }

  const revoked = await revokeStaffInvitation(admin, {
    schoolId,
    invitationId: parsed.value.invitationId,
    actorUserId: userId,
  });

  if (!revoked) {
    return json({ ok: false, error: "Invitation not found." }, 404);
  }

  return json({ ok: true }, 200);
}
