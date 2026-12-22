import type { NextResponse } from "next/server";

import { json } from "@/lib/server/http";
import { resolveOwnerAccess } from "@/lib/server/owner-access";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/** Owner-only licence/payment history across schools. No personal records. */

interface LicenceHistoryRow {
  readonly id: string;
  readonly school_id: string;
  readonly plan_name: string;
  readonly learner_limit: number | null;
  readonly starts_on: string | null;
  readonly expires_on: string | null;
  readonly amount_paid: number | null;
  readonly currency: string;
  readonly payment_reference: string | null;
  readonly note: string | null;
  readonly created_at: string;
  readonly schools:
    | { readonly name: string; readonly code: string }
    | { readonly name: string; readonly code: string }[]
    | null;
}

export async function GET(): Promise<NextResponse> {
  const supabase = await createSupabaseServerClient();
  const access = await resolveOwnerAccess(supabase);
  if (!access.ok) {
    return json({ ok: false, error: access.message }, access.status);
  }

  const admin = createSupabaseAdminClient();
  const { data, error } = await admin
    .from("school_licences")
    .select(
      "id, school_id, plan_name, learner_limit, starts_on, expires_on, amount_paid, currency, payment_reference, note, created_at, schools(name, code)",
    )
    .order("created_at", { ascending: false })
    .limit(100);

  if (error || !data) {
    return json({ ok: false, error: "Licence history could not be loaded." }, 500);
  }

  const licences = (data as unknown as LicenceHistoryRow[]).map((row) => {
    const school = Array.isArray(row.schools) ? row.schools[0] : row.schools;
    return {
      id: row.id,
      schoolId: row.school_id,
      schoolName: school?.name ?? "Unknown school",
      schoolCode: school?.code ?? "",
      planName: row.plan_name,
      learnerLimit: row.learner_limit,
      startsOn: row.starts_on,
      expiresOn: row.expires_on,
      amountPaid: row.amount_paid,
      currency: row.currency,
      paymentReference: row.payment_reference,
      note: row.note,
      createdAt: row.created_at,
    };
  });

  return json({ ok: true, licences });
}
