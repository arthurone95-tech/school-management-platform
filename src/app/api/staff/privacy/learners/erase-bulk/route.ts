import type { NextResponse } from "next/server";

import { json } from "@/lib/server/http";
import { resolveSchoolAccess } from "@/lib/server/school-access";
import { eraseLearnerPersonalData } from "@/lib/server/privacy/erase-learner";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const MAX_BULK = 50;

export async function POST(request: Request): Promise<NextResponse> {
  const supabase = await createSupabaseServerClient();
  const access = await resolveSchoolAccess(supabase, "learner.erase");
  if (!access.ok) return json({ ok: false, error: access.message }, access.status);

  let body: unknown;
  try { body = await request.json(); } catch { return json({ ok: false, error: "Invalid request body." }, 400); }
  const confirm = (body as { confirm?: unknown })?.confirm;
  if (confirm !== "ERASE PAST RETENTION") {
    return json({ ok: false, error: "Confirmation is required." }, 400);
  }

  const { data: setting } = await supabase
    .from("school_retention_settings")
    .select("retention_months")
    .eq("school_id", access.schoolId)
    .maybeSingle<{ retention_months: number }>();
  const months = setting?.retention_months ?? 60;
  const cutoff = new Date();
  cutoff.setMonth(cutoff.getMonth() - months);

  const { data: learners, error } = await supabase
    .from("learners")
    .select("id")
    .eq("school_id", access.schoolId)
    .eq("status", "inactive")
    .is("erased_at", null)
    .lt("updated_at", cutoff.toISOString())
    .order("updated_at", { ascending: true })
    .limit(MAX_BULK);

  if (error) return json({ ok: false, error: "Could not load learners." }, 500);

  const admin = createSupabaseAdminClient();
  let erased = 0;
  let failed = 0;
  for (const row of learners ?? []) {
    const result = await eraseLearnerPersonalData({
      db: supabase,
      admin,
      schoolId: access.schoolId,
      learnerId: row.id as string,
      reason: "Retention period elapsed (bulk erasure).",
    });
    if (result.ok) erased++; else failed++;
  }

  return json({ ok: true, erased, failed, considered: (learners ?? []).length });
}
