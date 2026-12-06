import "server-only";

import { connection } from "next/server";
import { redirect } from "next/navigation";

import { loadStaffContext } from "@/lib/server/staff-context";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { utcToday } from "@/lib/dates";

import { SchemeClient } from "./scheme-client";

type ServerClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;

interface SchemeGateProps {
  schoolName: string | null;
  schoolId: string;
  teacherId: string;
  classes: Array<{
    id: string;
    name: string;
    ges_level: string | null;
    is_active: boolean;
  }>;
  academicYears: Array<{ id: string; name: string; is_current: boolean }>;
  terms: Array<{
    id: string;
    name: string;
    academic_year_id: string;
    starts_on: string;
  }>;
  currentYear: { id: string; name: string } | null;
  currentTerm: { id: string; name: string } | null;
}

async function loadSchemePageData(
  supabase: ServerClient,
  schoolId: string,
): Promise<SchemeGateProps> {
  // Teachers cannot read the classes, academic_years or terms tables directly.
  // These two gated functions return only the caller's own school, and the
  // Scheme of Work is deliberately open to every class (a teacher may be asked
  // to cover another class or subject without an administrator changing their
  // assignments first).
  const [classesResult, termsResult] = await Promise.all([
    supabase.rpc("scheme_classes", { target_school_id: schoolId }),
    supabase.rpc("assessment_terms", { target_school_id: schoolId }),
  ]);

  const classes = (
    (classesResult.data ?? []) as Array<{
      class_id: string;
      class_name: string;
      ges_level: string | null;
    }>
  ).map((row) => ({
    id: row.class_id,
    name: row.class_name,
    ges_level: row.ges_level,
    is_active: true,
  }));

  const termRows = (termsResult.data ?? []) as Array<{
    term_id: string;
    term_name: string;
    term_starts_on: string;
    term_ends_on: string;
    academic_year_id: string;
    academic_year_name: string;
    year_is_current: boolean;
  }>;

  const academicYears: SchemeGateProps["academicYears"] = [];
  for (const row of termRows) {
    if (!academicYears.some((year) => year.id === row.academic_year_id)) {
      academicYears.push({
        id: row.academic_year_id,
        name: row.academic_year_name,
        is_current: row.year_is_current,
      });
    }
  }

  const terms = termRows
    .map((row) => ({
      id: row.term_id,
      name: row.term_name,
      academic_year_id: row.academic_year_id,
      starts_on: row.term_starts_on,
    }))
    .sort((left, right) => left.starts_on.localeCompare(right.starts_on));

  const currentYear = academicYears.find((year) => year.is_current) ?? null;
  const today = utcToday();
  const inCurrentYear = termRows
    .filter((row) => row.academic_year_id === currentYear?.id)
    .sort((left, right) => left.term_starts_on.localeCompare(right.term_starts_on));
  const currentTermRow =
    inCurrentYear.find(
      (row) => row.term_starts_on <= today && today <= row.term_ends_on,
    ) ??
    inCurrentYear[0] ??
    null;

  return {
    schoolName: null,
    schoolId,
    teacherId: "",
    classes,
    academicYears,
    terms,
    currentYear: currentYear
      ? { id: currentYear.id, name: currentYear.name }
      : null,
    currentTerm: currentTermRow
      ? { id: currentTermRow.term_id, name: currentTermRow.term_name }
      : null,
  };
}

export async function SchemeGate() {
  await connection();

  const supabase = await createSupabaseServerClient();
  const context = await loadStaffContext(supabase);
  if (!context) {
    redirect("/sign-in");
  }
  if (context.role !== "teacher") {
    redirect("/dashboard");
  }

  const data = await loadSchemePageData(supabase, context.schoolId);

  const props: SchemeGateProps = {
    schoolName: context.schoolName,
    schoolId: context.schoolId,
    teacherId: context.userId,
    classes: data.classes,
    academicYears: data.academicYears,
    terms: data.terms,
    currentYear: data.currentYear,
    currentTerm: data.currentTerm,
  };

  return (
    <SchemeClient
      schoolName={props.schoolName}
      schoolId={props.schoolId}
      teacherId={props.teacherId}
      classes={props.classes}
      academicYears={props.academicYears}
      terms={props.terms}
      currentYear={props.currentYear}
      currentTerm={props.currentTerm}
    />
  );
}
