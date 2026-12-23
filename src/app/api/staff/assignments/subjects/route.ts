import type { NextResponse } from "next/server";

import {
  setTeacherSubjects,
  type SubjectAssignmentInput,
} from "@/lib/server/administration";
import { json } from "@/lib/server/http";
import { resolveSchoolAccess } from "@/lib/server/school-access";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const REASON_STATUS = { not_found: 404, invalid: 400, other: 500 } as const;

/**
 * Replaces the subjects one teacher teaches in one class (assignment.manage).
 * Early-years classes are refused because their class teacher covers every
 * learning area.
 */
export async function POST(request: Request): Promise<NextResponse> {
  const supabase = await createSupabaseServerClient();
  const access = await resolveSchoolAccess(supabase, "assignment.manage");
  if (!access.ok) {
    return json({ ok: false, error: access.message }, access.status);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Invalid request body." }, 400);
  }
  const record =
    typeof body === "object" && body !== null
      ? (body as Record<string, unknown>)
      : {};
  const membershipId = typeof record.membershipId === "string" ? record.membershipId : "";
  const classId = typeof record.classId === "string" ? record.classId : "";
  if (!UUID_PATTERN.test(membershipId) || !UUID_PATTERN.test(classId)) {
    return json({ ok: false, error: "Invalid request." }, 400);
  }
  if (!Array.isArray(record.subjects)) {
    return json({ ok: false, error: "Invalid subjects." }, 400);
  }

  const subjects: SubjectAssignmentInput[] = [];
  for (const entry of record.subjects) {
    if (typeof entry !== "object" || entry === null) {
      return json({ ok: false, error: "Invalid subjects." }, 400);
    }
    const item = entry as Record<string, unknown>;
    const subjectId = typeof item.subjectId === "string" ? item.subjectId : null;
    const subjectName =
      typeof item.subjectName === "string" ? item.subjectName.trim() : null;
    if (subjectId !== null && !UUID_PATTERN.test(subjectId)) {
      return json({ ok: false, error: "Invalid subjects." }, 400);
    }
    if (!subjectId && !subjectName) {
      return json({ ok: false, error: "Invalid subjects." }, 400);
    }
    subjects.push({ subjectId, subjectName: subjectName || null });
  }

  const result = await setTeacherSubjects({
    supabase,
    schoolId: access.schoolId,
    membershipId,
    classId,
    subjects,
  });
  if (!result.ok) {
    return json({ ok: false, error: result.message }, REASON_STATUS[result.reason]);
  }
  return json({ ok: true, saved: result.saved });
}
