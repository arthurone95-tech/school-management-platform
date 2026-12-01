import type { NextResponse } from "next/server";

import { loadSchemeContext } from "@/lib/server/scheme";
import { json } from "@/lib/server/http";
import {
  createSchemeStrand,
  listSchemeStrands,
} from "@/lib/server/scheme";

export async function GET(request: Request): Promise<NextResponse> {
  const ctx = await loadSchemeContext();
  if (!ctx) {
    return json({ ok: false, error: "Not authorised." }, 403);
  }

  const url = new URL(request.url);
  const academicYearId = url.searchParams.get("academicYearId") || undefined;
  const termId = url.searchParams.get("termId") || undefined;
  const classId = url.searchParams.get("classId") || undefined;
  const subjectId = url.searchParams.get("subjectId") || undefined;

  const result = await listSchemeStrands({
    schoolId: ctx.schoolId,
    teacherId: ctx.teacherId,
    academicYearId,
    termId,
    classId,
    subjectId,
  });
  if (!result.ok) {
    return json({ ok: false, error: result.error }, 400);
  }
  return json({ ok: true, strands: result.strands });
}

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
    subjectId,
    strandNumber,
    strandName,
    subStrandNumber,
    subStrandName,
    weekRange,
    note,
  } = body as {
    academicYearId?: string;
    termId?: string;
    classId?: string;
    subjectId?: string;
    strandNumber?: unknown;
    strandName?: unknown;
    subStrandNumber?: unknown;
    subStrandName?: unknown;
    weekRange?: string;
    note?: string;
  };

  if (
    typeof strandNumber !== "number" ||
    typeof strandName !== "string" ||
    typeof subStrandNumber !== "number" ||
    typeof subStrandName !== "string"
  ) {
    return json(
      { ok: false, error: "strandNumber, strandName, subStrandNumber and subStrandName are required." },
      400,
    );
  }

  const result = await createSchemeStrand({
    schoolId: ctx.schoolId,
    teacherId: ctx.teacherId,
    academicYearId,
    termId,
    classId,
    subjectId,
    strandNumber,
    strandName: strandName.trim(),
    subStrandNumber,
    subStrandName: subStrandName.trim(),
    weekRange: weekRange?.trim() || null,
    note: note?.trim() || null,
  });
  if (!result.ok) {
    return json({ ok: false, error: result.error }, 400);
  }
  return json({ ok: true, strand: result.strand }, 201);
}
