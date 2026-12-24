import type { NextResponse } from "next/server";

import { json } from "@/lib/server/http";
import { resolveSchoolAccess } from "@/lib/server/school-access";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Superseded by the teacher-submission / administrator-review workflow.
 * Bulk confirmation would bypass both the teacher's submission and the
 * per-learner signature endorsement, so this legacy endpoint refuses all writes.
 */
export async function POST(): Promise<NextResponse> {
  const supabase = await createSupabaseServerClient();
  const access = await resolveSchoolAccess(supabase, "report.read");
  if (!access.ok) {
    return json({ ok: false, error: access.message }, access.status);
  }

  return json(
    {
      ok: false,
      error:
        "Report cards are approved or declined individually from the Results review queue.",
    },
    400,
  );
}
