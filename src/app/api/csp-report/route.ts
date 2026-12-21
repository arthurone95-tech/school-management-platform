import { NextResponse, type NextRequest } from "next/server";

import {
  clientAddressFromHeaders,
  consumeRateLimit,
  hashRateLimitKey,
} from "@/lib/security/rate-limit";

/**
 * Receives Content-Security-Policy violation reports (Batch 1, Task 4).
 *
 * The CSP runs in Report-Only mode first. Reports are untrusted input: this
 * route stores nothing, keeps no personal data, and only logs the violated
 * directive and the blocked origin so the policy can be tuned. Bodies larger
 * than 16 KB are ignored.
 */

const MAX_BODY_BYTES = 16 * 1024;

function readString(record: Record<string, unknown>, key: string): string | null {
  const value = record[key];
  return typeof value === "string" ? value.slice(0, 300) : null;
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const ip = clientAddressFromHeaders(request.headers);
  try {
    const limit = await consumeRateLimit({
      key: hashRateLimitKey(["csp-report", ip]),
      limit: 30,
      windowSeconds: 60,
    });
    if (!limit.allowed) {
      return new NextResponse(null, { status: 429 });
    }
  } catch {
    // Reporting must never break the page that sent it.
    return new NextResponse(null, { status: 204 });
  }

  const raw = await request.text().catch(() => "");
  if (raw.length === 0 || raw.length > MAX_BODY_BYTES) {
    return new NextResponse(null, { status: 204 });
  }

  try {
    const parsed = JSON.parse(raw) as unknown;
    const envelope =
      typeof parsed === "object" && parsed !== null
        ? (parsed as Record<string, unknown>)
        : {};
    const reportRaw = envelope["csp-report"] ?? envelope["body"] ?? envelope;
    const report =
      typeof reportRaw === "object" && reportRaw !== null
        ? (reportRaw as Record<string, unknown>)
        : {};

    const directive =
      readString(report, "violated-directive") ??
      readString(report, "effective-directive") ??
      "unknown";
    const blocked = readString(report, "blocked-uri") ?? "unknown";
    const documentUri = readString(report, "document-uri") ?? "unknown";

    // No cookies, no user id, no query string and no full page content.
    console.warn("[csp-report]", {
      directive,
      blocked,
      document: documentUri.split("?")[0],
    });
  } catch {
    // Malformed reports are dropped silently.
  }

  return new NextResponse(null, { status: 204 });
}
