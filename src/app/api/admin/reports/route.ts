import type { NextRequest, NextResponse } from "next/server";

import {
  clientAddressFromHeaders,
  consumeRateLimit,
  hashRateLimitKey,
  RATE_LIMITS,
  retryAfterMessage,
} from "@/lib/security/rate-limit";
import { sendSupportReportEmail } from "@/lib/server/email";
import { json } from "@/lib/server/http";
import { resolveSchoolAccess } from "@/lib/server/school-access";
import { loadStaffContext } from "@/lib/server/staff-context";
import {
  createSupportReport,
  parseSupportReportInput,
} from "@/lib/server/support-reports";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Technical issue reports (D-048).
 *
 * Administrator-only. The school and the reporter come from the verified
 * session via `resolveSchoolAccess`; the request body carries only the issue
 * and the affected page. The row is written on the caller's session client so
 * Row Level Security remains the boundary.
 *
 * After the row is stored, the report is emailed to the platform team through
 * `sendSupportReportEmail`. A delivery failure never discards the stored
 * report; the response tells the page whether the email went out so the
 * administrator can fall back to the contact details shown on the page.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const supabase = await createSupabaseServerClient();

  const access = await resolveSchoolAccess(supabase, "school.manage");
  if (!access.ok) {
    return json({ ok: false, error: access.message }, access.status);
  }

  if (access.role !== "school_administrator") {
    return json(
      { ok: false, error: "Only school administrators can report an issue." },
      403,
    );
  }

  const ip = clientAddressFromHeaders(request.headers);
  try {
    const limit = await consumeRateLimit({
      key: hashRateLimitKey(["support-report-ip", ip, access.userId]),
      limit: RATE_LIMITS.reportPerIp.limit,
      windowSeconds: RATE_LIMITS.reportPerIp.windowSeconds,
    });
    if (!limit.allowed) {
      return json(
        { ok: false, error: retryAfterMessage(limit.retryAfterSeconds) },
        429,
      );
    }
  } catch (error) {
    console.error("[admin-reports] rate limit unavailable", error);
    return json({ ok: false, error: "Please try again in a minute." }, 503);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Invalid request body." }, 400);
  }

  const parsed = parseSupportReportInput(body);
  if (!parsed.ok) {
    return json({ ok: false, error: parsed.message }, 400);
  }

  const created = await createSupportReport({
    supabase,
    schoolId: access.schoolId,
    createdBy: access.userId,
    report: parsed.value,
  });

  if (!created.ok) {
    return json({ ok: false, error: created.message }, 500);
  }

  const context = await loadStaffContext(supabase);
  const delivery = await sendSupportReportEmail({
    schoolName: context?.schoolName ?? "Unknown school",
    schoolId: access.schoolId,
    reporterEmail: context?.email || null,
    reporterId: access.userId,
    issue: parsed.value.issue,
    affectedPage: parsed.value.affectedPage,
    submittedAt: new Date().toISOString(),
  });

  if (!delivery.ok) {
    // Log only the report id and the failure class: the report text and the
    // provider's response may contain personal or operational detail.
    console.warn("Support report email not delivered", {
      reportId: created.id,
      reason: delivery.reason,
    });
  }

  return json({ ok: true, reportId: created.id, notified: delivery.ok }, 201);
}
