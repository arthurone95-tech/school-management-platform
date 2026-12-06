import { NextResponse, type NextRequest } from "next/server";

import {
  canAssignStaffRole,
  canManageStaffMembership,
  parseStaffInviteInput,
} from "@/lib/staff/requests";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  hasSchoolPermission,
  resolveSchoolAccess,
} from "@/lib/server/school-access";
import { createAssignment } from "@/lib/server/administration";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createPendingStaffUser } from "@/lib/server/staff-accounts";
import {
  findUnacceptedStaffInvitation,
  issueStaffInvitation,
  revokeLiveInvitations,
} from "@/lib/server/staff-invitations";
import { buildStaffInvitationLink } from "@/lib/staff/invitations";

/**
 * Staff invitation (D-018 requires enrolment roles to be invited; D-021 sets
 * the roles; D-024 records the flow).
 *
 * An authorized school member invites a staff member by email. Teachers require
 * `member.manage`; school administrators additionally require
 * `ownership.manage`. The owner role itself is never invitable. The invitation
 * is scoped to the caller's OWN school — no school identifier is accepted from
 * the request. The server creates the auth user (no password, unconfirmed email)
 * and a `school_members` row with status 'invited' through the caller's
 * authenticated session, so Row Level Security re-checks `member.manage` and
 * the audit trigger records the actor.
 *
 * No email is sent (D-025): the response carries a shareable activation link
 * that the administrator passes to the recipient out of band. The link holds a
 * single-use, expiring credential in its URL fragment; the recipient accepts
 * it at /join, which sets their password and activates the membership.
 *
 * Re-inviting an email that already has an unaccepted invitation (for example
 * to correct the role) revokes the previous link and issues a new one.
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

  const parsed = parseStaffInviteInput(body);
  if (!parsed.ok) {
    return json({ ok: false, error: parsed.message }, 400);
  }

  // The caller's own active membership decides the school. This shared helper
  // verifies the session and checks member.manage before any school data moves.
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
  const management = {
    callerRole: access.role,
    canManageMembers: true,
    canManageOwnership,
  };
  if (!canAssignStaffRole(management, parsed.value.role)) {
    return json(
      {
        ok: false,
        error:
          "Only the school owner can invite a school administrator. Ownership cannot be invited.",
      },
      403,
    );
  }

  const admin = createSupabaseAdminClient();
  const origin = new URL(request.url).origin;
  const email = parsed.value.email;
  const requestedRole = parsed.value.role;

  const pending = await findUnacceptedStaffInvitation(admin, {
    schoolId,
    email,
  });

  if (pending) {
    // Reissuing an existing invitation can change its role, so the pending
    // membership is a protected target too. A member manager cannot reissue an
    // owner-created administrator invitation as a teacher invitation.
    if (
      !canManageStaffMembership({
        callerRole: access.role,
        canManageMembers: true,
        canManageOwnership,
        targetRole: pending.role,
        isTargetSchoolOwnerAccount: pending.role === "school_owner",
      })
    ) {
      return json(
        {
          ok: false,
          error: "Only the school owner can manage an administrator invitation.",
        },
        403,
      );
    }

    const { data: updated, error: updateError } = await supabase
      .from("school_members")
      .update({
        role: requestedRole,
        first_name: parsed.value.firstName,
        last_name: parsed.value.lastName,
        gender: parsed.value.gender,
        qualification: parsed.value.qualification,
        qualification_other: parsed.value.qualificationOther,
        phone: parsed.value.phone,
        residential_address: parsed.value.residentialAddress,
      })
      .eq("id", pending.membershipId)
      .eq("school_id", schoolId)
      .eq("status", "invited")
      .select("id")
      .maybeSingle<{ id: string }>();

    if (updateError) {
      return json(
        { ok: false, error: "The invitation could not be updated." },
        500,
      );
    }
    if (!updated) {
      return json(
        {
          ok: false,
          error: "That person already has a membership in this school.",
        },
        409,
      );
    }

    await revokeLiveInvitations(admin, pending.membershipId);
    const issued = await issueStaffInvitation(admin, {
      schoolId,
      membershipId: pending.membershipId,
      userId: pending.userId,
      email,
      role: requestedRole,
      invitedBy: userId,
    });
    if (!issued) {
      return json(
        { ok: false, error: "The invitation could not be created." },
        500,
      );
    }

    return json(
      {
        ok: true,
        invitationId: issued.invitationId,
        email,
        role: requestedRole,
        expiresAt: issued.expiresAt.toISOString(),
        activationLink: buildStaffInvitationLink(origin, issued.token),
      },
      201,
    );
  }

  const created = await createPendingStaffUser(admin, email);
  if (!created.ok) {
    if (created.reason === "user_exists") {
      return json(
        {
          ok: false,
          error:
            "That email already has an account. Use the existing invitation.",
        },
        409,
      );
    }
    return json(
      { ok: false, error: "The invitation could not be created." },
      500,
    );
  }

  const { data: inserted, error: insertError } = await supabase
    .from("school_members")
    .insert({
      school_id: schoolId,
      user_id: created.userId,
      role: requestedRole,
      status: "invited",
      first_name: parsed.value.firstName,
      last_name: parsed.value.lastName,
      gender: parsed.value.gender,
      qualification: parsed.value.qualification,
      qualification_other: parsed.value.qualificationOther,
      phone: parsed.value.phone,
      residential_address: parsed.value.residentialAddress,
    })
    .select("id")
    .single<{ id: string }>();

  if (insertError || !inserted) {
    await admin.auth.admin.deleteUser(created.userId).catch(() => undefined);
    if (insertError?.code === "23505") {
      return json(
        {
          ok: false,
          error: "That email already has a membership in this school.",
        },
        409,
      );
    }
    return json(
      { ok: false, error: "The invitation could not be created." },
      500,
    );
  }

  if (parsed.value.classId || parsed.value.subjectIds.length > 0) {
    // A class-wide (no subject) assignment is what gives class access. Always
    // create it first when a class is chosen, then record any taught subjects.
    if (parsed.value.classId) {
      await createAssignment({
        supabase,
        schoolId,
        membershipId: inserted.id,
        classId: parsed.value.classId,
        subjectId: null,
        subjectName: null,
      });
      for (const subjectId of parsed.value.subjectIds) {
        await createAssignment({
          supabase,
          schoolId,
          membershipId: inserted.id,
          classId: parsed.value.classId,
          subjectId,
          subjectName: null,
        });
      }
    } else {
      for (const subjectId of parsed.value.subjectIds) {
        await createAssignment({
          supabase,
          schoolId,
          membershipId: inserted.id,
          classId: null,
          subjectId,
          subjectName: null,
        });
      }
    }
  }

  const issued = await issueStaffInvitation(admin, {
    schoolId,
    membershipId: inserted.id,
    userId: created.userId,
    email,
    role: requestedRole,
    invitedBy: userId,
  });
  if (!issued) {
    await supabase.from("school_members").delete().eq("id", inserted.id);
    await admin.auth.admin.deleteUser(created.userId).catch(() => undefined);
    return json(
      { ok: false, error: "The invitation could not be created." },
      500,
    );
  }

  return json(
    {
      ok: true,
      invitationId: issued.invitationId,
      email,
      role: requestedRole,
      expiresAt: issued.expiresAt.toISOString(),
      activationLink: buildStaffInvitationLink(origin, issued.token),
    },
    201,
  );
}
