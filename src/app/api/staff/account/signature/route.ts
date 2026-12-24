import type { NextResponse } from "next/server";

import { json } from "@/lib/server/http";
import {
  REPORT_SIGNATURE_TTL_SECONDS,
  signedAssetUrl,
} from "@/lib/security/private-storage";
import { loadStaffContext } from "@/lib/server/staff-context";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const DATA_URL_PATTERN = /^data:(image\/png);base64,([A-Za-z0-9+/]+={0,2})$/;
const MAX_IMAGE_BYTES = 2 * 1024 * 1024;

function hasPngMagic(bytes: Buffer): boolean {
  return (
    bytes.length >= 4 &&
    bytes.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))
  );
}

/**
 * Returns the signed-in staff member's own saved report-card signature, signed
 * for display. The teacher's signature lives on `school_members.signature_url`
 * (added in 20261230000003); this endpoint reads only the caller's own row.
 */
export async function GET(): Promise<NextResponse> {
  const supabase = await createSupabaseServerClient();
  const context = await loadStaffContext(supabase);
  if (!context) {
    return json({ ok: false, error: "Not signed in." }, 401);
  }

  const { data: membership, error } = await supabase
    .from("school_members")
    .select("signature_url")
    .eq("user_id", context.userId)
    .eq("school_id", context.schoolId)
    .eq("status", "active")
    .maybeSingle<{ signature_url: string | null }>();

  if (error || !membership) {
    return json({ ok: false, error: "Your account could not be loaded." }, 404);
  }

  const url = await signedAssetUrl(
    supabase,
    membership.signature_url,
    REPORT_SIGNATURE_TTL_SECONDS,
  );

  return json({
    ok: true,
    signatureUrl: url,
    hasSignature: Boolean(url),
  });
}

/**
 * Saves the caller's own drawn signature.
 *
 * Path is derived from the session (`{schoolId}/teacher-signature/{membershipId}.png`)
 * and the file is written with the admin client only after the session has
 * been verified. A membership id is never accepted from the request, so a
 * teacher can only ever write their own signature file.
 */
export async function POST(request: Request): Promise<NextResponse> {
  const supabase = await createSupabaseServerClient();
  const context = await loadStaffContext(supabase);
  if (!context) {
    return json({ ok: false, error: "Not signed in." }, 401);
  }

  const { data: membership, error: membershipError } = await supabase
    .from("school_members")
    .select("id")
    .eq("user_id", context.userId)
    .eq("school_id", context.schoolId)
    .eq("status", "active")
    .maybeSingle<{ id: string }>();

  if (membershipError || !membership) {
    return json({ ok: false, error: "Your account could not be loaded." }, 404);
  }

  // The signature is attached on report card submission, which requires
  // result.record. Reject callers without it.
  if (!(await context.hasPermission("result.record"))) {
    return json(
      { ok: false, error: "You cannot save a report card signature." },
      403,
    );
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
  const dataUrl = (body as Record<string, unknown>)["dataUrl"];
  if (typeof dataUrl !== "string") {
    return json({ ok: false, error: "A signature image is required." }, 400);
  }

  const match = DATA_URL_PATTERN.exec(dataUrl.trim());
  if (!match) {
    return json(
      { ok: false, error: "The signature must be a PNG drawing." },
      400,
    );
  }

  const bytes = Buffer.from(match[2], "base64");
  if (bytes.length === 0 || bytes.length > MAX_IMAGE_BYTES) {
    return json(
      { ok: false, error: "The signature must be 2 MB or smaller." },
      400,
    );
  }
  if (!hasPngMagic(bytes)) {
    return json({ ok: false, error: "The signature image is not valid." }, 400);
  }

  const path = `${context.schoolId}/teacher-signature/${membership.id}.png`;
  const admin = createSupabaseAdminClient();

  const { error: uploadError } = await admin.storage
    .from("school-assets")
    .upload(path, bytes, { contentType: "image/png", upsert: true });

  if (uploadError) {
    return json(
      { ok: false, error: "The signature could not be uploaded." },
      500,
    );
  }

  const { error: updateError } = await admin
    .from("school_members")
    .update({ signature_url: path })
    .eq("id", membership.id)
    .eq("school_id", context.schoolId);

  if (updateError) {
    return json(
      { ok: false, error: "The signature could not be saved." },
      500,
    );
  }

  const url = await signedAssetUrl(supabase, path, REPORT_SIGNATURE_TTL_SECONDS);
  return json({ ok: true, path, signatureUrl: url });
}