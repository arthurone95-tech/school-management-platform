import type { NextResponse } from "next/server";

import { json } from "@/lib/server/http";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET(): Promise<NextResponse> {
  const supabase = await createSupabaseServerClient();
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) {
    return json({ ok: false, error: "Not signed in." }, 401);
  }

  const admin = createSupabaseAdminClient();
  const { data: learner, error: learnerError } = await admin
    .from("learners")
    .select("id, school_id, first_name, last_name, class_id, portal_access_state")
    .eq("auth_user_id", userData.user.id)
    .maybeSingle<{
      id: string;
      school_id: string;
      first_name: string;
      last_name: string;
      class_id: string | null;
      portal_access_state: string;
    }>();

  if (learnerError || !learner || learner.portal_access_state !== "active") {
    return json({ ok: false, error: "Your account could not be loaded." }, 404);
  }

  let className: string | null = null;
  let classTeacherName: string | null = null;
  if (learner.class_id) {
    const { data: klass } = await admin
      .from("classes")
      .select("name")
      .eq("id", learner.class_id)
      .eq("school_id", learner.school_id)
      .maybeSingle<{ name: string }>();
    className = klass?.name ?? null;

    const { data: assignment } = await admin
      .from("staff_assignments")
      .select("membership_id")
      .eq("school_id", learner.school_id)
      .eq("class_id", learner.class_id)
      .is("subject_id", null)
      .is("subject_name", null)
      .limit(1)
      .maybeSingle<{ membership_id: string }>();
    if (assignment?.membership_id) {
      const { data: member } = await admin
        .from("school_members")
        .select("first_name, last_name")
        .eq("id", assignment.membership_id)
        .eq("school_id", learner.school_id)
        .maybeSingle<{ first_name: string | null; last_name: string | null }>();
      classTeacherName = [member?.first_name, member?.last_name]
        .filter(Boolean)
        .join(" ")
        .trim() || null;
    }
  }

  const { data: school } = await admin
    .from("schools")
    .select("code")
    .eq("id", learner.school_id)
    .maybeSingle<{ code: string }>();

  const { data: reports } = await supabase.rpc("portal_my_reports");
  const latest = Array.isArray(reports) && reports.length > 0 ? reports[0] : null;

  return json({
    ok: true,
    schoolCode: school?.code ?? null,
    learner: {
      name: `${learner.first_name} ${learner.last_name}`.trim(),
      className,
      classTeacherName,
    },
    latestReport: latest
      ? {
          termId: latest.term_id,
          termName: latest.term_name,
          academicYearName: latest.academic_year_name,
          className: latest.class_name,
          average: latest.average,
          position: latest.position,
        }
      : null,
  });
}