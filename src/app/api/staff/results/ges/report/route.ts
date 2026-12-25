import type { NextResponse } from "next/server";

import { reportWorkflowFromRow } from "@/lib/reports/workflow";
import { json } from "@/lib/server/http";
import { resolveSchoolAccess } from "@/lib/server/school-access";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value.trim());
}

function readString(value: unknown, max: number): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (trimmed.length > max) return undefined;
  return trimmed === "" ? null : trimmed;
}

function readNumber(value: unknown): number | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value === "number" && Number.isFinite(value)) return value;
  return undefined;
}

export async function GET(request: Request): Promise<NextResponse> {
  const supabase = await createSupabaseServerClient();
  const access = await resolveSchoolAccess(supabase, "result.record");
  if (!access.ok) {
    return json({ ok: false, error: access.message }, access.status);
  }

  const url = new URL(request.url);
  const learnerId = url.searchParams.get("learnerId");
  const termId = url.searchParams.get("termId");
  if (!isUuid(learnerId) || !isUuid(termId)) {
    return json({ ok: false, error: "Invalid learner or term." }, 400);
  }

  const { data, error } = await supabase
    .from("report_cards")
    .select(
      "status, submission_count, declined_reason, submitted_at, declined_at, confirmed_at, conduct, attitude, interest, teacher_remarks, promotion_decision, next_term_begins, attendance_present_override, attendance_total_override, fee_arrears, next_term_fee, total_balance, bill_item_1_amount, bill_item_2_amount, bill_item_3_amount, bill_item_4_amount",
    )
    .eq("school_id", access.schoolId)
    .eq("learner_id", learnerId.trim())
    .eq("term_id", termId.trim())
    .maybeSingle();

  if (error) {
    return json({ ok: false, error: "The report details could not be loaded." }, 500);
  }

  const { data: school } = await supabase
    .from("schools")
    .select("bill_optional_items")
    .eq("id", access.schoolId)
    .maybeSingle<{ bill_optional_items: unknown }>();
  const rawItems = school?.bill_optional_items;
  const defaults = ["School Fees", "Motivational Fees", "Maintenance Fees", "First Aid"];
  const billOptionalItems = Array.isArray(rawItems)
    ? rawItems
        .filter((v): v is string => typeof v === "string")
        .map((v) => v.trim())
        .filter((v) => v.length > 0)
        .slice(0, 4)
    : defaults;

  return json({
    ok: true,
    details: data ?? null,
    workflow: reportWorkflowFromRow(data ?? null),
    billOptionalItems,
  });
}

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

  const conduct = readString(record["conduct"], 100);
  const attitude = readString(record["attitude"], 100);
  const interest = readString(record["interest"], 100);
  const teacherRemarks = readString(record["teacherRemarks"], 500);
  const promotionDecisionRaw = record["promotionDecision"];
  const promotionDecision =
    promotionDecisionRaw === null
      ? null
      : typeof promotionDecisionRaw === "string" &&
          ["promote", "repeat", "pending"].includes(promotionDecisionRaw)
        ? promotionDecisionRaw
        : undefined;
  if (promotionDecision === undefined && promotionDecisionRaw !== undefined) {
    return json({ ok: false, error: "Invalid promotion decision." }, 400);
  }

  const nextTermBegins =
    record["nextTermBegins"] === null
      ? null
      : typeof record["nextTermBegins"] === "string"
        ? record["nextTermBegins"]
        : undefined;
  if (nextTermBegins === undefined && record["nextTermBegins"] !== undefined) {
    return json({ ok: false, error: "Invalid next term date." }, 400);
  }

  const attendancePresent = readNumber(record["attendancePresentOverride"]);
  const attendanceTotal = readNumber(record["attendanceTotalOverride"]);
  const feeArrears = readNumber(record["feeArrears"]);
  const nextTermFee = readNumber(record["nextTermFee"]);
  const totalBalance = readNumber(record["totalBalance"]);
  const billItem1Amount = readNumber(record["billItem1Amount"]);
  const billItem2Amount = readNumber(record["billItem2Amount"]);
  const billItem3Amount = readNumber(record["billItem3Amount"]);
  const billItem4Amount = readNumber(record["billItem4Amount"]);

  if (
    [conduct, attitude, interest, teacherRemarks].some(
      (value) => value === undefined,
    ) ||
    [
      attendancePresent,
      attendanceTotal,
      feeArrears,
      nextTermFee,
      totalBalance,
      billItem1Amount,
      billItem2Amount,
      billItem3Amount,
      billItem4Amount,
    ].some((value) => value === undefined)
  ) {
    return json({ ok: false, error: "Invalid request body." }, 400);
  }

  const { error } = await supabase.rpc("save_report_details", {
    target_school_id: access.schoolId,
    target_learner_id: learnerId.trim(),
    target_term_id: termId.trim(),
    p_conduct: conduct ?? null,
    p_attitude: attitude ?? null,
    p_interest: interest ?? null,
    p_teacher_remarks: teacherRemarks ?? null,
    p_promotion_decision: promotionDecision ?? null,
    p_next_term_begins: nextTermBegins ?? null,
    p_attendance_present_override: attendancePresent ?? null,
    p_attendance_total_override: attendanceTotal ?? null,
    p_fee_arrears: feeArrears ?? null,
    p_next_term_fee: nextTermFee ?? null,
    p_bill_item_1_amount: billItem1Amount ?? null,
    p_bill_item_2_amount: billItem2Amount ?? null,
    p_bill_item_3_amount: billItem3Amount ?? null,
    p_bill_item_4_amount: billItem4Amount ?? null,
  });

  if (error) {
    const message = error.message.includes("awaiting review")
      ? "This report card is waiting for administrator review and cannot be edited."
      : error.message.includes("confirmed report")
        ? "This report card is approved and cannot be edited."
        : error.message.includes("not permitted")
          ? "Only the assigned class teacher can edit report details."
          : "The report details could not be saved.";
    return json({ ok: false, error: message }, 400);
  }

  return json({ ok: true });
}