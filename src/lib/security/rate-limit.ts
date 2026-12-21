/**
 * DB-backed rate limiting (Batch 1, Task 2).
 *
 * Uses a Postgres function (service_role only) so limits hold across serverless
 * instances. Keys are hashed with a server secret (RATE_LIMIT_SALT) before they
 * are sent to the database. On credential endpoints, callers MUST fail closed
 * when the limiter cannot be reached.
 */

import "server-only";

import { createHash } from "node:crypto";

import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export interface RateLimitDecision {
  readonly allowed: boolean;
  readonly retryAfterSeconds: number;
}

export class RateLimitUnavailableError extends Error {
  constructor(message = "Rate limiter unavailable.") {
    super(message);
    this.name = "RateLimitUnavailableError";
  }
}

function getSalt(): string {
  const salt = process.env.RATE_LIMIT_SALT;
  if (!salt) {
    if (process.env.NODE_ENV === "production") {
      throw new Error(
        "RATE_LIMIT_SALT is not configured. Add it to the server environment (see .env.example).",
      );
    }
    // Safe local/test fallback only. Production must set RATE_LIMIT_SALT.
    return "dev-rate-limit-salt-not-for-production";
  }
  return salt;
}

export function hashRateLimitKey(parts: readonly string[]): string {
  const salt = getSalt();
  const payload = parts.map((part) => part.trim().toLowerCase()).join("\u0000");
  return createHash("sha256").update(salt).update("\u0000").update(payload).digest("hex");
}

/**
 * Resolve the client network address for rate limiting.
 *
 * Prefer platform-provided headers that are not client-controlled:
 * - x-vercel-forwarded-for (set by Vercel)
 * - x-real-ip
 *
 * Do NOT trust the first value of x-forwarded-for (client can spoof it).
 */
export function clientAddressFromHeaders(headers: Headers): string {
  const vercel = headers.get("x-vercel-forwarded-for");
  if (vercel) {
    const first = vercel.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = headers.get("x-real-ip");
  if (realIp && realIp.trim()) return realIp.trim();
  // Last resort: take the *rightmost* x-forwarded-for value (closest proxy),
  // not the leftmost client-supplied one.
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const parts = forwarded.split(",").map((p) => p.trim()).filter(Boolean);
    const last = parts[parts.length - 1];
    if (last) return last;
  }
  return "unknown";
}

export async function consumeRateLimit(params: {
  key: string;
  limit: number;
  windowSeconds: number;
}): Promise<RateLimitDecision> {
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.rpc("consume_rate_limit", {
    p_key_hash: params.key,
    p_limit: params.limit,
    p_window_seconds: params.windowSeconds,
  });

  if (error) {
    throw new RateLimitUnavailableError(error.message);
  }

  const row = Array.isArray(data) ? data[0] : data;
  if (!row || typeof row.allowed !== "boolean") {
    throw new RateLimitUnavailableError("Invalid rate limit response.");
  }

  return {
    allowed: row.allowed === true,
    retryAfterSeconds: Math.max(0, Number(row.retry_after_seconds ?? 60) || 60),
  };
}

export async function recordRateLimitEvent(key: string): Promise<void> {
  const admin = createSupabaseAdminClient();
  const { error } = await admin.rpc("record_rate_limit_event", { p_key_hash: key });
  if (error) {
    throw new RateLimitUnavailableError(error.message);
  }
}

export async function countRateLimitEvents(params: {
  key: string;
  windowSeconds: number;
}): Promise<{ count: number; newestAt: string | null }> {
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.rpc("count_rate_limit_events", {
    p_key_hash: params.key,
    p_window_seconds: params.windowSeconds,
  });
  if (error) throw new RateLimitUnavailableError(error.message);
  const row = Array.isArray(data) ? data[0] : data;
  return {
    count: Math.max(0, Number(row?.event_count ?? 0) || 0),
    newestAt: typeof row?.newest_at === "string" ? row.newest_at : null,
  };
}

const PROGRESSIVE_LOCKOUT_SECONDS = [60, 120, 300, 900] as const;

/**
 * Progressive lockout based on recent failed attempts on one account key.
 * After 5 failures: 1 min, 6: 2 min, 7: 5 min, 8+: 15 min.
 * Returns retryAfterSeconds > 0 when locked.
 */
export async function progressiveLockoutRetryAfter(params: {
  failureKey: string;
  windowSeconds: number;
}): Promise<number> {
  const { count, newestAt } = await countRateLimitEvents({
    key: params.failureKey,
    windowSeconds: params.windowSeconds,
  });
  if (count < 5 || !newestAt) return 0;
  const index = Math.min(count - 5, PROGRESSIVE_LOCKOUT_SECONDS.length - 1);
  const waitSeconds = PROGRESSIVE_LOCKOUT_SECONDS[index];
  const newestMs = Date.parse(newestAt);
  if (Number.isNaN(newestMs)) return waitSeconds;
  const elapsedSeconds = Math.floor((Date.now() - newestMs) / 1000);
  return Math.max(0, waitSeconds - elapsedSeconds);
}

export function retryAfterMessage(seconds: number): string {
  const mins = Math.max(1, Math.ceil(seconds / 60));
  return mins === 1
    ? "Too many attempts. Please try again in about a minute."
    : `Too many attempts. Please try again in about ${mins} minutes.`;
}

export const RATE_LIMITS = {
  signInPerIp: { limit: 10, windowSeconds: 10 * 60 },
  signInPerAccount: { limit: 5, windowSeconds: 15 * 60 },
  activationPerIp: { limit: 10, windowSeconds: 10 * 60 },
  invitationPerIp: { limit: 10, windowSeconds: 10 * 60 },
  passwordChangePerIp: { limit: 10, windowSeconds: 10 * 60 },
  passwordChangePerAccount: { limit: 5, windowSeconds: 15 * 60 },
  reportPerIp: { limit: 10, windowSeconds: 10 * 60 },
} as const;
