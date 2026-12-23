import { NextResponse, type NextRequest } from "next/server";

import {
  clientAddressFromHeaders,
  consumeRateLimit,
  hashRateLimitKey,
  progressiveLockoutRetryAfter,
  RATE_LIMITS,
  recordRateLimitEvent,
  retryAfterMessage,
} from "@/lib/security/rate-limit";
import {
  parseStaffSignInInput,
  STAFF_SIGN_IN_FAILURE_MESSAGE,
} from "@/lib/staff/requests";
import { classifySignIn } from "@/lib/staff/membership";
import {
  activateMembership,
  findMembershipsForUser,
} from "@/lib/server/staff-accounts";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Staff sign-in: email + password (D-021, D-024).
 *
 * Staff authenticate with an email address directly against Supabase Auth. On
 * success the server resolves the caller's school membership and role; the
 * school is never taken from the request. An invited membership is activated
 * on the first confirmed sign-in (the invite email's confirmation link must
 * have been followed first, otherwise Supabase refuses the password sign-in).
 *
 * Failures are uniform so the endpoint cannot be used to discover which staff
 * accounts exist, and the path is rate-limited like the student portal.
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
    return json({ ok: false, error: STAFF_SIGN_IN_FAILURE_MESSAGE }, 400);
  }

  const parsed = parseStaffSignInInput(body);
  if (!parsed.ok) {
    return json({ ok: false, error: parsed.message }, 400);
  }

  const { email, password } = parsed.value;

  const ip = clientAddressFromHeaders(request.headers);
  const ipKey = hashRateLimitKey(["staff-sign-in-ip", ip]);
  const accountKey = hashRateLimitKey(["staff-sign-in-account", email]);
  const failureKey = hashRateLimitKey(["staff-sign-in-fail", email]);

  try {
    const [ipLimit, accountLimit] = await Promise.all([
      consumeRateLimit({
        key: ipKey,
        limit: RATE_LIMITS.signInPerIp.limit,
        windowSeconds: RATE_LIMITS.signInPerIp.windowSeconds,
      }),
      consumeRateLimit({
        key: accountKey,
        limit: RATE_LIMITS.signInPerAccount.limit,
        windowSeconds: RATE_LIMITS.signInPerAccount.windowSeconds,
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
    // Fail closed: without a working limiter, credential guessing is unprotected.
    console.error("[staff-sign-in] rate limit unavailable", error);
    return json({ ok: false, error: "Please try again in a minute." }, 503);
  }

  const supabase = await createSupabaseServerClient();
  const { data: signInData, error: signInError } =
    await supabase.auth.signInWithPassword({ email, password });

  if (signInError || !signInData.user) {
    // Operators need the real reason when someone reports "incorrect password".
    // The code and status are not secrets; no email or password is logged.
    console.error("Staff sign-in failed", {
      code: signInError?.code ?? null,
      status: signInError?.status ?? null,
    });

    // GoTrue checks the password before it checks confirmation, so this code
    // means the password was right but the account's email is unconfirmed.
    // Saying so does not reveal whether a password is valid to anyone else.
    if (signInError?.code === "email_not_confirmed") {
      return json(
        {
          ok: false,
          error:
            "Your account is not activated yet. Open your invitation link to set your password, or ask your administrator for a new one.",
        },
        403,
      );
    }

    const message = (signInError?.message ?? "").toLowerCase();
    const invalidCredentials =
      signInError?.status === 400 ||
      message.includes("invalid") ||
      message.includes("credentials");
    if (!invalidCredentials) {
      return json(
        {
          ok: false,
          error:
            "Could not reach the authentication service. Check your connection and try again.",
        },
        503,
      );
    }
    try {
      await recordRateLimitEvent(failureKey);
    } catch (error) {
      console.error("[staff-sign-in] failed to record sign-in failure", error);
      return json({ ok: false, error: "Please try again in a minute." }, 503);
    }
    return json({ ok: false, error: STAFF_SIGN_IN_FAILURE_MESSAGE }, 401);
  }

  const admin = createSupabaseAdminClient();
  const memberships = await findMembershipsForUser(admin, signInData.user.id);
  if (!memberships.ok) {
    return json({ ok: false, error: "Sign-in could not be completed." }, 500);
  }

  const outcome = classifySignIn(memberships.rows);

  switch (outcome.kind) {
    case "active":
      return json({ ok: true, role: outcome.membership.role }, 200);
    case "invited": {
      const activated = await activateMembership(
        admin,
        outcome.membership,
        signInData.user.id,
      );
      if (!activated) {
        return json(
          { ok: false, error: "Sign-in could not be completed." },
          500,
        );
      }
      return json({ ok: true, role: outcome.membership.role }, 200);
    }
    case "not-staff":
      return json(
        { ok: false, error: "This account is not a school staff member." },
        403,
      );
    case "denied": {
      const error =
        outcome.reason === "suspended"
          ? "This account has been suspended. Contact your school administrator to restore access."
          : outcome.reason === "revoked"
            ? "This account's access has been revoked. Contact your school administrator."
            : "This account's school access is not active.";
      return json({ ok: false, error }, 403);
    }
  }
}
