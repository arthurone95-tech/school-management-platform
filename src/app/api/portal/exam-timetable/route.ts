import type { NextResponse } from "next/server";

import { json } from "@/lib/server/http";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET(): Promise<NextResponse> {
  const supabase = await createSupabaseServerClient();
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) {
    return json({ ok: false, error: "Not signed in." }, 401);
  }

  const { data, error } = await supabase.rpc("portal_my_exam_timetable");
  if (error) {
    return json({ ok: false, error: "Exam timetable could not be loaded." }, 500);
  }

  return json({ ok: true, slots: data ?? [] });
}