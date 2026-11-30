import type { NextResponse } from "next/server";

import { json } from "@/lib/server/http";
import { resolveSchoolAccess } from "@/lib/server/school-access";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET(request: Request): Promise<NextResponse> {
  const supabase = await createSupabaseServerClient();
  const access = await resolveSchoolAccess(supabase, "report.read");
  if (!access.ok) {
    return json({ ok: false, error: access.message }, access.status);
  }

  const url = new URL(request.url);
  const classId = url.searchParams.get("classId");
  const termId = url.searchParams.get("termId");
  const status = url.searchParams.get("status");
  const search = url.searchParams.get("search");

  let query = supabase
    .from("report_cards")
    .select(
      "id, learner_id, class_id, term_id, status, confirmed_at, fee_arrears, next_term_fee, total_balance, learners(first_name, last_name), classes(name), terms(name)",
    )
    .eq("school_id", access.schoolId);

  if (classId) query = query.eq("class_id", classId);
  if (termId) query = query.eq("term_id", termId);
  if (status && (status === "draft" || status === "confirmed")) {
    query = query.eq("status", status);
  }

  const { data, error } = await query.order("confirmed_at", { ascending: false });
  if (error) {
    return json({ ok: false, error: "The report cards could not be loaded." }, 500);
  }

  const rows = (data ?? []).map((row: Record<string, unknown>) => {
    const learner = Array.isArray(row.learners) ? row.learners[0] : row.learners;
    const klass = Array.isArray(row.classes) ? row.classes[0] : row.classes;
    const term = Array.isArray(row.terms) ? row.terms[0] : row.terms;
    const name = [learner?.first_name, learner?.last_name].filter(Boolean).join(" ").trim();
    if (search && !name.toLowerCase().includes(search.toLowerCase())) {
      return null;
    }
    return {
      id: row.id as string,
      learnerId: row.learner_id as string,
      learnerName: name || "Unknown learner",
      className: klass?.name ?? "Unknown class",
      termName: term?.name ?? "Unknown term",
      status: row.status as string,
      confirmedAt: row.confirmed_at as string | null,
      feeArrears: row.fee_arrears as number | null,
      nextTermFee: row.next_term_fee as number | null,
      totalBalance: row.total_balance as number | null,
    };
  }).filter(Boolean);

  return json({ ok: true, reportCards: rows });
}