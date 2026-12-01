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
  const [classesResult, yearsResult, currentYearResult, termsResult] =
    await Promise.all([
      supabase.rpc("accessible_classes", { target_school_id: schoolId }),
      supabase
        .from("academic_years")
        .select("id, name, is_current")
        .eq("school_id", schoolId)
        .order("name"),
      supabase
        .from("academic_years")
        .select("id, name")
        .eq("school_id", schoolId)
        .eq("is_current", true)
        .maybeSingle(),
      supabase
        .from("terms")
        .select("id, name, academic_year_id, starts_on")
        .eq("school_id", schoolId)
        .order("starts_on"),
    ]);

  const classesData = (classesResult.data ?? []) as Array<{
    class_id: string;
    class_name: string;
    ges_level: string | null;
    is_active: boolean;
  }>;
  const classes = classesData.map((c) => ({
    id: c.class_id,
    name: c.class_name,
    ges_level: c.ges_level,
    is_active: c.is_active,
  }));

  const academicYears = (yearsResult.data ?? []) as Array<{
    id: string;
    name: string;
    is_current: boolean;
  }>;

  const termsData = (termsResult.data ?? []) as Array<{
    id: string;
    name: string;
    academic_year_id: string;
    starts_on: string;
  }>;

  const currentYearData = currentYearResult.data as
    | { id: string; name: string }
    | null;

  // Find the current term within the current academic year.
  let currentTerm: { id: string; name: string } | null = null;
  if (currentYearData) {
    const { data: terms } = await supabase
      .from("terms")
      .select("id, name, starts_on, ends_on")
      .eq("school_id", schoolId)
      .eq("academic_year_id", currentYearData.id)
      .order("starts_on");

    const today = utcToday();
    const termsList = (terms ?? []) as Array<{
      id: string;
      name: string;
      starts_on: string;
      ends_on: string;
    }>;
    currentTerm =
      termsList.find(
        (t) => t.starts_on <= today && today <= t.ends_on,
      ) ?? termsList[0] ?? null;
  }

  return {
    schoolName: null, // filled by caller
    schoolId,
    teacherId: "", // filled by caller
    classes,
    academicYears,
    terms: termsData,
    currentYear: currentYearData
      ? { id: currentYearData.id, name: currentYearData.name }
      : null,
    currentTerm: currentTerm ? { id: currentTerm.id, name: currentTerm.name } : null,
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
