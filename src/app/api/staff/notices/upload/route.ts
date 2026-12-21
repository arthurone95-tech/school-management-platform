import { randomUUID } from "node:crypto";

import type { NextResponse } from "next/server";

import { json } from "@/lib/server/http";
import { resolveSchoolAccess } from "@/lib/server/school-access";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const MAX_FILE_BYTES = 2 * 1024 * 1024;
const DATA_URL_PATTERN =
  /^data:(image\/(?:png|jpeg|webp)|application\/pdf);base64,([A-Za-z0-9+/]+={0,2})$/;

function hasMagicBytes(bytes: Buffer, contentType: string): boolean {
  if (contentType === "image/png") {
    return bytes.length >= 4 && bytes.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  }
  if (contentType === "image/jpeg") {
    return bytes.length >= 3 && bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]));
  }
  if (contentType === "image/webp") {
    return (
      bytes.length >= 12 &&
      bytes.subarray(0, 4).toString("ascii") === "RIFF" &&
      bytes.subarray(8, 12).toString("ascii") === "WEBP"
    );
  }
  return bytes.subarray(0, 5).toString("ascii") === "%PDF-";
}

/** Uploads a Notice Board image or PDF into the school-owned asset path. */
export async function POST(request: Request): Promise<NextResponse> {
  const supabase = await createSupabaseServerClient();
  const access = await resolveSchoolAccess(supabase, "notice.manage");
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
  const payload = body as Record<string, unknown>;
  const dataUrl = payload["dataUrl"];
  if (typeof dataUrl !== "string") {
    return json({ ok: false, error: "An attachment is required." }, 400);
  }

  const match = DATA_URL_PATTERN.exec(dataUrl.trim());
  if (!match) {
    return json(
      { ok: false, error: "Use a PNG, JPEG, WebP or PDF file." },
      400,
    );
  }

  const contentType = match[1];
  const bytes = Buffer.from(match[2], "base64");
  if (bytes.length === 0 || bytes.length > MAX_FILE_BYTES) {
    return json({ ok: false, error: "The file must be 2 MB or smaller." }, 400);
  }
  if (!hasMagicBytes(bytes, contentType)) {
    return json({ ok: false, error: "The attachment is not valid." }, 400);
  }

  const name = typeof payload["name"] === "string" ? payload["name"].trim().slice(0, 200) : "";
  const extension =
    contentType === "image/jpeg"
      ? "jpg"
      : contentType === "application/pdf"
        ? "pdf"
        : contentType.slice(6);
  const path = `${access.schoolId}/notice/${randomUUID()}.${extension}`;

  const { error: uploadError } = await supabase.storage
    .from("school-assets")
    .upload(path, bytes, { contentType, upsert: false });

  if (uploadError) {
    return json({ ok: false, error: "The attachment could not be uploaded." }, 500);
  }

  // The bucket is private: return the object path to store, plus a short-lived
  // signed URL (10 minutes) only for the immediate preview in the form.
  const { data: signed } = await supabase.storage
    .from("school-assets")
    .createSignedUrl(path, 10 * 60);
  return json(
    {
      ok: true,
      path,
      url: signed?.signedUrl ?? null,
      name: name || `notice-attachment.${extension}`,
      contentType,
    },
    201,
  );
}
