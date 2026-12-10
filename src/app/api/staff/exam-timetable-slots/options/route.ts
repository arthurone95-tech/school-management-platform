import type { NextResponse } from "next/server";

import { getAssessableSubjectsForLevel } from "@/lib/school/subjects";
import { listSubjects } from "@/lib/server/administration";
import { getAssessmentModeState } from "@/lib/server/assessment-mode";
import { json } from "@/lib/server/http";
import { resolveSchoolAccess } from "@/lib/server/school-access";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Subject choices for one class's examination timetable slot.
 *
 * GES/NaCCA subjects are deliberately not rows in `public.subjects`, so an
 * option may carry either a real subject id (a school-defined subject) or just
 * a name (a GES/NaCCA subject). The create endpoint validates named subjects
 * against the class's official curriculum.
 */
function subjectKey(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

interface SubjectOption {
  readonly id: string | null;
  readonly name: string;
}

export async function GET(request: Request): Promise<NextResponse> {
  const supabase = await createSupabaseServerClient();

  const access = await resolveSchoolAccess(supabase, "academic.read");
  if (!access.ok) {
    return json({ ok: false, error: access.message }, access.status);
  }

  const classId = new URL(request.url).searchParams.get("classId");
  if (classId === null || classId.trim().length === 0) {
    return json({ ok: true, subjects: [] });
  }

  const { data: klass, error: classError } = await supabase
    .from("classes")
    .select("id, ges_level")
    .eq("id", classId.trim())
    .eq("school_id", access.schoolId)
    .maybeSingle<{ id: string; ges_level: string | null }>();

  if (classError) {
    return json({ ok: false, error: "The class could not be loaded." }, 500);
  }
  if (!klass) {
    return json({ ok: false, error: "The class could not be found." }, 404);
  }

  const modeState = await getAssessmentModeState(supabase, access.schoolId);
  let subjects = await listSubjects(supabase, access.schoolId);

  // If there are no school-managed subjects (e.g. GES-only school) and the
  // class has a GES level, fall back to the curriculum instead of erroring.
  if (
    subjects === null &&
    modeState?.mode === "ges_standard" &&
    klass.ges_level !== null
  ) {
    subjects = [];
  }

  if (subjects === null) {
    return json({ ok: false, error: "The subjects could not be loaded." }, 500);
  }

  const active = subjects.filter((subject) => subject.isActive);
  let options: SubjectOption[];

  if (modeState?.mode === "custom" || klass.ges_level === null) {
    // Custom mode, or a class without a GES level: its subjects are the
    // school's own active subjects.
    options = active.map((subject) => ({
      id: subject.id,
      name: subject.name,
    }));
  } else {
    // GES mode: the class's official curriculum is the source of truth. A
    // matching school subject supplies an id; otherwise the subject is stored
    // by name, exactly as staff assignments store GES subjects.
    const byKey = new Map(
      active.map((subject) => [subjectKey(subject.name), subject]),
    );
    const seen = new Set<string>();
    options = [];
    for (const name of getAssessableSubjectsForLevel(klass.ges_level)) {
      const key = subjectKey(name);
      if (seen.has(key)) continue;
      seen.add(key);
      const row = byKey.get(key);
      options.push({ id: row?.id ?? null, name: row?.name ?? name });
    }
  }

  return json({ ok: true, subjects: options });
}
