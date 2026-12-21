import type { NextResponse } from "next/server";
import { json } from "@/lib/server/http";
import { resolveOwnerAccess } from "@/lib/server/owner-access";
import { listOwnerSchools } from "@/lib/server/owner-console";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET(): Promise<NextResponse> {
  const supabase = await createSupabaseServerClient();
  const access = await resolveOwnerAccess(supabase);
  if (!access.ok) return json({ ok: false, error: access.message }, access.status);

  const admin = createSupabaseAdminClient();
  const schools = await listOwnerSchools(admin);
  if (!schools) return json({ ok: false, error: "Schools could not be loaded." }, 500);
  return json({ ok: true, schools });
}
