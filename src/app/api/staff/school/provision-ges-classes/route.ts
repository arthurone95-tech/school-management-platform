import type { NextResponse } from "next/server";

import { resolveSchoolAccess } from "@/lib/server/school-access";
import { json } from "@/lib/server/http";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST(): Promise<NextResponse> {
  const supabase = await createSupabaseServerClient();
  const access = await resolveSchoolAccess(supabase, "school.manage");
  if (!access.ok) {
    return json({ ok: false, error: access.message }, access.status);
  }

  const { data, error } = await supabase.rpc("provision_ges_classes", {
    target_school_id: access.schoolId,
  });

  if (error) {
    return json({ ok: false, error: "The GES classes could not be provisioned." }, 500);
  }

  return json({ ok: true, inserted: (data as number | null) ?? 0 });
}