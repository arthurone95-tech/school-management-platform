import type { NextResponse } from "next/server";

import { json } from "@/lib/server/http";
import {
  reportWorkflowFromRow,
  reportStatusLabel,
  submissionCountLabel,
} from "@/lib/reports/workflow";
import { resolveSchoolAccess } from "@/lib/server/school-access";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value.trim());
}

/**
 * Administrator's review queue: every active learner in the chosen class and
 * term, with the report card workflow state of each one.
 */
export async function GET(request: Request): Promise<NextResponse> {
  const supabase = await createSupabaseServerClient();
  const access = await resolveSchoolAccess(supabase, "report.read");
  if (!access.ok) {
    return json({ ok: false, error: access.message }, access.status);
  }

  const url = new URL(request.url);
  const classId = url.searchParams.get("classId")?.trim() ?? "";
  const termId = url.searchParams.get("termId")?.trim() ?? "";
  const search = (url.searchParams.get("search") ?? "").trim().toLowerCase();
  if (!isUuid(classId) || !isUuid(termId)) {
    return json({ ok: false, error: "Choose a class and a term." }, 400);
  }

  const [{ data: rosterData, error: rosterError }, { data: cardData, error: cardError }] =
    await Promise.all([
      supabase.rpc("class_roster", {
        target_school_id: access.schoolId,
        target_class_id: classId,
      }),
      supabase
        .from("report_cards")
        .select(
          "learner_id, status, submission_count, declined_reason, submitted_at, declined_at, confirmed_at",
        )
        .eq("school_id", access.schoolId)
        .eq("term_id", termId),
    ]);

  if (rosterError || cardError || !rosterData) {
    return json(
      { ok: false, error: "The review queue could not be loaded." },
      500,
    );
  }

  const workflowByLearner = new Map(
    ((cardData ?? []) as Array<Record<string, unknown> & { learner_id: string }>).map(
      (row) => [row.learner_id, reportWorkflowFromRow(row)] as const,
    ),
  );

  const entries = (rosterData as Array<{
    learner_id: string;
    registration_number: string;
    full_name: string;
  }>)
    .filter(
      (learner) =>
        search.length === 0 ||
        learner.full_name.toLowerCase().includes(search) ||
        learner.registration_number.toLowerCase().includes(search),
    )
    .map((learner) => {
      const workflow = workflowByLearner.get(learner.learner_id) ?? {
        status: "in_progress" as const,
        submissionCount: 0,
        declinedReason: null,
        submittedAt: null,
        declinedAt: null,
        confirmedAt: null,
      };
      return {
        learnerId: learner.learner_id,
        fullName: learner.full_name,
        registrationNumber: learner.registration_number,
        status: workflow.status,
        statusLabel: reportStatusLabel(workflow.status),
        submissionCount: workflow.submissionCount,
        submissionLabel: submissionCountLabel(workflow.submissionCount),
        declinedReason: workflow.declinedReason,
        submittedAt: workflow.submittedAt,
        confirmedAt: workflow.confirmedAt,
      };
    });

  return json({ ok: true, entries });
}

/** Approve or decline one pending report card. */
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
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return json({ ok: false, error: "Invalid request body." }, 400);
  }
  const record = body as Record<string, unknown>;
  const learnerId = record["learnerId"];
  const termId = record["termId"];
  const decision = record["decision"];
  const reason = record["reason"];
  if (
    !isUuid(learnerId) ||
    !isUuid(termId) ||
    (decision !== "approve" && decision !== "decline")
  ) {
    return json({ ok: false, error: "Invalid review request." }, 400);
  }
  if (reason !== undefined && reason !== null && typeof reason !== "string") {
    return json({ ok: false, error: "Invalid review reason." }, 400);
  }

  const { error } = await supabase.rpc("review_report_card", {
    target_school_id: access.schoolId,
    target_learner_id: learnerId.trim(),
    target_term_id: termId.trim(),
    p_decision: decision,
    p_reason: typeof reason === "string" ? reason.trim() || null : null,
  });

  if (error) {
    if (error.message.includes("Configure a headmaster signature")) {
      return json({ ok: false, error: error.message }, 400);
    }
    if (error.message.includes("only pending reports")) {
      return json(
        {
          ok: false,
          error:
            "This report card is no longer pending. Reload the list and try again.",
        },
        409,
      );
    }
    return json(
      { ok: false, error: "The report card could not be reviewed." },
      400,
    );
  }

  return json({
    ok: true,
    status: decision === "approve" ? "approved" : "declined",
  });
}
