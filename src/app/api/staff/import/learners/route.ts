import type { NextResponse } from "next/server";

import type { CsvTable } from "@/lib/dataexchange/csv";
import { importLearners, xlsxTable } from "@/lib/server/dataexchange";
import { json } from "@/lib/server/http";
import { guardLearnerCreate } from "@/lib/server/licence-guards";
import { resolveSchoolAccess } from "@/lib/server/school-access";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Bulk import of a learner's existing class list (D-032), behind
 * `learner.import` (administrator only).
 *
 * Each row is validated by the same parser the single-student enrolment form
 * runs, and written by the same `enrolLearner` operation on the caller's session
 * client. There is deliberately no second write path: a bulk row is held to
 * exactly the same rules as a typed one, and the existing database constraints
 * apply unchanged.
 *
 * The response reports **every row**, created or not, with its file line number,
 * so a head teacher can fix the specific lines that failed and re-import just
 * those. Each created learner is audited by the existing `learners` trigger, and
 * each placement by its own.
 */

/** Refuses a request body large enough to be an unbounded batch. */
const MAX_BODY_BYTES = 2 * 1024 * 1024;

export async function POST(request: Request): Promise<NextResponse> {
  const supabase = await createSupabaseServerClient();

  const access = await resolveSchoolAccess(supabase, "learner.import");
  if (!access.ok) {
    return json({ ok: false, error: access.message }, access.status);
  }

  const declared = request.headers.get("content-length");
  if (declared !== null && Number(declared) > MAX_BODY_BYTES) {
    return json(
      {
        ok: false,
        error: "That file is too large. Split it and import in parts.",
      },
      413,
    );
  }

  let body: unknown;
  try {
    const text = await request.text();
    if (text.length > MAX_BODY_BYTES) {
      return json(
        {
          ok: false,
          error: "That file is too large. Split it and import in parts.",
        },
        413,
      );
    }
    body = JSON.parse(text);
  } catch {
    return json({ ok: false, error: "Invalid request body." }, 400);
  }

  const record =
    typeof body === "object" && body !== null
      ? (body as Record<string, unknown>)
      : {};
  const csv = record.csv;
  const fileBase64 = record.fileBase64;

  let table: CsvTable | undefined;
  if (typeof fileBase64 === "string" && fileBase64.trim().length > 0) {
    const parsedFile = await xlsxTable(Buffer.from(fileBase64, "base64"));
    if (!parsedFile.ok) {
      return json({ ok: false, error: parsedFile.message }, 400);
    }
    table = parsedFile.value;
  } else if (typeof csv !== "string" || csv.trim().length === 0) {
    return json(
      { ok: false, error: "Choose a CSV or Excel file to import." },
      400,
    );
  }

  const gate = await guardLearnerCreate(supabase, access.schoolId);
  if (!gate.ok) return gate.response;

  const outcome = await importLearners({
    supabase,
    schoolId: access.schoolId,
    userId: access.userId,
    ...(table ? { table } : { csv: csv as string }),
  });

  if (!outcome.ok) {
    return json({ ok: false, error: outcome.message }, 400);
  }

  return json({ ok: true, ...outcome.result });
}
