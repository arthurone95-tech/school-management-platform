import type { NextResponse } from "next/server";

import { json } from "@/lib/server/http";
import { resolveSchoolAccess } from "@/lib/server/school-access";
import { getLearnerDetail } from "@/lib/server/enrolment";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Exports one learner's personal data held by this school (JSON). School-scoped,
 * permission-gated (learner.export). The learner id is posted in the body (not a
 * URL) and never logged.
 */
export async function POST(request: Request): Promise<NextResponse> {
  const supabase = await createSupabaseServerClient();
  const access = await resolveSchoolAccess(supabase, "learner.export");
  if (!access.ok) return json({ ok: false, error: access.message }, access.status);

  let body: unknown;
  try { body = await request.json(); } catch { return json({ ok: false, error: "Invalid request body." }, 400); }
  const learnerId = (body as { learnerId?: unknown })?.learnerId;
  if (typeof learnerId !== "string" || !learnerId) {
    return json({ ok: false, error: "learnerId is required." }, 400);
  }

  const detail = await getLearnerDetail(supabase, access.schoolId, learnerId);
  if (!detail) return json({ ok: false, error: "Learner not found." }, 404);

  // Minimal, factual export. No secrets, no credential hashes.
  const payload = {
    exportedAt: new Date().toISOString(),
    schoolId: access.schoolId,
    learner: {
      id: detail.id,
      registrationNumber: detail.registrationNumber,
      username: detail.username,
      firstName: detail.firstName,
      lastName: detail.lastName,
      gender: detail.gender,
      dateOfBirth: detail.dateOfBirth,
      residentialAddress: detail.residentialAddress,
      guardianPhone: detail.guardianPhone,
      guardianEmail: detail.guardianEmail,
      studentEmail: detail.studentEmail,
      healthStatus: detail.healthStatus,
      status: detail.status,
      portalAccessState: detail.portalAccessState,
      classId: detail.classId,
      className: detail.className,
      createdAt: detail.createdAt,
      erasedAt: detail.erasedAt,
      placementHistory: detail.placementHistory,
      attendanceHistory: detail.attendanceHistory,
      results: detail.results,
    },
  };

  return json({ ok: true, export: payload });
}
