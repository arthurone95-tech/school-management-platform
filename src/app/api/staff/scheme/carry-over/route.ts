import type { NextResponse } from "next/server";

import { loadSchemeContext } from "@/lib/server/scheme";
import { json } from "@/lib/server/http";
import { carryOverSchemeStrands } from "@/lib/server/scheme";

export async function POST(request: Request): Promise<NextResponse> {
  const ctx = await loadSchemeContext();
  if (!ctx) {
    return json({ ok: false, error: "Not authorised." }, 403);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Invalid request body." }, 400);
  }

  const {
    fromAcademicYearId,
    fromTermId,
    toAcademicYearId,
    toTermId,
    classId,
    subjectId,
  } = body as {
    fromAcademicYearId?: string;
    fromTermId?: string;
    toAcademicYearId?: string;
    toTermId?: string;
    classId?: string;
    subjectId?: string;
  };

  const result = await carryOverSchemeStrands({
    schoolId: ctx.schoolId,
    teacherId: ctx.teacherId,
    fromAcademicYearId: fromAcademicYearId || undefined,
    fromTermId: fromTermId || undefined,
    toAcademicYearId: toAcademicYearId || undefined,
    toTermId: toTermId || undefined,
    classId: classId || undefined,
    subjectId: subjectId || undefined,
  });
  if (!result.ok) {
    return json({ ok: false, error: result.error }, 400);
  }
  return json({ ok: true, count: result.count });
}
