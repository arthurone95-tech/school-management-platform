import "server-only";

import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

import { isCustomAssessmentAllowed } from "@/lib/server/assessment-mode";
import { loadStaffContext } from "@/lib/server/staff-context";
import { createSupabaseServerClient } from "@/lib/supabase/server";

import { AssessmentClient } from "./assessment-client";

/**
 * Session-gated half of the custom assessment framework page.
 *
 * Same pattern as the other dashboard gates: the session lookup runs inside the
 * page's `<Suspense>` boundary after `connection()`. This is a user-experience
 * gate only; the APIs repeat the checks and RLS is the real boundary.
 */
export async function AssessmentGate() {
  await connection();

  const supabase = await createSupabaseServerClient();
  const context = await loadStaffContext(supabase);
  if (!context) {
    redirect("/sign-in");
  }

  const customAllowed = await isCustomAssessmentAllowed(
    supabase,
    context.schoolId,
  );
  if (customAllowed !== true) {
    notFound();
  }

  const [
    canReadSubjects,
    canManageSubjects,
    canReadGrading,
    canManageGrading,
    canReadClasses,
    canManageClasses,
    canManageSchool,
  ] = await Promise.all([
    context.hasPermission("subject.read"),
    context.hasPermission("subject.manage"),
    context.hasPermission("grade.read"),
    context.hasPermission("grade.manage"),
    context.hasPermission("class.read"),
    context.hasPermission("class.manage"),
    context.hasPermission("school.manage"),
  ]);

  if (
    !canReadSubjects &&
    !canManageSubjects &&
    !canReadGrading &&
    !canManageGrading &&
    !canReadClasses &&
    !canManageClasses &&
    !canManageSchool
  ) {
    redirect("/dashboard");
  }

  return (
    <AssessmentClient
      canReadSubjects={canReadSubjects}
      canManageSubjects={canManageSubjects}
      canReadGrading={canReadGrading}
      canManageGrading={canManageGrading}
      canReadClasses={canReadClasses}
      canManageClasses={canManageClasses}
      canManageSchool={canManageSchool}
    />
  );
}
