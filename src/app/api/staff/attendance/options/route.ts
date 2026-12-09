import type { NextResponse } from "next/server";

import {
  listAttendanceClasses,
  listAttendanceTerms,
  listClassSubjects,
} from "@/lib/server/attendance";
import { json } from "@/lib/server/http";
import { resolveSchoolAccess } from "@/lib/server/school-access";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * The pickers for taking attendance (D-030, D-039).
 *
 * `GET` returns the classes the caller may take attendance for and, when a
 * `classId` is given, the subjects they may use in that class. It also returns
 * the term calendar so the weekly book can show "Times Open".
 *
 * This is deliberately *not* the same as `GET /api/staff/classes`: a teacher
 * holds no `class.read`, `subject.read` or `academic.read` (those stay
 * administrator-only), so this endpoint reads through `accessible_classes`,
 * `class_subjects` and `attendance_terms` (migrations 0007 and
 * 20261208000001). Those are `SECURITY DEFINER` and gated on
 * `can_access_class` / `attendance.read`, so a teacher sees the classes they are
 * assigned to and the calendar dates attendance needs, and nothing else.
 */

export async function GET(request: Request): Promise<NextResponse> {
  const supabase = await createSupabaseServerClient();

  const access = await resolveSchoolAccess(supabase, "attendance.read");
  if (!access.ok) {
    return json({ ok: false, error: access.message }, access.status);
  }

  const [classes, terms] = await Promise.all([
    listAttendanceClasses(supabase, access.schoolId),
    listAttendanceTerms(supabase, access.schoolId),
  ]);

  if (classes === null) {
    return json({ ok: false, error: "The classes could not be loaded." }, 500);
  }
  if (terms === null) {
    return json({ ok: false, error: "The terms could not be loaded." }, 500);
  }

  const classId = new URL(request.url).searchParams.get("classId");
  if (classId === null || classId.trim().length === 0) {
    return json({ ok: true, classes, subjects: [], terms });
  }

  const subjects = await listClassSubjects(
    supabase,
    access.schoolId,
    classId.trim(),
  );
  if (subjects === null) {
    return json({ ok: false, error: "The subjects could not be loaded." }, 500);
  }

  return json({ ok: true, classes, subjects, terms });
}
