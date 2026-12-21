import type { NextRequest } from "next/server";
import { json } from "@/lib/server/http";
import { resolveOwnerAccess } from "@/lib/server/owner-access";
import { createSchoolWithOwnerInvite, normalizeCreateSchoolInput } from "@/lib/server/owner-console";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  const access = await resolveOwnerAccess(supabase);
  if (!access.ok) return json({ ok: false, error: access.message }, access.status);

  let body: unknown;
  try { body = await request.json(); } catch { return json({ ok: false, error: "Invalid request body." }, 400); }

  const parsed = normalizeCreateSchoolInput(body);
  if (!parsed.ok) return json({ ok: false, error: parsed.message }, 400);

  const origin = request.nextUrl.origin;
  const admin = createSupabaseAdminClient();
  const result = await createSchoolWithOwnerInvite(admin, parsed.value, access.userId, origin);
  if (!result.ok) return json({ ok: false, error: result.message }, result.status);

  return json({ ok: true, ...result.value }, 201);
}
