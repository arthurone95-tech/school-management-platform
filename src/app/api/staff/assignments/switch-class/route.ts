import type { NextResponse } from "next/server";

import { switchTeacherClass, type SubjectAssignmentInput } from "@/lib/server/administration";
import { json } from "@/lib/server/http";
import { resolveSchoolAccess } from "@/lib/server/school-access";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const REASON_STATUS = { not_found: 404, invalid: 400, other: 500 } as const;

type ParsedSubjects =
  | { readonly ok: true; readonly value: SubjectAssignmentInput[] | undefined }
  | { readonly ok: false };

function parseSubjects(value: unknown): ParsedSubjects {
  if (value === undefined) return { ok: true, value: undefined };
  if (!Array.isArray(value)) return { ok: false };
  const subjects: SubjectAssignmentInput[] = [];
  for (const entry of value) {
    if (typeof entry !== "object" || entry === null) return { ok: false };
    const item = entry as Record<string, unknown>;
    const subjectId = typeof item.subjectId === "string" ? item.subjectId : null;
    const subjectName =
      typeof item.subjectName === "string" ? item.subjectName.trim() : null;
    if (subjectId !== null && !UUID_PATTERN.test(subjectId)) return { ok: false };
    if (!subjectId && !subjectName) return { ok: false };
    subjects.push({ subjectId, subjectName: subjectName || null });
  }
  return { ok: true, value: subjects };
}

/**
 * Switches a class teacher to another class (assignment.manage).
 *
 * There is exactly one class teacher per class. `checkOnly` is a read-only
 * preflight that reports an existing target teacher so the dialog can ask for a
 * swap and the subjects of both classes. `swap: true` performs the exchange.
 * The school always comes from the caller's membership, never the request.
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

  if (
    !UUID_PATTERN.test(membershipId) ||
    !UUID_PATTERN.test(fromClassId) ||
    !UUID_PATTERN.test(toClassId)
  ) {
    return json({ ok: false, error: "Invalid request." }, 400);
  }

  const subjects = parseSubjects(record.subjects);
  const swapSubjects = parseSubjects(record.swapSubjects);
  if (!subjects.ok || !swapSubjects.ok) {
    return json({ ok: false, error: "Invalid subjects." }, 400);
  }

  const result = await switchTeacherClass({
    supabase,
    schoolId: access.schoolId,
    membershipId,
    fromClassId,
    toClassId,
    swap: record.swap === true,
    checkOnly: record.checkOnly === true,
    ...(subjects.value !== undefined ? { subjects: subjects.value } : {}),
    ...(swapSubjects.value !== undefined
      ? { swapSubjects: swapSubjects.value }
      : {}),
  });
  if (!result.ok) {
    return json({ ok: false, error: result.message }, REASON_STATUS[result.reason]);
  }
  return json({
    ok: true,
    swapped: result.swapped,
    ...(result.conflict ? { conflict: result.conflict } : {}),
  });
}
