import type { NextResponse } from "next/server";

import {
  parseNoticeIdInput,
  parseNoticeWriteInput,
} from "@/lib/notices/requests";
import { json } from "@/lib/server/http";
import { deleteNotice, updateNotice } from "@/lib/server/notices";
import { resolveSchoolAccess } from "@/lib/server/school-access";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/** Administrative edit, publish/archive and delete operations. */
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

  if (
    typeof body === "object" &&
    body !== null &&
    !Array.isArray(body) &&
    (body as Record<string, unknown>)["action"] === "delete"
  ) {
    const parsedId = parseNoticeIdInput(body);
    if (!parsedId.ok) {
      return json({ ok: false, error: parsedId.message }, 400);
    }
    const result = await deleteNotice({
      supabase,
      schoolId: access.schoolId,
      id: parsedId.value.id,
    });
    if (!result.ok) {
      return json({ ok: false, error: result.message }, 404);
    }
    return json({ ok: true });
  }

  const parsed = parseNoticeWriteInput(body);
  if (!parsed.ok) {
    return json({ ok: false, error: parsed.message }, 400);
  }
  if (!parsed.value.id) {
    return json({ ok: false, error: "A notice id is required." }, 400);
  }

  const result = await updateNotice({
    supabase,
    schoolId: access.schoolId,
    values: parsed.value,
  });
  if (!result.ok) {
    return json({ ok: false, error: result.message }, 404);
  }
  return json({ ok: true, notice: result.notice });
}
