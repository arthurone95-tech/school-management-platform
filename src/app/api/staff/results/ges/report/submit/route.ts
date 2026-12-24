import type { NextResponse } from "next/server";

import { missingReportDetailLabels } from "@/lib/reports/submit-validation";
import { getAssessmentMode } from "@/lib/server/assessment-mode";
import { getCustomSheet } from "@/lib/server/custom-results";
import { getGesSheet } from "@/lib/server/ges-results";
import { json } from "@/lib/server/http";
import { resolveSchoolAccess } from "@/lib/server/school-access";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { utcToday } from "@/lib/dates";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value.trim());
}

/** A class teacher submits their learner's report card for administrator review. */
export async function POST(request: Request): Promise<NextResponse> {
  const supabase = await createSupabaseServerClient();
  const access = await resolveSchoolAccess(supabase, "result.record");
  if (!access.ok) {
    return json({ ok: false, error: access.message }, access.status);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Invalid request body." }, 400);
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return json({ ok: false, error: "Invalid request body." }, 400);
  }
  const record = body as Record<string, unknown>;
  const learnerId = record["learnerId"];
  const termId = record["termId"];
  if (!isUuid(learnerId) || !isUuid(termId)) {
    return json({ ok: false, error: "Invalid learner or term." }, 400);
  }
  const cleanLearnerId = learnerId.trim();
  const cleanTermId = termId.trim();

  // Read the learner's active class through a narrowly-gated database function.
  // The teacher cannot read learner_class_placements directly (RLS requires
  // learner.read, which teachers deliberately do not hold), so a direct select
  // returned no row and produced a false "not currently in a class" error. The
  // function checks result.record and class-teacher assignment internally.
  const [placementResult, cardResult] = await Promise.all([
    supabase.rpc("current_class_for_report", {
      target_school_id: access.schoolId,
      target_learner_id: cleanLearnerId,
    }),
    supabase
      .from("report_cards")
      .select(
        "conduct, attitude, interest, teacher_remarks, promotion_decision, next_term_begins",
      )
      .eq("school_id", access.schoolId)
      .eq("learner_id", cleanLearnerId)
      .eq("term_id", cleanTermId)
      .maybeSingle<{
        conduct: string | null;
        attitude: string | null;
        interest: string | null;
        teacher_remarks: string | null;
        promotion_decision: string | null;
        next_term_begins: string | null;
      }>(),
  ]);

  if (placementResult.error) {
    return json(
      { ok: false, error: "The learner's class could not be read." },
      500,
    );
  }

  const classId =
    typeof placementResult.data === "string" &&
    placementResult.data.trim().length > 0
      ? placementResult.data
      : null;

  if (!classId) {
    return json(
      { ok: false, error: "That learner is not currently in a class." },
      400,
    );
  }

  const card = cardResult.data;

  const mode = await getAssessmentMode(supabase, access.schoolId);
  if (mode === null) {
    return json(
      { ok: false, error: "The assessment framework could not be read." },
      500,
    );
  }

  const sheetResult =
    mode === "custom"
      ? await getCustomSheet({
          supabase,
          schoolId: access.schoolId,
          classId,
          termId: cleanTermId,
          mayRecord: false,
        })
      : await getGesSheet({
          supabase,
          schoolId: access.schoolId,
          classId,
          termId: cleanTermId,
          mayRecord: false,
          today: utcToday(),
        });

  if (!sheetResult.ok) {
    return json({ ok: false, error: sheetResult.message }, 400);
  }

  const learnerEntry = sheetResult.sheet.learners.find(
    (entry) => entry.learnerId === cleanLearnerId,
  );
  if (!learnerEntry) {
    return json(
      { ok: false, error: "That learner is not in this class's sheet." },
      400,
    );
  }

  // Empty subject scores are allowed: a school may not offer every subject and
  // the teacher already acknowledged skipped scores in the Scores step. Only
  // the mandatory Report details are checked here and by submit_report_card.
  const missing = missingReportDetailLabels({
    conduct: card?.conduct ?? null,
    attitude: card?.attitude ?? null,
    interest: card?.interest ?? null,
    teacherRemarks: card?.teacher_remarks ?? null,
    promotionDecision: card?.promotion_decision ?? null,
    nextTermBegins: card?.next_term_begins ?? null,
  });

  if (missing.length > 0) {
    return json(
      {
        ok: false,
        error: `Complete these fields before submitting: ${missing.slice(0, 12).join(", ")}${missing.length > 12 ? ` and ${missing.length - 12} more` : ""}.`,
        missingFields: missing,
      },
      400,
    );
  }

  const { data, error } = await supabase.rpc("submit_report_card", {
    target_school_id: access.schoolId,
    target_learner_id: cleanLearnerId,
    target_term_id: cleanTermId,
  });

  if (error) {
    const message = error.message.includes("Complete these report details")
      ? error.message
      : error.message.includes("confirmed report")
        ? "This report card is already approved and cannot be changed."
        : error.message.includes("already pending")
          ? "This report card is already waiting for review."
          : error.message.includes("not permitted")
            ? "Only the assigned class teacher can submit this report card."
            : "The report card could not be submitted.";
    return json({ ok: false, error: message }, 400);
  }

  return json({ ok: true, reportCardId: data as string });
}