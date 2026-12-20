import type { NextResponse } from "next/server";

import { isCustomAssessmentAllowed } from "@/lib/server/assessment-mode";
import { json } from "@/lib/server/http";
import { resolveSchoolAccess } from "@/lib/server/school-access";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { CustomFrameworkConfig } from "@/lib/school/custom-framework";

export async function GET(): Promise<NextResponse> {
  const supabase = await createSupabaseServerClient();
  const access = await resolveSchoolAccess(supabase, "school.manage");
  if (!access.ok) {
    return json({ ok: false, error: access.message }, access.status);
  }
  const customAllowed = await isCustomAssessmentAllowed(
    supabase,
    access.schoolId,
  );
  if (customAllowed !== true) {
    return json({ ok: false, error: "Not found." }, 404);
  }

  const { data, error } = await supabase
    .from("framework_versions")
    .select("id, version, status, config, activated_at, updated_at")
    .eq("school_id", access.schoolId)
    .order("version", { ascending: false });

  if (error) {
    return json({ ok: false, error: "The framework could not be loaded." }, 500);
  }

  const active = (data ?? []).find((row) => row.status === "active") ?? null;
  const draft = (data ?? []).find((row) => row.status === "draft") ?? null;

  return json({
    ok: true,
    active: active
      ? {
          id: active.id,
          version: active.version,
          config: active.config as CustomFrameworkConfig,
          activatedAt: active.activated_at,
        }
      : null,
    draft: draft
      ? {
          id: draft.id,
          version: draft.version,
          config: draft.config as CustomFrameworkConfig,
          updatedAt: draft.updated_at,
        }
      : null,
  });
}

export async function POST(request: Request): Promise<NextResponse> {
  const supabase = await createSupabaseServerClient();
  const access = await resolveSchoolAccess(supabase, "school.manage");
  if (!access.ok) {
    return json({ ok: false, error: access.message }, access.status);
  }
  const customAllowed = await isCustomAssessmentAllowed(
    supabase,
    access.schoolId,
  );
  if (customAllowed !== true) {
    return json({ ok: false, error: "Not found." }, 404);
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
  const config = (body as Record<string, unknown>)["config"];
  if (typeof config !== "object" || config === null || Array.isArray(config)) {
    return json({ ok: false, error: "Invalid framework configuration." }, 400);
  }

  const { data: versions } = await supabase
    .from("framework_versions")
    .select("id, version, status")
    .eq("school_id", access.schoolId)
    .order("version", { ascending: false });

  const existing = versions ?? [];
  const draft = existing.find((row) => row.status === "draft");
  const nextVersion =
    existing.length === 0 ? 1 : Math.max(...existing.map((row) => row.version)) + 1;
  const version = draft?.version ?? nextVersion;

  const payload = {
    school_id: access.schoolId,
    version,
    status: "draft",
    config,
    updated_at: new Date().toISOString(),
  };

  const { error } = await supabase
    .from("framework_versions")
    .upsert(payload, { onConflict: "school_id,version" });

  if (error) {
    return json({ ok: false, error: "The draft could not be saved." }, 500);
  }

  return json({ ok: true, version });
}
