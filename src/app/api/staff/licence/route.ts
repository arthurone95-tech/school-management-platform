import type { NextResponse } from "next/server";
import { json } from "@/lib/server/http";
import { resolveSchoolAccess } from "@/lib/server/school-access";
import { getSchoolLicenceState, countActiveLearners, isReadOnlyLicence } from "@/lib/server/licensing";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET(): Promise<NextResponse> {
  const supabase = await createSupabaseServerClient();
  // Plan and usage is school administration. `report.read` is held by owners
  // and administrators and, unlike a write permission, still works while the
  // school is read-only.
  const access = await resolveSchoolAccess(supabase, "report.read");
  if (!access.ok) return json({ ok: false, error: access.message }, access.status);

  const [state, activeCount] = await Promise.all([
    getSchoolLicenceState(supabase, access.schoolId),
    countActiveLearners(supabase, access.schoolId),
  ]);
  if (!state) return json({ ok: false, error: "Plan information could not be loaded." }, 500);

  return json({
    ok: true,
    plan: {
      planName: state.planName,
      learnerLimit: state.learnerLimit,
      activeLearnerCount: activeCount ?? 0,
      subscriptionStatus: state.subscriptionStatus,
      licenceExpiresOn: state.licenceExpiresOn,
      readOnly: isReadOnlyLicence(state),
    },
  });
}
