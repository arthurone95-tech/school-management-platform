import { NextResponse, type NextRequest } from "next/server";

import {
  clientAddressFromHeaders,
  consumeRateLimit,
  hashRateLimitKey,
  RATE_LIMITS,
  retryAfterMessage,
} from "@/lib/security/rate-limit";
import {
  INVITATION_INVALID_MESSAGE,
  parseStaffInvitationAcceptInput,
} from "@/lib/staff/requests";
import {
  acceptStaffInvitation,
  previewStaffInvitation,
} from "@/lib/server/staff-invitations";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

/**
 * Accepts a shareable staff invitation link (D-025).
 *
 * No session is required: possession of the single-use, expiring link is the
 * credential. The invitation is claimed atomically before the password is
 * applied, so a link can never be replayed even under concurrent requests. The
 * school, recipient and role all come from the stored invitation, never from
 * the request, so acceptance cannot be redirected to another school or role.
 *
 * Failures are uniform for unusable links (malformed, unknown, expired, revoked
 * or already used).
 */

function json(body: unknown, status = 200): NextResponse {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: INVITATION_INVALID_MESSAGE }, 400);
  }

  const parsed = parseStaffInvitationAcceptInput(body);
  if (!parsed.ok) {
    return json({ ok: false, error: parsed.message }, 400);
  }

  const ip = clientAddressFromHeaders(request.headers);
  try {
    const limit = await consumeRateLimit({
      key: hashRateLimitKey(["invitation-accept-ip", ip]),
      limit: RATE_LIMITS.invitationPerIp.limit,
      windowSeconds: RATE_LIMITS.invitationPerIp.windowSeconds,
    });
    if (!limit.allowed) {
      return json(
        { ok: false, error: retryAfterMessage(limit.retryAfterSeconds) },
        429,
      );
    }
  } catch (error) {
    console.error("[invitation-accept] rate limit unavailable", error);
    return json({ ok: false, error: "Please try again in a minute." }, 503);
  }

  const admin = createSupabaseAdminClient();
  // The invitation email is used only to reject a password that contains it.
  const preview = await previewStaffInvitation(admin, parsed.value.token);
  const result = await acceptStaffInvitation(admin, {
    token: parsed.value.token,
    newPassword: parsed.value.password,
    disallowed: preview ? [preview.email] : [],
  });

  if (!result.ok) {
    if (result.reason === "password") {
      return json(
        {
          ok: false,
          error:
            "We could not set your password because it was rejected. Try a longer, less common password.",
        },
        400,
      );
    }
    if (result.reason === "activation") {
      return json({ ok: false, error: INVITATION_INVALID_MESSAGE }, 500);
    }
    return json({ ok: false, error: INVITATION_INVALID_MESSAGE }, 404);
  }

  return json(
    {
      ok: true,
      message:
        "Your account is ready. Sign in with your email address and new password.",
    },
    200,
  );
}
