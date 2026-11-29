import type { NextResponse } from "next/server";

import { loadStaffContext } from "@/lib/server/staff-context";
import { json } from "@/lib/server/http";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

function asOptionalString(value: unknown): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

export async function POST(request: Request): Promise<NextResponse> {
  const supabase = await createSupabaseServerClient();
  const context = await loadStaffContext(supabase);
  if (!context) {
    return json({ ok: false, error: "Not signed in." }, 401);
  }

  const { data: membership, error: membershipError } = await supabase
    .from("school_members")
    .select("id")
    .eq("user_id", context.userId)
    .eq("status", "active")
    .maybeSingle<{ id: string }>();

  if (membershipError || !membership) {
    return json({ ok: false, error: "Your account could not be loaded." }, 404);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Invalid request body." }, 400);
  }

  if (typeof body !== "object" || body === null) {
    return json({ ok: false, error: "Invalid request body." }, 400);
  }

  const record = body as Record<string, unknown>;
  const update: Record<string, unknown> = {};

  const phone = asOptionalString(record.phone);
  if (phone !== undefined) update.phone = phone;

  const residentialAddress = asOptionalString(record.residentialAddress);
  if (residentialAddress !== undefined) update.residential_address = residentialAddress;

  const qualification = asOptionalString(record.qualification);
  if (qualification !== undefined) update.qualification = qualification;

  const qualificationOther = asOptionalString(record.qualificationOther);
  if (qualificationOther !== undefined) update.qualification_other = qualificationOther;

  const healthStatus = asOptionalString(record.healthStatus);
  if (healthStatus !== undefined) update.health_status = healthStatus;

  const profileImageUrl = asOptionalString(record.profileImageUrl);
  if (profileImageUrl !== undefined) update.profile_image_url = profileImageUrl;

  if (Object.keys(update).length === 0) {
    return json({ ok: false, error: "No changes to save." }, 400);
  }

  const admin = createSupabaseAdminClient();
  const { error: updateError } = await admin
    .from("school_members")
    .update(update)
    .eq("id", membership.id)
    .eq("school_id", context.schoolId);

  if (updateError) {
    return json({ ok: false, error: "Your account could not be saved." }, 500);
  }

  return json({ ok: true });
}