import type { NextResponse } from "next/server";

import { parseWeekQuery } from "@/lib/attendance/requests";
import { getClassWeek } from "@/lib/server/attendance";
import { utcToday } from "@/lib/dates";
import { json } from "@/lib/server/http";
import { resolveSchoolAccess } from "@/lib/server/school-access";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * One class's attendance book for a week (D-030, D-039).
 *
 * Returns each Mon–Fri day with its holiday/midterm state, its session (once
 * opened) and its real present counts, plus the school-wide cumulative
 * "times open" for the term through this week. Behind `attendance.read`.
 */
export async function GET(request: Request): Promise<NextResponse> {
  const supabase = await createSupabaseServerClient();

  const access = await resolveSchoolAccess(supabase, "attendance.read");
  if (!access.ok) {
    return json({ ok: false, error: access.message }, access.status);
  }

  const parsed = parseWeekQuery(new URL(request.url).searchParams);
  if (!parsed.ok) {
    return json({ ok: false, error: parsed.message }, 400);
  }

  const week = await getClassWeek({
    supabase,
    schoolId: access.schoolId,
    classId: parsed.value.classId,
    termId: parsed.value.termId,
    weekStart: parsed.value.weekStart,
    today: utcToday(),
  });

  if (week === null) {
    return json({ ok: false, error: "The class could not be found." }, 404);
  }

  return json({ ok: true, week });
}
