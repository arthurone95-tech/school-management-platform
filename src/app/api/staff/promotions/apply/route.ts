import type { NextResponse } from "next/server";

import {
  applyPromotions,
  buildPromotionPreview,
  type PromotionChoices,
} from "@/lib/server/promotions";
import { json } from "@/lib/server/http";
import { resolveSchoolAccess } from "@/lib/server/school-access";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function readChoices(value: unknown): PromotionChoices {
  if (typeof value !== "object" || value === null) return {};
  const choices: Record<string, string> = {};
  for (const [sourceClassId, targetClassId] of Object.entries(
    value as Record<string, unknown>,
  )) {
    if (
      UUID_PATTERN.test(sourceClassId) &&
      typeof targetClassId === "string" &&
      UUID_PATTERN.test(targetClassId)
    ) {
      choices[sourceClassId] = targetClassId;
    }
  }
  return choices;
}

/**
 * End-of-year promotions, stream-aware.
 *
 * `mode: "preview"` (the default) changes nothing and returns the plan.
 * `mode: "apply"` recomputes it, requires the literal confirmation PROMOTE and
 * marks each report card applied so a second run cannot move anyone twice.
 * Requires `promotion.apply` (school owner/administrator only), which the
 * licence write gate also blocks for a read-only school.
 */
export async function POST(request: Request): Promise<NextResponse> {
  const supabase = await createSupabaseServerClient();
  const access = await resolveSchoolAccess(supabase, "promotion.apply");
  if (!access.ok) {
    return json({ ok: false, error: access.message }, access.status);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Invalid request body." }, 400);
  }

  const record =
    typeof body === "object" && body !== null
      ? (body as Record<string, unknown>)
      : {};
  const termId = typeof record.termId === "string" ? record.termId : "";
  if (!UUID_PATTERN.test(termId)) {
    return json({ ok: false, error: "Invalid term." }, 400);
  }
  const choices = readChoices(record.choices);

  if (record.mode !== "apply") {
    const preview = await buildPromotionPreview({
      supabase,
      schoolId: access.schoolId,
      termId,
      choices,
    });
    if (!preview.ok) {
      return json({ ok: false, error: preview.message }, 400);
    }
    return json({ ok: true, preview: preview.preview });
  }

  const confirm = typeof record.confirm === "string" ? record.confirm : "";
  const applied = await applyPromotions({
    supabase,
    schoolId: access.schoolId,
    userId: access.userId,
    termId,
    choices,
    confirm,
  });
  if (!applied.ok) {
    return json({ ok: false, error: applied.message }, 400);
  }
  return json({ ok: true, result: applied.result });
}
