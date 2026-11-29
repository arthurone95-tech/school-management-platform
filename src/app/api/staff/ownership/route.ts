import type { NextResponse } from "next/server";

import { json } from "@/lib/server/http";
import { loadOwnershipPanel } from "@/lib/server/ownership";
import { resolveSchoolAccess } from "@/lib/server/school-access";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Owner-only view of the school owner and its administrators.
 *
 * `ownership.manage` is granted only to the `school_owner` role by migration
 * 000010. The school is taken from the caller's verified membership; no school
 * id is accepted from the request. School administrators without the permission
 * receive 403 and cannot enumerate owner or administrator records here.
 */
export async function GET(): Promise<NextResponse> {
  const supabase = await createSupabaseServerClient();
  const access = await resolveSchoolAccess(supabase, "ownership.manage");
  if (!access.ok) {
    return json({ ok: false, error: access.message }, access.status);
  }

  const ownership = await loadOwnershipPanel({
    supabase,
    admin: createSupabaseAdminClient(),
    schoolId: access.schoolId,
  });
  if (!ownership) {
    return json(
      { ok: false, error: "The ownership details could not be loaded." },
      500,
    );
  }

  return json({ ok: true, ownership });
}
