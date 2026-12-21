import type { NextResponse } from "next/server";

import { json } from "@/lib/server/http";
import { resolveSchoolAccess } from "@/lib/server/school-access";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const DEFAULT_MONTHS = 60;

export async function GET(): Promise<NextResponse> {
  const supabase = await createSupabaseServerClient();
  const access = await resolveSchoolAccess(supabase, "school.manage");
  const owner = access.ok ? access : await resolveSchoolAccess(supabase, "ownership.manage");
  if (!owner.ok) return json({ ok: false, error: owner.message }, owner.status);

  const { data: setting } = await supabase
    .from("school_retention_settings")
    .select("retention_months")
    .eq("school_id", owner.schoolId)
    .maybeSingle<{ retention_months: number }>();

  const months = setting?.retention_months ?? DEFAULT_MONTHS;
  const cutoff = new Date();
  cutoff.setMonth(cutoff.getMonth() - months);

  // Inactive learners past retention window. We only show minimal identifying fields
  // needed for the admin to confirm; this is a school-scoped, permission-gated view.
  const { data: learners, error } = await supabase
    .from("learners")
    .select("id, first_name, last_name, registration_number, updated_at, created_at")
    .eq("school_id", owner.schoolId)
    .eq("status", "inactive")
    .is("erased_at", null)
    .lt("updated_at", cutoff.toISOString())
    .order("updated_at", { ascending: true })
    .limit(50);

  if (error) return json({ ok: false, error: "Could not load retention data." }, 500);

  const rows = (learners ?? []).map((l) => ({
    id: l.id as string,
    firstName: l.first_name as string,
    lastName: l.last_name as string,
    registrationNumber: l.registration_number as string,
    deactivatedAt: (l.updated_at as string) ?? null,
  }));

  return json({ ok: true, retentionMonths: months, pastRetention: rows });
}

export async function POST(request: Request): Promise<NextResponse> {
  const supabase = await createSupabaseServerClient();
  const access = await resolveSchoolAccess(supabase, "school.manage");
  const owner = access.ok ? access : await resolveSchoolAccess(supabase, "ownership.manage");
  if (!owner.ok) return json({ ok: false, error: owner.message }, owner.status);

  let body: unknown;
  try { body = await request.json(); } catch { return json({ ok: false, error: "Invalid request body." }, 400); }
  const months = (body as { retentionMonths?: unknown })?.retentionMonths;
  if (typeof months !== "number" || !Number.isInteger(months) || months < 1 || months > 600) {
    return json({ ok: false, error: "Retention months must be a whole number between 1 and 600." }, 400);
  }

  const { error } = await supabase
    .from("school_retention_settings")
    .upsert(
      { school_id: owner.schoolId, retention_months: months, updated_at: new Date().toISOString(), updated_by: owner.userId },
      { onConflict: "school_id" },
    );

  if (error) return json({ ok: false, error: "Could not save retention setting." }, 500);
  return json({ ok: true });
}
