import "server-only";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { loadStaffContext } from "@/lib/server/staff-context";

type ServerClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;

export interface SchemeStrand {
  readonly id: string;
  readonly strand_number: number;
  readonly strand_name: string;
  readonly sub_strand_number: number;
  readonly sub_strand_name: string;
  readonly week_range: string | null;
  readonly note: string | null;
  readonly completed: boolean;
  readonly completed_at: string | null;
  readonly carried_over: boolean;
  readonly created_at: string;
}

/** Authorised caller context for scheme operations. */
export async function loadSchemeContext(): Promise<{
  supabase: ServerClient;
  schoolId: string;
  teacherId: string;
} | null> {
  const supabase = await createSupabaseServerClient();
  const context = await loadStaffContext(supabase);
  if (!context) {
    return null;
  }
  if (context.role !== "teacher") {
    return null;
  }
  return { supabase, schoolId: context.schoolId, teacherId: context.userId };
}

export async function listSchemeStrands(params: {
  schoolId: string;
  teacherId: string;
  academicYearId?: string | null;
  termId?: string | null;
  classId?: string | null;
  subjectName?: string | null;
}): Promise<{ ok: true; strands: SchemeStrand[] } | { ok: false; error: string }> {
  const supabase = await createSupabaseServerClient();
  let query = supabase
    .from("scheme_strands")
    .select(
      "id, strand_number, strand_name, sub_strand_number, sub_strand_name, week_range, note, completed, completed_at, carried_over, created_at",
    )
    .eq("school_id", params.schoolId)
    .eq("teacher_id", params.teacherId)
    .order("strand_number")
    .order("sub_strand_number");

  if (params.academicYearId) {
    query = query.eq("academic_year_id", params.academicYearId);
  }
  if (params.termId) {
    query = query.eq("term_id", params.termId);
  }
  if (params.classId) {
    query = query.eq("class_id", params.classId);
  }
  if (params.subjectName) {
    query = query.eq("subject_name", params.subjectName);
  }

  const { data, error } = await query;
  if (error) {
    return { ok: false, error: "The scheme strands could not be loaded." };
  }
  return { ok: true, strands: (data ?? []) as SchemeStrand[] };
}

/** Adds one topic to the teacher's scheme for a class, subject and term. */
export async function createSchemeStrand(params: {
  schoolId: string;
  teacherId: string;
  academicYearId: string;
  termId: string;
  classId: string;
  subjectName: string;
  strandNumber: number;
  strandName: string;
  subStrandNumber: number;
  subStrandName: string;
  weekRange?: string | null;
  note?: string | null;
}): Promise<{ ok: true; strand: SchemeStrand } | { ok: false; error: string }> {
  const supabase = await createSupabaseServerClient();
  const ctx = await loadSchemeContext();
  if (!ctx || ctx.schoolId !== params.schoolId || ctx.teacherId !== params.teacherId) {
    return { ok: false, error: "Not authorised." };
  }

  const { data, error } = await supabase
    .from("scheme_strands")
    .insert({
      school_id: params.schoolId,
      teacher_id: params.teacherId,
      academic_year_id: params.academicYearId,
      term_id: params.termId,
      class_id: params.classId,
      subject_name: params.subjectName,
      strand_number: params.strandNumber,
      strand_name: params.strandName,
      sub_strand_number: params.subStrandNumber,
      sub_strand_name: params.subStrandName,
      week_range: params.weekRange ?? null,
      note: params.note ?? null,
      completed: false,
    })
    .select(
      "id, strand_number, strand_name, sub_strand_number, sub_strand_name, week_range, note, completed, completed_at, carried_over, created_at",
    )
    .maybeSingle();

  if (error?.code === "23505") {
    return { ok: false, error: "That topic is already in your scheme." };
  }
  if (error || !data) {
    return { ok: false, error: "The scheme strand could not be saved." };
  }
  return { ok: true, strand: data as SchemeStrand };
}

/**
 * Copies a teacher's unfinished topics for one class and subject from one term
 * into another. Only the rows that were actually copied are marked as carried
 * over, and topics already present in the target term are skipped.
 */
