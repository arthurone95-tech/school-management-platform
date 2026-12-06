import type { NextResponse } from "next/server";

import { loadSchemeContext } from "@/lib/server/scheme";
import { json } from "@/lib/server/http";
import { clearSchemeStrands } from "@/lib/server/scheme";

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
    academicYearId,
    termId,
    classId,
    subjectName,
  } = body as {
    academicYearId?: string;
    termId?: string;
    classId?: string;
    subjectName?: string;
  };

  if (!academicYearId || !termId || !classId || !subjectName?.trim()) {
    return json(
      { ok: false, error: "Choose a term, class and subject first." },
      400,
    );
  }

  const result = await clearSchemeStrands({
    schoolId: ctx.schoolId,
    teacherId: ctx.teacherId,
    academicYearId,
    termId,
    classId,
    subjectName: subjectName.trim(),
  });
  if (!result.ok) {
    return json({ ok: false, error: result.error }, 400);
  }
  return json({ ok: true });
}
