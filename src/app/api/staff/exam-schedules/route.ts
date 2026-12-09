import type { NextResponse } from "next/server";

import { listExamSchedules } from "@/lib/server/academics-exams";
import { json } from "@/lib/server/http";
import { resolveSchoolAccess } from "@/lib/server/school-access";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET(request: Request): Promise<NextResponse> {
  const supabase = await createSupabaseServerClient();

  const access = await resolveSchoolAccess(supabase, "academic.read");
  if (!access.ok) {
    return json({ ok: false, error: access.message }, access.status);
  }

  const url = new URL(request.url);
  const termId = url.searchParams.get("termId");

  const schedules = await listExamSchedules(supabase, access.schoolId, termId);
  if (schedules === null) {
    return json(
      { ok: false, error: "The exam schedules could not be loaded." },
      500,
    );
  }

  return json({ ok: true, schedules });
}