export async function carryOverSchemeStrands(params: {
  schoolId: string;
  teacherId: string;
  fromAcademicYearId: string;
  fromTermId: string;
  toAcademicYearId: string;
  toTermId: string;
  classId: string;
  subjectName: string;
}): Promise<{ ok: true; count: number } | { ok: false; error: string }> {
  const supabase = await createSupabaseServerClient();
  const ctx = await loadSchemeContext();
  if (!ctx || ctx.schoolId !== params.schoolId || ctx.teacherId !== params.teacherId) {
    return { ok: false, error: "Not authorised." };
  }
  if (params.fromTermId === params.toTermId) {
    return { ok: false, error: "Choose a different term to carry topics over from." };
  }

  const { data: sourceRows, error: sourceError } = await supabase
    .from("scheme_strands")
    .select(
      "id, strand_number, strand_name, sub_strand_number, sub_strand_name, week_range, note",
    )
    .eq("school_id", params.schoolId)
    .eq("teacher_id", params.teacherId)
    .eq("academic_year_id", params.fromAcademicYearId)
    .eq("term_id", params.fromTermId)
    .eq("class_id", params.classId)
    .eq("subject_name", params.subjectName)
    .eq("completed", false)
    .eq("carried_over", false);
  if (sourceError) {
    return { ok: false, error: "The source strands could not be loaded." };
  }
  const rows = sourceRows ?? [];
  if (rows.length === 0) {
    return { ok: true, count: 0 };
  }

  const { data: inserted, error: insertError } = await supabase
    .from("scheme_strands")
    .upsert(
      rows.map((row) => ({
        school_id: params.schoolId,
        teacher_id: params.teacherId,
        academic_year_id: params.toAcademicYearId,
        term_id: params.toTermId,
        class_id: params.classId,
        subject_name: params.subjectName,
        strand_number: row.strand_number,
        strand_name: row.strand_name,
        sub_strand_number: row.sub_strand_number,
        sub_strand_name: row.sub_strand_name,
        week_range: row.week_range ?? null,
        note: row.note ?? null,
        completed: false,
        carried_over: true,
      })),
      {
        onConflict:
          "school_id,teacher_id,term_id,class_id,subject_name,strand_number,sub_strand_number",
        ignoreDuplicates: true,
      },
    )
    .select("id");
  if (insertError) {
    return { ok: false, error: "The strands could not be carried over." };
  }

  const { error: markError } = await supabase
    .from("scheme_strands")
    .update({ carried_over: true })
    .eq("school_id", params.schoolId)
    .eq("teacher_id", params.teacherId)
    .in(
      "id",
      rows.map((row) => row.id as string),
    );
  if (markError) {
    return { ok: false, error: "The source strands could not be marked." };
  }
  return { ok: true, count: (inserted ?? []).length };
}

export async function updateSchemeStrand(params: {
  strandId: string;
  schoolId: string;
  teacherId: string;
  completed?: boolean;
  completedAt?: string | null;
  weekRange?: string | null;
  note?: string | null;
}): Promise<{ ok: true; strand: SchemeStrand } | { ok: false; error: string }> {
  const supabase = await createSupabaseServerClient();
  const ctx = await loadSchemeContext();
  if (!ctx || ctx.schoolId !== params.schoolId || ctx.teacherId !== params.teacherId) {
    return { ok: false, error: "Not authorised." };
  }

  const updates: Record<string, unknown> = {};
  if (params.completed !== undefined) {
    updates.completed = params.completed;
    updates.completed_at = params.completed ? new Date().toISOString() : null;
  }
  if (params.weekRange !== undefined) {
    updates.week_range = params.weekRange ?? null;
  }
  if (params.note !== undefined) {
    updates.note = params.note ?? null;
  }

  const { data, error } = await supabase
    .from("scheme_strands")
    .update(updates)
    .eq("id", params.strandId)
    .eq("school_id", params.schoolId)
    .eq("teacher_id", params.teacherId)
    .select(
      "id, strand_number, strand_name, sub_strand_number, sub_strand_name, week_range, note, completed, completed_at, carried_over, created_at",
    )
    .maybeSingle();

  if (error || !data) {
    return { ok: false, error: "The scheme strand could not be updated." };
  }
  return { ok: true, strand: data as SchemeStrand };
}

export async function deleteSchemeStrand(params: {
  strandId: string;
  schoolId: string;
  teacherId: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = await createSupabaseServerClient();
  const ctx = await loadSchemeContext();
  if (!ctx || ctx.schoolId !== params.schoolId || ctx.teacherId !== params.teacherId) {
    return { ok: false, error: "Not authorised." };
  }

  const { error } = await supabase
    .from("scheme_strands")
    .delete()
    .eq("id", params.strandId)
    .eq("school_id", params.schoolId)
    .eq("teacher_id", params.teacherId);

  if (error) {
    return { ok: false, error: "The scheme strand could not be deleted." };
  }
  return { ok: true };
}

/** Clears one teacher's scheme for exactly one class, subject and term. */
export async function clearSchemeStrands(params: {
  schoolId: string;
  teacherId: string;
  academicYearId: string;
  termId: string;
  classId: string;
  subjectName: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = await createSupabaseServerClient();
  const ctx = await loadSchemeContext();
  if (!ctx || ctx.schoolId !== params.schoolId || ctx.teacherId !== params.teacherId) {
    return { ok: false, error: "Not authorised." };
  }

  const { error } = await supabase
    .from("scheme_strands")
    .delete()
    .eq("school_id", params.schoolId)
    .eq("teacher_id", params.teacherId)
    .eq("academic_year_id", params.academicYearId)
    .eq("term_id", params.termId)
    .eq("class_id", params.classId)
    .eq("subject_name", params.subjectName);

  if (error) {
    return { ok: false, error: "The scheme could not be cleared." };
  }
  return { ok: true };
}
