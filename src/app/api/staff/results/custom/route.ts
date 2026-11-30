import type { NextResponse } from "next/server";

import {
  parseGesScoreSubmitInput,
  parseGesSheetQuery,
} from "@/lib/academics/ges-requests";
import { getAssessmentMode } from "@/lib/server/assessment-mode";
import { getCustomSheet, submitCustomScores } from "@/lib/server/custom-results";
import { listGesClasses, listGesTerms } from "@/lib/server/ges-results";
import { json } from "@/lib/server/http";
import { resolveSchoolAccess } from "@/lib/server/school-access";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const REASON_STATUS: Record<"not_found" | "duplicate" | "invalid" | "other", number> = {
  not_found: 404,
  duplicate: 409,
  invalid: 400,
  other: 500,
};

export async function GET(request: Request): Promise<NextResponse> {
  const supabase = await createSupabaseServerClient();
  const access = await resolveSchoolAccess(supabase, "assessment.read");
  if (!access.ok) {
    return json({ ok: false, error: access.message }, access.status);
  }
  const mode = await getAssessmentMode(supabase, access.schoolId);
  if (mode !== "custom") {
    return json(
      {
        ok: false,
        error:
          "This school uses the GES / NaCCA standard. Open the GES results view instead.",
      },
      409,
    );
  }

  const parsed = parseGesSheetQuery(new URL(request.url).searchParams);
  if (!parsed.ok) {
    return json({ ok: false, error: parsed.message }, 400);
  }

  const [classes, terms] = await Promise.all([
    listGesClasses(supabase, access.schoolId),
    listGesTerms(supabase, access.schoolId),
  ]);
  if (!classes || !terms) {
    return json({ ok: false, error: "The results options could not be loaded." }, 500);
  }

  const classId = parsed.value.classId ?? classes[0]?.id;
  const result = classId
    ? await getCustomSheet({
        supabase,
        schoolId: access.schoolId,
        classId,
        termId: parsed.value.termId,
        mayRecord: await supabase.rpc("has_school_permission", {
          target_school_id: access.schoolId,
          required_permission: "result.record",
        }).then(({ data }) => data === true),
      })
    : null;

  return json({
    ok: true,
    classes,
    terms,
    sheet: result && result.ok ? result.sheet : null,
  });
}

export async function POST(request: Request): Promise<NextResponse> {
  const supabase = await createSupabaseServerClient();
  const access = await resolveSchoolAccess(supabase, "result.record");
  if (!access.ok) {
    return json({ ok: false, error: access.message }, access.status);
  }
  const mode = await getAssessmentMode(supabase, access.schoolId);
  if (mode !== "custom") {
    return json({ ok: false, error: "Custom results are not active." }, 409);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Invalid request body." }, 400);
  }
  const parsed = parseGesScoreSubmitInput(body);
  if (!parsed.ok) {
    return json({ ok: false, error: parsed.message }, 400);
  }

  const { data: mayManage } = await supabase.rpc("has_school_permission", {
    target_school_id: access.schoolId,
    required_permission: "assessment.manage",
  });
  const result = await submitCustomScores({
    supabase,
    schoolId: access.schoolId,
    userId: access.userId,
    mayRecord: mayManage === true,
    submit: parsed.value,
  });

  if (!result.ok) {
    return json({ ok: false, error: result.message }, REASON_STATUS[result.reason]);
  }
  return json({ ok: true });
}
