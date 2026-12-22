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
  parseStaffInvitationTokenInput,
} from "@/lib/staff/requests";
import { previewStaffInvitation } from "@/lib/server/staff-invitations";
import { isPlatformOwnerId } from "@/lib/server/owner-access";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

/**
 * Verifies a shareable staff invitation link (D-025).
 *
 * The credential travels in the URL fragment, so the browser posts it here in
 * the request body; it is never placed in a request line and therefore never in
 * an access log. Verification does NOT consume the invitation: it only tells
 * the acceptance page who the invitation is for, the role, the school and the
 * expiry, so the recipient can confirm before choosing a password.
 *
 * Every unusable token — malformed, unknown, expired, revoked or already used —
 * returns the same body and status, so a link cannot be probed.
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

  const parsed = parseStaffInvitationTokenInput(body);
  if (!parsed.ok) {
    return json({ ok: false, error: parsed.message }, 400);
  }

  const ip = clientAddressFromHeaders(request.headers);
  try {
    const limit = await consumeRateLimit({
      key: hashRateLimitKey(["invitation-preview-ip", ip]),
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
    console.error("[invitation-preview] rate limit unavailable", error);
    return json({ ok: false, error: "Please try again in a minute." }, 503);
  }

  const view = await previewStaffInvitation(
    createSupabaseAdminClient(),
    parsed.value.token,
  );
  if (!view) {
    return json({ ok: false, error: INVITATION_INVALID_MESSAGE }, 404);
  }

  return json(
    {
      ok: true,
      email: view.email,
      role: view.role,
      expiresAt: view.expiresAt,
      schoolName: view.schoolName,
      // Display hint only: the platform owner creates school-owner invitations.
      inviterIsPlatformOwner: isPlatformOwnerId(view.invitedByUserId),
    },
    200,
  );
}
