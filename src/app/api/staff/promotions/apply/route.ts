import type { NextResponse } from "next/server";

import { changePlacement } from "@/lib/server/enrolment";
import { json } from "@/lib/server/http";
import { resolveSchoolAccess } from "@/lib/server/school-access";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: Request): Promise<NextResponse> {
  const supabase = await createSupabaseServerClient();
  const access = await resolveSchoolAccess(supabase, "report.read");
  if (!access.ok) {
    return json({ ok: false, error: access.message }, access.status);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Invalid request body." }, 400);
  }

  const termId =
    typeof body === "object" && body !== null
      ? (body as Record<string, unknown>)["termId"]
      : null;
  if (typeof termId !== "string" || !UUID_PATTERN.test(termId)) {
    return json({ ok: false, error: "Invalid term." }, 400);
  }

  const { data: reports, error: reportsError } = await supabase
    .from("report_cards")
    .select("id, learner_id, class_id, promotion_decision, promotion_applied_at")
    .eq("school_id", access.schoolId)
    .eq("term_id", termId)
    .eq("status", "confirmed")
    .in("promotion_decision", ["promote", "repeat", "graduate"]);

  if (reportsError) {
    return json({ ok: false, error: "Promotions could not be loaded." }, 500);
  }

  const { data: classes } = await supabase
    .from("classes")
    .select("id, name, sort_order, ges_level")
    .eq("school_id", access.schoolId)
    .eq("is_active", true)
    .order("sort_order", { ascending: true });

  const orderedClasses = classes ?? [];
  let promoted = 0;
  let graduated = 0;
  let repeated = 0;
  const skipped: string[] = [];

  for (const report of reports ?? []) {
    if (report.promotion_applied_at) continue;
    const decision = report.promotion_decision as string;
    const learnerId = report.learner_id as string;
    const classId = report.class_id as string;

    if (decision === "repeat") {
      repeated += 1;
    } else if (decision === "graduate") {
      await supabase
        .from("learners")
        .update({ status: "inactive" })
        .eq("id", learnerId)
        .eq("school_id", access.schoolId);
      graduated += 1;
    } else if (decision === "promote") {
      const currentIndex = orderedClasses.findIndex((klass) => klass.id === classId);
      const nextClass =
        currentIndex >= 0 && currentIndex + 1 < orderedClasses.length
          ? orderedClasses[currentIndex + 1]
          : null;
      if (!nextClass) {
        skipped.push(learnerId);
        continue;
      }
      await changePlacement({
        supabase,
        schoolId: access.schoolId,
        userId: access.userId,
        learnerId,
        classId: nextClass.id as string,
      });
      promoted += 1;
    }

    const admin = createSupabaseAdminClient();
    await admin
      .from("report_cards")
      .update({ promotion_applied_at: new Date().toISOString() })
      .eq("id", report.id as string)
      .eq("school_id", access.schoolId);
  }

  const admin = createSupabaseAdminClient();
  await admin.from("audit_events").insert({
    school_id: access.schoolId,
    actor_user_id: access.userId,
    action: "apply_promotions",
    target_table: "report_cards",
    target_id: null,
    details: {
      termId,
      promoted,
      graduated,
      repeated,
      skipped,
    },
  });

  return json({
    ok: true,
    promoted,
    graduated,
    repeated,
    skipped,
  });
}