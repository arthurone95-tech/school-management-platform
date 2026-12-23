import type { NextResponse } from "next/server";

import { switchTeacherClass, type SubjectAssignmentInput } from "@/lib/server/administration";
import { json } from "@/lib/server/http";
import { resolveSchoolAccess } from "@/lib/server/school-access";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const REASON_STATUS = { not_found: 404, invalid: 400, other: 500 } as const;

/**
 * Moves a teacher from one class to another (assignment.manage).
 *
 * `mode` is required only when the target class already has a class teacher:
 * `add` keeps both, `swap` exchanges the two teachers. The school always comes
 * from the caller's membership, never from the request.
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
  const fromClassId = typeof record.fromClassId === "string" ? record.fromClassId : "";
  const toClassId = typeof record.toClassId === "string" ? record.toClassId : "";
  const mode =
    record.mode === "add" || record.mode === "swap" ? record.mode : null;

  if (
    !UUID_PATTERN.test(membershipId) ||
    !UUID_PATTERN.test(fromClassId) ||
    !UUID_PATTERN.test(toClassId)
  ) {
    return json({ ok: false, error: "Invalid request." }, 400);
  }

  // Optional subject selection for the target class. An empty array means
  // "all subjects"; omitted keeps the old behaviour (move the old rows).
  let subjects: SubjectAssignmentInput[] | undefined;
  if (record.subjects !== undefined) {
    if (!Array.isArray(record.subjects)) {
      return json({ ok: false, error: "Invalid subjects." }, 400);
    }
    subjects = [];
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
  }

  const result = await switchTeacherClass({
    supabase,
    schoolId: access.schoolId,
    membershipId,
    fromClassId,
    toClassId,
    mode,
    ...(subjects !== undefined ? { subjects } : {}),
  });
  if (!result.ok) {
    return json({ ok: false, error: result.message }, REASON_STATUS[result.reason]);
  }
  return json({ ok: true, swapped: result.swapped });
}
