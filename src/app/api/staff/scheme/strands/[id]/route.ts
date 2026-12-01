import type { NextResponse } from "next/server";

import { loadSchemeContext } from "@/lib/server/scheme";
import { json } from "@/lib/server/http";
import {
  deleteSchemeStrand,
  updateSchemeStrand,
} from "@/lib/server/scheme";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const ctx = await loadSchemeContext();
  if (!ctx) {
    return json({ ok: false, error: "Not authorised." }, 403);
  }

  const { id } = await params;
  if (!id) {
    return json({ ok: false, error: "Strand id is required." }, 400);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Invalid request body." }, 400);
  }

  const {
    completed,
    completedAt,
    weekRange,
    note,
  } = body as {
    completed?: boolean;
    completedAt?: string | null;
    weekRange?: string | null;
    note?: string | null;
  };

  const result = await updateSchemeStrand({
    strandId: id,
    schoolId: ctx.schoolId,
    teacherId: ctx.teacherId,
    completed,
    completedAt,
    weekRange: weekRange?.trim() || null,
    note: note?.trim() || null,
  });
  if (!result.ok) {
    return json({ ok: false, error: result.error }, 400);
  }
  return json({ ok: true, strand: result.strand });
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const ctx = await loadSchemeContext();
  if (!ctx) {
    return json({ ok: false, error: "Not authorised." }, 403);
  }

  const { id } = await params;
  if (!id) {
    return json({ ok: false, error: "Strand id is required." }, 400);
  }

  const result = await deleteSchemeStrand({
    strandId: id,
    schoolId: ctx.schoolId,
    teacherId: ctx.teacherId,
  });
  if (!result.ok) {
    return json({ ok: false, error: result.error }, 400);
  }
  return json({ ok: true });
}
