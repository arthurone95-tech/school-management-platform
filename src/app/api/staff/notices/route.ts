import type { NextResponse } from "next/server";

import { parseNoticeCategoryParam, parseNoticeWriteInput } from "@/lib/notices/requests";
import { json } from "@/lib/server/http";
import { createNotice, listNotices } from "@/lib/server/notices";
import { resolveSchoolAccess } from "@/lib/server/school-access";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Staff Notice Board access. RLS returns every status to administrators and
 * only published, audience-matched notices to teachers. No client-supplied
 * school id is accepted.
 */
export async function GET(request: Request): Promise<NextResponse> {
  const supabase = await createSupabaseServerClient();
  const access = await resolveSchoolAccess(supabase, "notice.read");
  if (!access.ok) {
    return json({ ok: false, error: access.message }, access.status);
  }

  const category = parseNoticeCategoryParam(
    new URL(request.url).searchParams.get("category"),
  );
  if (!category) {
    return json({ ok: false, error: "Choose a valid category." }, 400);
  }

  const { data: canManage } = await supabase.rpc("has_school_permission", {
    target_school_id: access.schoolId,
    required_permission: "notice.manage",
  });

  const notices = await listNotices({
    supabase,
    schoolId: access.schoolId,
    category,
    includeAudience: canManage === true,
  });
  if (!notices) {
    return json({ ok: false, error: "Notices could not be loaded." }, 500);
  }

  return json({ ok: true, notices });
}

export async function POST(request: Request): Promise<NextResponse> {
  const supabase = await createSupabaseServerClient();
  const access = await resolveSchoolAccess(supabase, "notice.manage");
  if (!access.ok) {
    return json({ ok: false, error: access.message }, access.status);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Invalid request body." }, 400);
  }

  const parsed = parseNoticeWriteInput(body);
  if (!parsed.ok) {
    return json({ ok: false, error: parsed.message }, 400);
  }

  const result = await createNotice({
    supabase,
    schoolId: access.schoolId,
    userId: access.userId,
    values: parsed.value,
  });

  if (!result.ok) {
    return json({ ok: false, error: result.message }, 400);
  }
  return json({ ok: true, notice: result.notice }, 201);
}
