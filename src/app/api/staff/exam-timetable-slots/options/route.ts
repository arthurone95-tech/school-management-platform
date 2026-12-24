import type { NextResponse } from "next/server";

import {
  examSubjectOptionsForClasses,
  sharedExamSubjectOptions,
} from "@/lib/server/exam-subjects";
import { json } from "@/lib/server/http";
import { resolveSchoolAccess } from "@/lib/server/school-access";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Subject choices for one or more classes' examination timetable slots.
 *
 * Returns `subjects` (those common to all selected classes) plus `classes`
 * with each class's own eligible subjects. When classes belong to different
 * curriculum groups, the caller uses each class's own list so an incompatible
 * subject cannot be chosen for a class.
 */
export async function GET(request: Request): Promise<NextResponse> {
  const supabase = await createSupabaseServerClient();

  const access = await resolveSchoolAccess(supabase, "academic.read");
  if (!access.ok) {
    return json({ ok: false, error: access.message }, access.status);
  }

  const params = new URL(request.url).searchParams;
  const rawIds = [
    ...params.getAll("classIds"),
    ...params.getAll("classId"),
  ]
    .flatMap((value) => value.split(","))
    .map((value) => value.trim())
    .filter((value) => value.length > 0);

  if (rawIds.length === 0) {
    return json({ ok: true, subjects: [], classes: [] });
  }

  const result = await examSubjectOptionsForClasses(
    supabase,
    access.schoolId,
    rawIds,
  );
  if (!result.ok) {
    return json(
      { ok: false, error: result.message },
      result.reason === "not_found" ? 404 : 500,
    );
  }

  const byClass: Record<string, { id: string | null; name: string; value: string }[]> = {};
  for (const klass of result.classes) {
    byClass[klass.id] = klass.subjects.map(({ id, name, value }) => ({
      id,
      name,
      value,
    }));
  }

  return json({
    ok: true,
    subjects: sharedExamSubjectOptions(result.classes).map(
      ({ id, name, value }) => ({ id, name, value }),
    ),
    classes: result.classes,
    byClass,
  });
}
