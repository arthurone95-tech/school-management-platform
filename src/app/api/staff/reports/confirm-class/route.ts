import type { NextResponse } from "next/server";

import { json } from "@/lib/server/http";
import { resolveSchoolAccess } from "@/lib/server/school-access";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value.trim());
}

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
  const classId = record["classId"];
  const termId = record["termId"];
  const confirm = record["confirm"];
  if (!isUuid(classId) || !isUuid(termId) || typeof confirm !== "boolean") {
    return json({ ok: false, error: "Invalid class, term or action." }, 400);
  }

  const { data: school } = await supabase
    .from("schools")
    .select("sign_off_mode, headmaster_name, headmaster_title, headmaster_signature_url")
    .eq("id", access.schoolId)
    .maybeSingle<{
      sign_off_mode: string | null;
      headmaster_name: string | null;
      headmaster_title: string | null;
      headmaster_signature_url: string | null;
    }>();

  const storedSignatureUrl = school?.headmaster_signature_url ?? null;
  const mode: "stamp" | "draw" =
    school?.sign_off_mode === "draw" ||
    (school?.sign_off_mode === "image" && storedSignatureUrl)
      ? "draw"
      : "stamp";
  const storeSignatureUrl = mode === "stamp" ? null : storedSignatureUrl;

  if (confirm && mode !== "stamp" && !storeSignatureUrl) {
    return json(
      {
        ok: false,
        error: "Configure a headmaster signature before confirming report cards.",
      },
      400,
    );
  }

  const update: Record<string, unknown> = confirm
    ? {
        status: "confirmed",
        confirmed_by: access.userId,
        confirmed_at: new Date().toISOString(),
        sign_off_mode: mode,
        signatory_name: school?.headmaster_name ?? null,
        signatory_title: school?.headmaster_title ?? null,
        signature_asset_url: storeSignatureUrl,
        headmaster_signature_url: storeSignatureUrl,
      }
    : {
        status: "draft",
        confirmed_by: null,
        confirmed_at: null,
        sign_off_mode: null,
        signatory_name: null,
        signatory_title: null,
        signature_asset_url: null,
      };

  const { error } = await supabase
    .from("report_cards")
    .update(update)
    .eq("school_id", access.schoolId)
    .eq("class_id", classId.trim())
    .eq("term_id", termId.trim());

  if (error) {
    return json({ ok: false, error: "The report cards could not be updated." }, 500);
  }

  return json({ ok: true });
}