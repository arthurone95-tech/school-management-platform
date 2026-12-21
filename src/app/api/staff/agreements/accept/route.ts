import type { NextResponse } from "next/server";

import { json } from "@/lib/server/http";
import {
  CURRENT_DATA_PROCESSING_VERSION,
  CURRENT_TERMS_VERSION,
} from "@/lib/server/privacy/agreements";
import { loadStaffContext } from "@/lib/server/staff-context";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Records a school owner/administrator accepting the current agreement.
 *
 * Agreement acceptance is an approved data-rights action: it must still work
 * while a school is read-only or suspended, so this route checks membership and
 * role directly instead of the normal write-gated permission check. The
 * SECURITY DEFINER function binds the school and user from the session and
 * repeats the role check in the database.
 */
export async function POST(request: Request): Promise<NextResponse> {
  const supabase = await createSupabaseServerClient();

  const context = await loadStaffContext(supabase);
  if (!context) {
    return json({ ok: false, error: "Not signed in." }, 401);
  }
  if (context.role !== "school_owner" && context.role !== "school_administrator") {
    return json({ ok: false, error: "Not permitted." }, 403);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Invalid request body." }, 400);
  }
  const key = (body as { agreementKey?: unknown })?.agreementKey;
  if (key !== "terms" && key !== "data_processing") {
    return json({ ok: false, error: "Unknown agreement." }, 400);
  }
  const version =
    key === "terms" ? CURRENT_TERMS_VERSION : CURRENT_DATA_PROCESSING_VERSION;

  const { data, error } = await supabase.rpc("accept_school_agreement", {
    p_agreement_key: key,
    p_version: version,
  });

  if (error) {
    const msg = (error.message ?? "").toLowerCase();
    const status = msg.includes("not_permitted") ? 403 : 400;
    return json({ ok: false, error: "The agreement could not be recorded." }, status);
  }

  return json({ ok: true, agreement: data });
}
