import { NextResponse, type NextRequest } from "next/server";

import { passwordRequirementText, validatePassword } from "@/lib/auth/password-policy";
import { json } from "@/lib/server/http";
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

export async function POST(request: NextRequest): Promise<NextResponse> {
  let body: unknown;
  try { body = await request.json(); } catch {
    return json({ ok: false, error: "The request was not valid." }, 400);
  }
  const record = typeof body === "object" && body !== null ? (body as Record<string, unknown>) : null;
  const currentPassword = typeof record?.currentPassword === "string" ? record.currentPassword : "";
  const newPassword = typeof record?.newPassword === "string" ? record.newPassword : "";
  const confirmPassword = typeof record?.confirmPassword === "string" ? record.confirmPassword : "";

  const supabase = await createSupabaseServerClient();
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) return json({ ok: false, error: "Not signed in." }, 401);

  const admin = createSupabaseAdminClient();
  const { data: learner, error: learnerError } = await admin
    .from("learners")
    .select("id, school_id, username, auth_user_id, portal_access_state, status, schools(code)")
    .eq("auth_user_id", userData.user.id)
    .maybeSingle<{ id: string; school_id: string; username: string | null; auth_user_id: string | null; portal_access_state: string; status: string; schools: { code: string | null } | { code: string | null }[] | null }>();
  if (learnerError || !learner || learner.auth_user_id !== userData.user.id || learner.portal_access_state !== "active" || learner.status !== "active") {
    return json({ ok: false, error: "Not signed in." }, 401);
  }

  const ip = clientAddressFromHeaders(request.headers);
  const ipKey = hashRateLimitKey(["portal-pwchange-ip", ip]);
  const accountKey = hashRateLimitKey(["portal-pwchange-account", userData.user.id]);
  const failureKey = hashRateLimitKey(["portal-pwchange-fail", userData.user.id]);
  try {
    const [ipLimit, acctLimit] = await Promise.all([
      consumeRateLimit({ key: ipKey, limit: RATE_LIMITS.passwordChangePerIp.limit, windowSeconds: RATE_LIMITS.passwordChangePerIp.windowSeconds }),
      consumeRateLimit({ key: accountKey, limit: RATE_LIMITS.passwordChangePerAccount.limit, windowSeconds: RATE_LIMITS.passwordChangePerAccount.windowSeconds }),
    ]);
    const blocked = !ipLimit.allowed ? ipLimit : !acctLimit.allowed ? acctLimit : null;
    if (blocked) return json({ ok: false, error: retryAfterMessage(blocked.retryAfterSeconds) }, 429);
    const lockout = await progressiveLockoutRetryAfter({ failureKey, windowSeconds: 15 * 60 });
    if (lockout > 0) return json({ ok: false, error: retryAfterMessage(lockout) }, 429);
  } catch (error) {
    console.error("[portal-account-password] rate limit unavailable", error);
    return json({ ok: false, error: "Please try again in a minute." }, 503);
  }

  if (!currentPassword || !newPassword || !confirmPassword) {
    return json({ ok: false, error: "Enter your current password and a new password." }, 400);
  }
  if (newPassword !== confirmPassword) {
    return json({ ok: false, error: "The two new passwords do not match." }, 400);
  }

  const schoolCode = learner.schools ? (Array.isArray(learner.schools) ? learner.schools[0]?.code : learner.schools.code) ?? null : null;
  const policy = validatePassword(newPassword, { audience: "learner", disallowed: [learner.username, schoolCode] });
  if (!policy.ok) return json({ ok: false, error: policy.message ?? passwordRequirementText("learner") }, 400);

  const { error: signInError } = await supabase.auth.signInWithPassword({ email: userData.user.email ?? "", password: currentPassword });
  if (signInError) {
    try { await recordRateLimitEvent(failureKey); } catch (e) { console.error("[portal-account-password] record failure", e); return json({ ok: false, error: "Please try again in a minute." }, 503); }
    return json({ ok: false, error: "Your current password is not correct." }, 400);
  }

  const { error: updateError } = await admin.auth.admin.updateUserById(userData.user.id, { password: newPassword });
  if (updateError) {
    console.error("[portal-account-password] update failed", updateError.message);
    return json({ ok: false, error: "We could not change your password. Please try again." }, 500);
  }
  // Keep this session and revoke every other one, so a leaked password cannot
  // leave someone else signed in.
  const { error: revokeError } = await supabase.auth.signOut({ scope: "others" });
  if (revokeError) {
    console.error(
      "[portal-account-password] could not revoke other sessions",
      revokeError.message,
    );
  }
  return json({ ok: true });
}
