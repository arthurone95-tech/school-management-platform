import "server-only";

import { getAssessableSubjectsForLevel } from "@/lib/school/subjects";
import { listSubjects } from "@/lib/server/administration";
import { getAssessmentModeState } from "@/lib/server/assessment-mode";
import type { createSupabaseServerClient } from "@/lib/supabase/server";

type ServerClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;

export interface ExamSubjectOption {
  /** A school-managed subject id, or null for a GES/NaCCA subject by name. */
  readonly id: string | null;
  readonly name: string;
  /** Encoded form used by the timetable form: `id:<uuid>` or `name:<name>`. */
  readonly value: string;
}

export interface ExamClassSubjects {
  readonly id: string;
  readonly name: string;
  readonly gesLevel: string | null;
  readonly subjects: readonly ExamSubjectOption[];
}

/** Case/spacing-insensitive key for comparing subject names across classes. */
export function examSubjectKey(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

export function encodeExamSubject(subject: {
  readonly id: string | null;
  readonly name: string;
}): string {
  return subject.id ? `id:${subject.id}` : `name:${subject.name}`;
}

/**
 * The eligible examination subjects for each of the given classes.
 *
 * GES/NaCCA subjects are not rows in `public.subjects`, so an option may carry
 * a school subject id or just a curriculum subject name. In custom mode (or for
 * a class with no GES level) the school's active subjects are used instead.
 * Both the options endpoint and slot creation use this function so a slot can
 * never be saved with a subject that does not belong to its class.
 */
export async function examSubjectOptionsForClasses(
  supabase: ServerClient,
  schoolId: string,
  classIds: readonly string[],
): Promise<
  | { readonly ok: true; readonly classes: readonly ExamClassSubjects[] }
  | { readonly ok: false; readonly reason: "not_found" | "other"; readonly message: string }
> {
  const uniqueIds = [...new Set(classIds.map((id) => id.trim()))];
  if (uniqueIds.length === 0) {
    return {
      ok: true,
      classes: [],
    };
  }

  const { data: classRows, error: classError } = await supabase
    .from("classes")
    .select("id, name, ges_level")
    .eq("school_id", schoolId)
    .in("id", uniqueIds);

  if (classError) {
    return {
      ok: false,
      reason: "other",
      message: "The classes could not be loaded.",
    };
  }

  const byId = new Map(
    ((classRows ?? []) as {
      id: string;
      name: string;
      ges_level: string | null;
    }[]).map((row) => [row.id, row]),
  );
  if (uniqueIds.some((id) => !byId.has(id))) {
    return {
      ok: false,
      reason: "not_found",
      message: "One of the selected classes could not be found.",
    };
  }

  const modeState = await getAssessmentModeState(supabase, schoolId);
  let subjects = await listSubjects(supabase, schoolId);
  if (
    subjects === null &&
    modeState?.mode === "ges_standard" &&
    uniqueIds.some((id) => byId.get(id)?.ges_level !== null)
  ) {
    subjects = [];
  }
  if (subjects === null) {
    return {
      ok: false,
      reason: "other",
      message: "The subjects could not be loaded.",
    };
  }

  const active = subjects.filter((subject) => subject.isActive);
  const byKey = new Map(
    active.map((subject) => [examSubjectKey(subject.name), subject]),
  );

  const classes: ExamClassSubjects[] = [];
  for (const id of uniqueIds) {
    const klass = byId.get(id) as {
      id: string;
      name: string;
      ges_level: string | null;
    };
    let options: ExamSubjectOption[];
    if (modeState?.mode === "custom" || klass.ges_level === null) {
      options = active.map((subject) => ({
        id: subject.id,
        name: subject.name,
        value: encodeExamSubject(subject),
      }));
    } else {
      const seen = new Set<string>();
      options = [];
      for (const name of getAssessableSubjectsForLevel(klass.ges_level)) {
        const key = examSubjectKey(name);
        if (seen.has(key)) continue;
        seen.add(key);
        const row = byKey.get(key);
        const option = { id: row?.id ?? null, name: row?.name ?? name };
        options.push({ ...option, value: encodeExamSubject(option) });
      }
    }
    classes.push({
      id: klass.id,
      name: klass.name,
      gesLevel: klass.ges_level,
      subjects: options,
    });
  }

  return { ok: true, classes };
}

/** Subject options common to every selected class (used when they share a sitting). */
export function sharedExamSubjectOptions(
  classes: readonly ExamClassSubjects[],
): ExamSubjectOption[] {
  if (classes.length === 0) return [];
  const [first, ...rest] = classes;
  const commonKeys = new Set(
    (first?.subjects ?? []).map((subject) => examSubjectKey(subject.name)),
  );
  for (const klass of rest) {
    const keys = new Set(
      klass.subjects.map((subject) => examSubjectKey(subject.name)),
    );
    for (const key of [...commonKeys]) {
      if (!keys.has(key)) commonKeys.delete(key);
    }
  }
  return (first?.subjects ?? []).filter((subject) =>
    commonKeys.has(examSubjectKey(subject.name)),
  );
}
