import { NextResponse, type NextRequest } from "next/server";

import {
  passwordRequirementText,
  validatePassword,
} from "@/lib/auth/password-policy";
import { json } from "@/lib/server/http";
import { loadStaffContext } from "@/lib/server/staff-context";
import {
  clientAddressFromHeaders,
  consumeRateLimit,
  hashRateLimitKey,
  progressiveLockoutRetryAfter,
  RATE_LIMITS,
  recordRateLimitEvent,
  retryAfterMessage,
} from "@/lib/security/rate-limit";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Changes the signed-in staff member's own password (Batch 1, Task 1).
 *
 * Any active staff member may change their own password: no permission beyond
 * a verified session and active membership is required, and no user id is
 * accepted from the request. The new password must satisfy the staff policy.
 * The route is rate limited and fails closed when the limiter is unavailable.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  let body: unknown;
  try {
    body = (await request.json()) as unknown;
  } catch {
    return json({ ok: false, error: "The request was not valid." }, 400);
  }
  const record =
    typeof body === "object" && body !== null
      ? (body as Record<string, unknown>)
      : null;
  const currentPassword =
    typeof record?.currentPassword === "string" ? record.currentPassword : "";
  const newPassword =
    typeof record?.newPassword === "string" ? record.newPassword : "";
  const confirmPassword =
    typeof record?.confirmPassword === "string" ? record.confirmPassword : "";

  const supabase = await createSupabaseServerClient();
  const context = await loadStaffContext(supabase);
  if (!context) {
    return json({ ok: false, error: "Not signed in." }, 401);
  }

  const ip = clientAddressFromHeaders(request.headers);
  const ipKey = hashRateLimitKey(["staff-pwchange-ip", ip]);
  const accountKey = hashRateLimitKey(["staff-pwchange-account", context.userId]);
  const failureKey = hashRateLimitKey(["staff-pwchange-fail", context.userId]);
  try {
    const [ipLimit, accountLimit] = await Promise.all([
      consumeRateLimit({
        key: ipKey,
        limit: RATE_LIMITS.passwordChangePerIp.limit,
        windowSeconds: RATE_LIMITS.passwordChangePerIp.windowSeconds,
      }),
      consumeRateLimit({
        key: accountKey,
        limit: RATE_LIMITS.passwordChangePerAccount.limit,
        windowSeconds: RATE_LIMITS.passwordChangePerAccount.windowSeconds,
      }),
    ]);
    const blocked = !ipLimit.allowed
      ? ipLimit
      : !accountLimit.allowed
        ? accountLimit
        : null;
    if (blocked) {
      return json(
        { ok: false, error: retryAfterMessage(blocked.retryAfterSeconds) },
        429,
      );
    }
    const lockout = await progressiveLockoutRetryAfter({
      failureKey,
      windowSeconds: 15 * 60,
    });
    if (lockout > 0) {
      return json({ ok: false, error: retryAfterMessage(lockout) }, 429);
    }
  } catch (error) {
    console.error("[staff-account-password] rate limit unavailable", error);
    return json({ ok: false, error: "Please try again in a minute." }, 503);
  }

  if (!currentPassword || !newPassword || !confirmPassword) {
    return json(
      { ok: false, error: "Enter your current password and a new password." },
      400,
    );
  }
  if (newPassword !== confirmPassword) {
    return json({ ok: false, error: "The two new passwords do not match." }, 400);
  }

  const { data: userData } = await supabase.auth.getUser();
  const email = userData.user?.email ?? context.email ?? "";
  const policy = validatePassword(newPassword, {
    audience: "staff",
    disallowed: [email],
  });
  if (!policy.ok) {
    return json(
      { ok: false, error: policy.message ?? passwordRequirementText("staff") },
      400,
    );
  }

  // Verify the current password by re-authenticating. The response never says
  // which part failed beyond "current password", and no account data leaks.
  const { error: signInError } = await supabase.auth.signInWithPassword({
    email,
    password: currentPassword,
  });
  if (signInError) {
    try {
      await recordRateLimitEvent(failureKey);
    } catch (error) {
      console.error("[staff-account-password] failed to record failure", error);
      return json({ ok: false, error: "Please try again in a minute." }, 503);
    }
    return json({ ok: false, error: "Your current password is not correct." }, 400);
  }

  const admin = createSupabaseAdminClient();
  const { error: updateError } = await admin.auth.admin.updateUserById(
    context.userId,
    { password: newPassword },
  );
  if (updateError) {
    console.error("[staff-account-password] update failed", updateError.message);
    return json(
      { ok: false, error: "We could not change your password. Please try again." },
      500,
    );
  }

  // Keep this session and revoke every other one, so a leaked password cannot
  // leave someone else signed in.
  const { error: revokeError } = await supabase.auth.signOut({ scope: "others" });
  if (revokeError) {
    console.error(
      "[staff-account-password] could not revoke other sessions",
      revokeError.message,
    );
  }

  return json({ ok: true });
}
