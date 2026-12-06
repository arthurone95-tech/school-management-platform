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
    subjectName,
  } = body as {
    fromAcademicYearId?: string;
    fromTermId?: string;
    toAcademicYearId?: string;
    toTermId?: string;
    classId?: string;
    subjectName?: string;
  };

  if (
    !fromAcademicYearId ||
    !fromTermId ||
    !toAcademicYearId ||
    !toTermId ||
    !classId ||
    !subjectName?.trim()
  ) {
    return json(
      { ok: false, error: "Choose both terms, a class and a subject first." },
      400,
    );
  }

  const result = await carryOverSchemeStrands({
    schoolId: ctx.schoolId,
    teacherId: ctx.teacherId,
    fromAcademicYearId,
    fromTermId,
    toAcademicYearId,
    toTermId,
    classId,
    subjectName: subjectName.trim(),
  });
  if (!result.ok) {
    return json({ ok: false, error: result.error }, 400);
  }
  return json({ ok: true, count: result.count });
}
