import type { NextResponse } from "next/server";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { loadStaffContext } from "@/lib/server/staff-context";
import { json } from "@/lib/server/http";
import {
  getCurriculumLevel,
  getCurriculumLevels,
  gesLevelToCurriculumLevel,
} from "@/lib/curriculum/loader";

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
  if (!classId) {
    return json({ ok: false, error: "classId is required." }, 400);
  }

  // Resolve the class through the gated helper (teachers cannot read the
  // classes table). It only ever returns classes of the caller's own school.
  const { data: classRows, error: classError } = await supabase.rpc(
    "scheme_classes",
    { target_school_id: context.schoolId },
  );
  const klass = ((classRows ?? []) as Array<{
    class_id: string;
    ges_level: string | null;
  }>).find((row) => row.class_id === classId);

  if (classError || !klass) {
    return json({ ok: false, error: "Class not found." }, 404);
  }

  // Crèche, Nursery 1 and Nursery 2 have no GES scheme strands. Rather than
  // borrowing the Kindergarten curriculum, offer a single "Others" subject so
  // the teacher can type their own strand and sub-strand.
  const levelKey = (klass.ges_level ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
  const isEarlyYearsCustom =
    levelKey === "creche" || levelKey === "nursery1" || levelKey === "nursery2";
  if (isEarlyYearsCustom) {
    const customSubject = "Others";
    if (!subject) {
      return json({
        ok: true,
        level: "Early years",
        subjects: [customSubject],
      });
    }
    if (subject.toLowerCase() !== customSubject.toLowerCase()) {
      return json(
        { ok: false, error: "Subject not found for this level." },
        404,
      );
    }
    return json({
      ok: true,
      level: "Early years",
      subject: customSubject,
      strands: [],
    });
  }

  // A class with no GES level yet can still be planned for: the teacher picks
  // the curriculum level on the screen. The level only selects static curriculum
  // files, so it carries no access to any school data.
  const requestedLevel = url.searchParams.get("level");
  const levels = getCurriculumLevels();
  let curriculumLevel: string | null = gesLevelToCurriculumLevel(
    klass.ges_level ?? null,
  );
  if (!curriculumLevel && requestedLevel && levels.includes(requestedLevel)) {
    curriculumLevel = requestedLevel;
  }
  if (!curriculumLevel) {
    return json({
      ok: false,
      needsLevel: true,
      levels,
      error:
        "This class has no level yet. Choose which curriculum level to plan for.",
    });
  }

  const levelData = getCurriculumLevel(curriculumLevel);
  if (!levelData) {
    return json({ ok: false, error: "Curriculum level not available." }, 404);
  }

  // Without a subject, return the subjects this class level can plan for. The
  // screen uses this to fill its subject list.
  if (!subject) {
    return json({
      ok: true,
      level: levelData.level,
      subjects: levelData.subjects.map((item) => item.subject),
    });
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
