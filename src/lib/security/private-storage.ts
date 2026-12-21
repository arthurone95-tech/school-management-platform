import "server-only";

import type { createSupabaseServerClient } from "@/lib/supabase/server";

type ServerClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;

/** Bucket that holds school-owned files. It is private (Batch 1 migration). */
export const SCHOOL_ASSETS_BUCKET = "school-assets";

/** 10 minutes: notice attachments shown in the Notice Board. */
export const NOTICE_ATTACHMENT_TTL_SECONDS = 10 * 60;
/** 1 hour: headmaster signature rendered on a report card. */
export const REPORT_SIGNATURE_TTL_SECONDS = 60 * 60;

/**
 * Extracts the object path from a stored value.
 *
 * Older rows may hold a public (or signed) storage URL. New rows hold the bare
 * object path. Returns null for anything that is not one of those shapes, so a
 * caller can never be tricked into signing an arbitrary URL.
 */
export function storedAssetPath(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (trimmed === "") return null;
  if (/^https?:\/\//i.test(trimmed)) {
    const marker = `/storage/v1/object/`;
    const index = trimmed.indexOf(marker);
    if (index === -1) return null;
    const rest = trimmed.slice(index + marker.length);
    // public/<bucket>/<path> or sign/<bucket>/<path>?token=...
    const parts = rest.split("?")[0].split("/");
    const bucket = parts[1];
    if (bucket !== SCHOOL_ASSETS_BUCKET) return null;
    return parts.slice(2).join("/") || null;
  }
  // Reject absolute or traversal-like values.
  if (trimmed.startsWith("/") || trimmed.includes("..")) return null;
  return trimmed;
}

/**
 * Turns a stored object path (or legacy URL) into a short-lived signed URL
 * using the caller's session client, so storage access stays subject to the
 * same authorization and storage policies as the request that asked for it.
 */
export async function signedAssetUrl(
  supabase: ServerClient,
  stored: string | null | undefined,
  expiresInSeconds: number,
): Promise<string | null> {
  const path = storedAssetPath(stored);
  if (!path) return null;
  const { data, error } = await supabase.storage
    .from(SCHOOL_ASSETS_BUCKET)
    .createSignedUrl(path, expiresInSeconds);
  if (error) return null;
  return data?.signedUrl ?? null;
}
