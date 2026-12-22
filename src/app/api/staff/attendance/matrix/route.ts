import type { NextResponse } from "next/server";

import { parseWeekQuery } from "@/lib/attendance/requests";
import { getClassAttendanceMatrix } from "@/lib/server/attendance";
import { json } from "@/lib/server/http";
import { resolveSchoolAccess } from "@/lib/server/school-access";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Read-only weekly attendance matrix for school owners and administrators.
 *
 * Returns learners as rows and Monday–Friday as columns with each day's saved
 * status. It never writes attendance; teachers keep using the register routes.
 * Behind `attendance.report`, which teachers do not hold.
 */
export async function GET(request: Request): Promise<NextResponse> {
  const supabase = await createSupabaseServerClient();

  const access = await resolveSchoolAccess(supabase, "attendance.report");
  if (!access.ok) {
    return json({ ok: false, error: access.message }, access.status);
  }

  const parsed = parseWeekQuery(new URL(request.url).searchParams);
  if (!parsed.ok) {
    return json({ ok: false, error: parsed.message }, 400);
  }

  const matrix = await getClassAttendanceMatrix({
    supabase,
    schoolId: access.schoolId,
    classId: parsed.value.classId,
    weekStart: parsed.value.weekStart,
  });

  if (matrix === null) {
    return json({ ok: false, error: "The class could not be found." }, 404);
  }

  return json({ ok: true, matrix });
}
