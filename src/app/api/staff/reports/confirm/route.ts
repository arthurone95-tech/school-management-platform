import type { NextResponse } from "next/server";

import { json } from "@/lib/server/http";
import {
  REPORT_SIGNATURE_TTL_SECONDS,
  signedAssetUrl,
} from "@/lib/security/private-storage";
import { resolveSchoolAccess } from "@/lib/server/school-access";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type ServerClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;

/**
 * The signature lives in the private school-assets bucket. The stored value may
 * be an object path or an older URL, so it is always re-signed (1 hour) with the
 * caller's session client after the permission check above.
 */
async function withSignedSignature<T>(
  supabase: ServerClient,
  data: T,
): Promise<T> {
  if (typeof data !== "object" || data === null) return data;
  const copy: Record<string, unknown> = { ...(data as Record<string, unknown>) };
  let changed = false;
  for (const key of ["headmaster_signature_url", "signature_asset_url"]) {
    const value = copy[key];
    if (typeof value === "string" && value.trim() !== "") {
      copy[key] = await signedAssetUrl(
        supabase,
        value,
        REPORT_SIGNATURE_TTL_SECONDS,
      );
      changed = true;
    }
  }
  return changed ? (copy as T) : data;
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value.trim());
}

export async function POST(request: Request): Promise<NextResponse> {
  const supabase = await createSupabaseServerClient();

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
  if (!isUuid(learnerId)) {
    return json({ ok: false, error: "Invalid learner." }, 400);
  }

  const status = record["status"];
  const loadOnly =
    status === undefined &&
    record["headmasterRemark"] === undefined &&
    record["headmasterSignatureUrl"] === undefined &&
    record["feeArrears"] === undefined &&
    record["nextTermFee"] === undefined &&
    record["totalBalance"] === undefined;

  const access = await resolveSchoolAccess(
    supabase,
    loadOnly ? "assessment.read" : "report.read",
  );
  if (!access.ok) {
    return json({ ok: false, error: access.message }, access.status);
  }

  const { data: learner } = await supabase
    .from("learners")
    .select("id")
    .eq("id", learnerId.trim())
    .eq("school_id", access.schoolId)
    .maybeSingle<{ id: string }>();

  if (!learner) {
    return json({ ok: false, error: "The learner could not be found." }, 404);
  }

  if (loadOnly) {
    let query = supabase
      .from("report_cards")
      .select(
        "id, status, submission_count, headmaster_remark, headmaster_signature_url, sign_off_mode, signatory_name, signatory_title, signature_asset_url, confirmed_at, framework, framework_snapshot",
      )
      .eq("school_id", access.schoolId)
      .eq("learner_id", learnerId.trim())
      .eq("status", "confirmed");

    if (typeof termId === "string" && isUuid(termId)) {
      query = query.eq("term_id", termId.trim());
    }

    const { data, error } = await query
      .order("confirmed_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) {
      return json(
        { ok: false, error: "The report card could not be loaded." },
        500,
      );
    }

    return json({
      ok: true,
      reportCard: await withSignedSignature(supabase, data ?? null),
    });
  }

  if (!isUuid(termId)) {
    return json({ ok: false, error: "Invalid term." }, 400);
  }

  if (status !== undefined && status !== "draft" && status !== "confirmed") {
    return json({ ok: false, error: "Invalid report status." }, 400);
  }

  // All report card writes now go through teacher submission and administrator
  // review. This legacy endpoint must not allow a pending or draft card to be
  // approved directly without the teacher's submission.
  if (status === "confirmed") {
    const { error: reviewError } = await supabase.rpc("review_report_card", {
      target_school_id: access.schoolId,
      target_learner_id: learnerId.trim(),
      target_term_id: termId.trim(),
      p_decision: "approve",
      p_reason: null,
    });
    if (reviewError) {
      return json(
        {
          ok: false,
          error: reviewError.message.includes("Configure a headmaster signature")
            ? reviewError.message
            : "Only pending report cards can be approved.",
        },
        400,
      );
    }
    return json({ ok: true });
  }

  return json(
    {
      ok: false,
      error:
        "Report cards are changed through the teacher submission and administrator review workflow.",
    },
    400,
  );
}
