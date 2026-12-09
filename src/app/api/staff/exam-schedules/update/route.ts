import type { NextResponse } from "next/server";

import { json } from "@/lib/server/http";
import { resolveSchoolAccess } from "@/lib/server/school-access";
import { setExamScheduleStatus } from "@/lib/server/academics-exams";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const REASON_STATUS: Record<
  "not_found" | "duplicate" | "invalid" | "other",
  number
> = {
  not_found: 404,
  duplicate: 409,
  invalid: 400,
  other: 500,
};

const ALLOWED_STATUSES = ["DRAFT", "PUBLISHED"] as const;

export async function POST(request: Request): Promise<NextResponse> {
  const supabase = await createSupabaseServerClient();

  const access = await resolveSchoolAccess(supabase, "academic.manage");
  if (!access.ok) {
    return json({ ok: false, error: access.message }, access.status);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Invalid request body." }, 400);
  }

  const record = body as Record<string, unknown> | null;
  const scheduleId =
    typeof record?.scheduleId === "string" ? record.scheduleId.trim() : null;
  if (scheduleId === null || scheduleId.length === 0) {
    return json({ ok: false, error: "Invalid schedule ID." }, 400);
  }

  const status = typeof record?.status === "string" ? record.status : null;
  if (
    status === null ||
    !ALLOWED_STATUSES.includes(status as (typeof ALLOWED_STATUSES)[number])
  ) {
    return json({ ok: false, error: "Choose either DRAFT or PUBLISHED." }, 400);
  }

  const result = await setExamScheduleStatus({
    supabase,
    schoolId: access.schoolId,
    scheduleId,
    status,
  });

  if (!result.ok) {
    return json(
      { ok: false, error: result.message },
      REASON_STATUS[result.reason],
    );
  }

  return json({ ok: true, schedule: result.schedule });
}
