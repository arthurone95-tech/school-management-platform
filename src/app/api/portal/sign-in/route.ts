import { NextResponse, type NextRequest } from "next/server";

import {
  PORTAL_SCHOOL_CODE_COOKIE,
  PORTAL_SCHOOL_CODE_COOKIE_MAX_AGE,
} from "@/lib/portal/school-code-cookie";
import {
  parseSignInInput,
  SIGN_IN_FAILURE_MESSAGE,
} from "@/lib/portal/requests";
import { rateLimitKey, signInLimiter } from "@/lib/portal/rate-limit";
import { resolvePortalAccount } from "@/lib/server/portal-accounts";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Student sign-in: school code + username + password (D-020).
 *
 * A student supplies no email address. The server resolves (school code,
 * username) to the internal account identifier through the protected mapping,
 * then asks Supabase Auth to verify the password and issue the session. The
 * session cookies are stored exactly as for any Supabase session.
 *
 * The response is uniform on failure so it cannot be used to discover valid
 * school codes or usernames. On success the verified school code is remembered
 * in a long-lived, HttpOnly browser cookie so returning users only enter their
 * username and password.
 */

function clientAddress(request: NextRequest): string | null {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0]?.trim() ?? null;
  }
  return request.headers.get("x-real-ip");
}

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
    return json({ ok: false, error: SIGN_IN_FAILURE_MESSAGE }, 400);
  }

  const parsed = parseSignInInput(body);
  if (!parsed.ok) {
    return json({ ok: false, error: parsed.message }, 400);
  }

  const { schoolCode, username, password } = parsed.value;

  const decision = signInLimiter.check(
    rateLimitKey(
      "sign-in",
      clientAddress(request),
      `${schoolCode}:${username}`,
    ),
  );
  if (!decision.allowed) {
    return json(
      {
        ok: false,
        error: "Too many attempts. Please wait a moment and try again.",
      },
      429,
    );
  }

  let account;
  try {
    account = await resolvePortalAccount(createSupabaseAdminClient(), {
      schoolCode,
      username,
    });
  } catch {
    return json({ ok: false, error: SIGN_IN_FAILURE_MESSAGE }, 500);
  }

  if (!account) {
    return json({ ok: false, error: SIGN_IN_FAILURE_MESSAGE }, 401);
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: account.internalIdentifier,
    password,
  });

  if (error) {
    const message = (error.message ?? "").toLowerCase();
    const invalidCredentials =
      error.status === 400 ||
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
    return json({ ok: false, error: SIGN_IN_FAILURE_MESSAGE }, 401);
  }

  const response = json({ ok: true, portal: "/portal" }, 200);
  response.cookies.set({
    name: PORTAL_SCHOOL_CODE_COOKIE,
    value: schoolCode,
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: PORTAL_SCHOOL_CODE_COOKIE_MAX_AGE,
  });
  return response;
}
