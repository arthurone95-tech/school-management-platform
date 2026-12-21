import type { NextRequest } from "next/server";
import { json } from "@/lib/server/http";
import { resolveOwnerAccess } from "@/lib/server/owner-access";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const STATUSES = new Set(["active","grace","expired","suspended","cancelled"]);

export async function POST(request: NextRequest, context: { params: Promise<{ schoolId: string }> }) {
  const supabase = await createSupabaseServerClient();
  const access = await resolveOwnerAccess(supabase);
  if (!access.ok) return json({ ok: false, error: access.message }, access.status);

  const { schoolId } = await context.params;
  if (!schoolId) return json({ ok: false, error: "Invalid school." }, 400);

  let body: unknown;
  try { body = await request.json(); } catch { return json({ ok: false, error: "Invalid request body." }, 400); }
  if (typeof body !== "object" || body === null) return json({ ok: false, error: "Invalid request body." }, 400);
  const r = body as Record<string, unknown>;

  const planName = typeof r.planName === "string" && r.planName.trim() ? r.planName.trim() : "pilot_free";
  const learnerLimit = r.learnerLimit === null || r.learnerLimit === undefined || r.learnerLimit === "" ? null : Number(r.learnerLimit);
  const subscriptionStatus = typeof r.subscriptionStatus === "string" && STATUSES.has(r.subscriptionStatus) ? r.subscriptionStatus : null;
  const licenceExpiresOn = typeof r.licenceExpiresOn === "string" && r.licenceExpiresOn.trim() ? r.licenceExpiresOn.trim() : null;
  const readOnly = r.readOnly === true;
  const note = typeof r.note === "string" ? r.note.trim().slice(0, 500) : null;
  const amountPaid = r.amountPaid === null || r.amountPaid === undefined || r.amountPaid === "" ? null : Number(r.amountPaid);
  const paymentReference = typeof r.paymentReference === "string" ? r.paymentReference.trim().slice(0, 120) : null;

  if (learnerLimit !== null && (!Number.isInteger(learnerLimit) || learnerLimit < 0)) return json({ ok: false, error: "Learner limit must be a whole number or empty." }, 400);
  if (!subscriptionStatus) return json({ ok: false, error: "Choose a valid subscription status." }, 400);
  if (licenceExpiresOn && !/^\d{4}-\d{2}-\d{2}$/.test(licenceExpiresOn)) return json({ ok: false, error: "Expiry date must be YYYY-MM-DD." }, 400);
  if (amountPaid !== null && (!Number.isFinite(amountPaid) || amountPaid < 0)) return json({ ok: false, error: "Amount paid must be zero or more." }, 400);

  const admin = createSupabaseAdminClient();
  const { data: school, error: schoolError } = await admin
    .from("schools")
    .update({
      plan_name: planName,
      learner_limit: learnerLimit,
      subscription_status: subscriptionStatus,
      licence_expires_on: licenceExpiresOn,
      read_only: readOnly,
    })
    .eq("id", schoolId)
    .select("id")
    .maybeSingle<{ id: string }>();
  if (schoolError || !school) return json({ ok: false, error: "The school could not be updated." }, 500);

  const { error: histErr } = await admin.from("school_licences").insert({
    school_id: schoolId,
    plan_name: planName,
    learner_limit: learnerLimit,
    starts_on: null,
    expires_on: licenceExpiresOn,
    amount_paid: amountPaid,
    currency: "GHS",
    payment_reference: paymentReference,
    note,
    recorded_by_user_id: access.userId,
  });
  if (histErr) return json({ ok: false, error: "Licence updated, but history could not be recorded." }, 500);

  return json({ ok: true });
}