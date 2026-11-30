import type { NextResponse } from "next/server";

import { getTermReport } from "@/lib/server/term-report";
import { json } from "@/lib/server/http";
import { resolveSchoolAccess } from "@/lib/server/school-access";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value.trim());
}

export async function POST(request: Request): Promise<NextResponse> {
  const supabase = await createSupabaseServerClient();
  const access = await resolveSchoolAccess(supabase, "report.read");
  if (!access.ok) {
    return json({ ok: false, error: access.message }, access.status);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Invalid request body." }, 400);
  }

  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return json({ ok: false, error: "Invalid request body." }, 400);
  }

  const record = body as Record<string, unknown>;
  const learnerId = record["learnerId"];
  const termId = record["termId"];
  if (!isUuid(learnerId) || !isUuid(termId)) {
    return json({ ok: false, error: "Invalid learner or term." }, 400);
  }

  const report = await getTermReport({
    supabase,
    schoolId: access.schoolId,
    learnerId: learnerId.trim(),
    termId: termId.trim(),
  });

  if (!report) {
    return json({ ok: false, error: "The report card could not be loaded." }, 404);
  }

  return json({ ok: true, report });
}