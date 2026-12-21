import type { NextResponse } from "next/server";

import { json } from "@/lib/server/http";
import { resolveSchoolAccess } from "@/lib/server/school-access";
import { eraseLearnerPersonalData } from "@/lib/server/privacy/erase-learner";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST(request: Request): Promise<NextResponse> {
  const supabase = await createSupabaseServerClient();
  const access = await resolveSchoolAccess(supabase, "learner.erase");
  if (!access.ok) return json({ ok: false, error: access.message }, access.status);

  let body: unknown;
  try { body = await request.json(); } catch { return json({ ok: false, error: "Invalid request body." }, 400); }
  const b = body as { learnerId?: unknown; reason?: unknown; confirm?: unknown; registrationNumber?: unknown };
  const learnerId = typeof b.learnerId === "string" ? b.learnerId : "";
  const reason = typeof b.reason === "string" ? b.reason.trim() : "";
  const confirm = typeof b.confirm === "string" ? b.confirm : "";
  const reg = typeof b.registrationNumber === "string" ? b.registrationNumber.trim() : "";

  if (!learnerId) return json({ ok: false, error: "learnerId is required." }, 400);
  if (confirm !== "ERASE" || !reg) {
    return json({ ok: false, error: "Confirmation is required." }, 400);
  }

  // Confirm the registration number belongs to this learner in this school (and is inactive).
  const { data: learner } = await supabase
    .from("learners")
    .select("id, registration_number, status, erased_at")
    .eq("id", learnerId)
    .eq("school_id", access.schoolId)
    .maybeSingle<{ id: string; registration_number: string; status: string; erased_at: string | null }>();

  if (!learner) return json({ ok: false, error: "Learner not found." }, 404);
  if (learner.registration_number !== reg) {
    return json({ ok: false, error: "Registration number does not match." }, 400);
  }

  const admin = createSupabaseAdminClient();
  const result = await eraseLearnerPersonalData({
    db: supabase,
    admin,
    schoolId: access.schoolId,
    learnerId,
    reason: reason || "Personal data erasure requested by school.",
  });

  if (!result.ok) return json({ ok: false, error: result.message }, result.status);
  return json({ ok: true });
}
