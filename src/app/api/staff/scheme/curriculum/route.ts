import type { NextResponse } from "next/server";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { loadStaffContext } from "@/lib/server/staff-context";
import { json } from "@/lib/server/http";
import { getCurriculumLevel, gesLevelToCurriculumLevel } from "@/lib/curriculum/loader";

/**
 * Returns the curriculum strand/sub-strand hierarchy for a class level and
 * subject, loaded from docs/by-class/ (no content standards are exposed).
 *
 * Query params:
 *   classId  - class row id (used to resolve ges_level -> curriculum level)
 *   subject  - subject name (exact match, case-insensitive)
 */
export async function GET(request: Request): Promise<NextResponse> {
  const supabase = await createSupabaseServerClient();
  const context = await loadStaffContext(supabase);
  if (!context) {
    return json({ ok: false, error: "Not signed in." }, 401);
  }
  if (context.role !== "teacher") {
    return json({ ok: false, error: "Scheme of Work is teacher-only." }, 403);
  }

  const url = new URL(request.url);
  const classId = url.searchParams.get("classId");
  const subject = url.searchParams.get("subject");
  if (!classId || !subject) {
    return json({ ok: false, error: "classId and subject are required." }, 400);
  }

  // Resolve the class to confirm it belongs to the caller's school and to read
  // its ges_level for curriculum-level mapping.
  const { data: klass, error: classError } = await supabase
    .from("classes")
    .select("id, ges_level")
    .eq("id", classId)
    .eq("school_id", context.schoolId)
    .maybeSingle();

  if (classError || !klass) {
    return json({ ok: false, error: "Class not found." }, 404);
  }

  const curriculumLevel = gesLevelToCurriculumLevel(klass.ges_level ?? null);
  if (!curriculumLevel) {
    return json({
      ok: false,
      error: `No curriculum data for level ${klass.ges_level ?? "unspecified"}.`,
    }, 404);
  }

  const levelData = getCurriculumLevel(curriculumLevel);
  if (!levelData) {
    return json({ ok: false, error: "Curriculum level not available." }, 404);
  }

  const subjectData = levelData.subjects.find(
    (s) => s.subject.toLowerCase() === subject.toLowerCase(),
  );
  if (!subjectData) {
    return json({ ok: false, error: "Subject not found for this level." }, 404);
  }

  return json({
    ok: true,
    level: levelData.level,
    subject: subjectData.subject,
    strands: subjectData.strands.map((strand) => ({
      strand_number: strand.strand_number,
      strand_name: strand.strand_name,
      sub_strands: strand.sub_strands.map((sub) => ({
        sub_strand_number: sub.sub_strand_number,
        sub_strand_name: sub.sub_strand_name,
      })),
    })),
  });
}
