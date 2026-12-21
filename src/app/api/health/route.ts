import { NextResponse, type NextRequest } from "next/server";

import {
  clientAddressFromHeaders,
  consumeRateLimit,
  hashRateLimitKey,
} from "@/lib/security/rate-limit";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

/**
 * Liveness/keep-alive probe (Batch 1, Task 6).
 *
 * The free database plan can pause after a period of inactivity, so a Vercel
 * cron calls this once a day. It needs no login, is rate limited, runs one
 * trivial query and also purges old rate-limit events.
 *
 * The response never includes version numbers, environment names or error
 * details: only `{ "ok": true }` on success.
 */
export const dynamic = "force-dynamic";

const noStore = { "Cache-Control": "no-store" } as const;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const ip = clientAddressFromHeaders(request.headers);
  try {
    const limit = await consumeRateLimit({
      key: hashRateLimitKey(["health", ip]),
      limit: 20,
      windowSeconds: 60,
    });
    if (!limit.allowed) {
      return NextResponse.json({ ok: false }, { status: 429, headers: noStore });
    }
  } catch {
    return NextResponse.json({ ok: false }, { status: 503, headers: noStore });
  }

  try {
    const admin = createSupabaseAdminClient();
    const { error } = await admin
      .from("schools")
      .select("id", { head: true, count: "exact" })
      .limit(1);
    if (error) {
      return NextResponse.json({ ok: false }, { status: 503, headers: noStore });
    }

    // Best effort: a purge failure must not make the probe unhealthy.
    await admin.rpc("purge_rate_limit_events", { p_older_than_seconds: 86400 });

    return NextResponse.json({ ok: true }, { headers: noStore });
  } catch {
    return NextResponse.json({ ok: false }, { status: 503, headers: noStore });
  }
}
