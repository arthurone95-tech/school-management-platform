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
    .select("id, school_id, first_name, last_name, portal_access_state, status")
    .eq("auth_user_id", userData.user.id)
    .maybeSingle<{
      id: string;
      school_id: string;
      first_name: string;
      last_name: string;
      portal_access_state: string;
      status: string;
    }>();

  if (
    learnerError ||
    !learner ||
    learner.portal_access_state !== "active" ||
    learner.status !== "active"
  ) {
    return json({ ok: false, error: "Your account could not be loaded." }, 404);
  }

  let className: string | null = null;
  let classGesLevel: string | null = null;
  let classTeacherName: string | null = null;

  // Class placement is stored in learner_class_placements (one current row with
  // ended_at = null), not on learners. Scoped to the same school as the learner.
  const { data: placement } = await admin
    .from("learner_class_placements")
    .select("class_id")
    .eq("school_id", learner.school_id)
    .eq("learner_id", learner.id)
    .is("ended_at", null)
    .maybeSingle<{ class_id: string }>();

  if (placement?.class_id) {
    const { data: klass } = await admin
      .from("classes")
      .select("name, ges_level")
      .eq("id", placement.class_id)
      .eq("school_id", learner.school_id)
      .maybeSingle<{ name: string; ges_level: string | null }>();
    className = klass?.name ?? null;
    classGesLevel = klass?.ges_level ?? null;

    const { data: assignment } = await admin
      .from("staff_assignments")
      .select("membership_id")
      .eq("school_id", learner.school_id)
      .eq("class_id", placement.class_id)
      .is("subject_id", null)
      .is("subject_name", null)
      .limit(1)
      .maybeSingle<{ membership_id: string }>();
    if (assignment?.membership_id) {
      const { data: member } = await admin
        .from("school_members")
        .select("user_id, first_name, last_name")
        .eq("id", assignment.membership_id)
        .eq("school_id", learner.school_id)
        .maybeSingle<{
          user_id: string;
          first_name: string | null;
          last_name: string | null;
        }>();
      const name = [member?.first_name, member?.last_name]
        .filter(Boolean)
        .join(" ")
        .trim();
      if (name) {
        classTeacherName = name;
      } else if (member?.user_id) {
        // Fallback for staff records without a stored name: show the account
        // email rather than "Not assigned" when a class teacher is assigned.
        const { data: authUser } = await admin.auth.admin.getUserById(
          member.user_id,
        );
        classTeacherName = authUser.user?.email ?? null;
      }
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
      classGesLevel,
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