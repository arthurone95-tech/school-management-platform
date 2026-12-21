import "server-only";

import type { createSupabaseAdminClient } from "@/lib/supabase/admin";

type AdminClient = ReturnType<typeof createSupabaseAdminClient>;

export type SubscriptionStatus = "active" | "grace" | "expired" | "suspended" | "cancelled";

export interface OwnerSchoolRow {
  readonly id: string;
  readonly name: string;
  readonly code: string;
  readonly planName: string;
  readonly learnerLimit: number | null;
  readonly subscriptionStatus: SubscriptionStatus;
  readonly licenceExpiresOn: string | null;
  readonly readOnly: boolean;
  readonly activeLearnerCount: number;
  readonly totalLearnerCount: number;
}

function asStatus(value: unknown): SubscriptionStatus {
  const v = typeof value === "string" ? value : "active";
  if (v === "active" || v === "grace" || v === "expired" || v === "suspended" || v === "cancelled") return v;
  return "active";
}

export async function listOwnerSchools(admin: AdminClient): Promise<OwnerSchoolRow[] | null> {
  const { data: schools, error } = await admin
    .from("schools")
    .select("id,name,code,plan_name,learner_limit,subscription_status,licence_expires_on,read_only")
    .order("name", { ascending: true });
  if (error || !schools) return null;

  // Counted per school rather than reading every learner row: the console only
  // needs totals and must never carry learner personal data.
  return Promise.all(
    (schools as Array<Record<string, unknown>>).map(async (s) => {
      const id = String(s.id);
      const [activeCount, totalCount] = await Promise.all([
        admin
          .from("learners")
          .select("id", { count: "exact", head: true })
          .eq("school_id", id)
          .eq("status", "active"),
        admin
          .from("learners")
          .select("id", { count: "exact", head: true })
          .eq("school_id", id),
      ]);

      return {
        id,
        name: String(s.name ?? ""),
        code: String(s.code ?? ""),
        planName: String(s.plan_name ?? "pilot_free"),
        learnerLimit: (s.learner_limit as number | null) ?? null,
        subscriptionStatus: asStatus(s.subscription_status),
        licenceExpiresOn: (s.licence_expires_on as string | null) ?? null,
        readOnly: s.read_only === true,
        activeLearnerCount: activeCount.count ?? 0,
        totalLearnerCount: totalCount.count ?? 0,
      };
    }),
  );
}

export interface CreateSchoolInput {
  readonly schoolName: string;
  readonly schoolCode: string;
  readonly ownerEmail: string;
  readonly ownerFirstName: string;
  readonly ownerLastName: string;
  readonly planName: string;
  readonly learnerLimit: number | null;
  readonly subscriptionStatus: SubscriptionStatus;
  readonly licenceExpiresOn: string | null;
  readonly readOnly: boolean;
}

function isEmail(value: string): boolean {
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value);
}

export function normalizeCreateSchoolInput(body: unknown):
  | { ok: true; value: CreateSchoolInput }
  | { ok: false; message: string } {
  if (typeof body !== "object" || body === null) return { ok: false, message: "Invalid request body." };
  const r = body as Record<string, unknown>;
  const schoolName = typeof r.schoolName === "string" ? r.schoolName.trim() : "";
  const schoolCode = typeof r.schoolCode === "string" ? r.schoolCode.trim().toUpperCase() : "";
  const ownerEmail = typeof r.ownerEmail === "string" ? r.ownerEmail.trim().toLowerCase() : "";
  const ownerFirstName = typeof r.ownerFirstName === "string" ? r.ownerFirstName.trim() : "";
  const ownerLastName = typeof r.ownerLastName === "string" ? r.ownerLastName.trim() : "";
  const planName = typeof r.planName === "string" && r.planName.trim() ? r.planName.trim() : "pilot_free";
  const learnerLimit = r.learnerLimit === null || r.learnerLimit === undefined || r.learnerLimit === ""
    ? null
    : Number(r.learnerLimit);
  const subscriptionStatus = asStatus(r.subscriptionStatus);
  const licenceExpiresOn = typeof r.licenceExpiresOn === "string" && r.licenceExpiresOn.trim()
    ? r.licenceExpiresOn.trim()
    : null;
  const readOnly = r.readOnly === true;

  if (schoolName.length < 2 || schoolName.length > 120) return { ok: false, message: "School name must be between 2 and 120 characters." };
  if (!/^[A-HJ-NP-RT-Y2-9]{4,10}$/.test(schoolCode)) return { ok: false, message: "School code must be 4-10 characters using A-Z and 2-9 (no I, O, 0, 1, S)." };
  if (!isEmail(ownerEmail)) return { ok: false, message: "Enter a valid owner email address." };
  if (ownerFirstName.length < 2 || ownerLastName.length < 2) return { ok: false, message: "Enter the owner's first and last name." };
  if (learnerLimit !== null && (!Number.isInteger(learnerLimit) || learnerLimit < 0)) return { ok: false, message: "Learner limit must be a whole number (0 or more), or empty for no limit." };
  if (licenceExpiresOn && !/^\d{4}-\d{2}-\d{2}$/.test(licenceExpiresOn)) return { ok: false, message: "Expiry date must be YYYY-MM-DD." };

  return {
    ok: true,
    value: { schoolName, schoolCode, ownerEmail, ownerFirstName, ownerLastName, planName, learnerLimit, subscriptionStatus, licenceExpiresOn, readOnly },
  };
}

export interface CreateSchoolResult {
  readonly schoolId: string;
  readonly schoolCode: string;
  readonly ownerUserId: string;
  readonly activationLink: string | null;
  readonly existingUser: boolean;
}

async function findAuthUserByEmail(admin: AdminClient, email: string): Promise<{ ok: true; userId: string | null } | { ok: false; message: string }> {
  // Admin API has no direct email lookup; list users in pages (small scale for owner console).
  let page = 1;
  const perPage = 200;
  for (;;) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage });
    if (error) return { ok: false, message: "Could not look up the owner account." };
    const match = data.users.find((u) => (u.email ?? "").toLowerCase() === email.toLowerCase());
    if (match) return { ok: true, userId: match.id };
    if (data.users.length < perPage) return { ok: true, userId: null };
    page += 1;
    if (page > 20) return { ok: false, message: "Could not confirm owner account safely." };
  }
}

async function createPendingStaffUserLocal(admin: AdminClient, email: string): Promise<{ ok: true; userId: string } | { ok: false; message: string; reason: "user_exists" | "other" }> {
  const { data, error } = await admin.auth.admin.createUser({
    email,
    email_confirm: false,
    app_metadata: { provisioned_by: "school-platform" },
  });
  if (error || !data.user) {
    const code = (error as { code?: string; message?: string } | null)?.code ?? (error as { message?: string } | null)?.message ?? "";
    const exists = code === "email_exists" || code === "user_already_exists" || code === "User already registered";
    return { ok: false, reason: exists ? "user_exists" : "other", message: exists ? "That email already has an account." : "The owner account could not be created." };
  }
  return { ok: true, userId: data.user.id };
}

export async function createSchoolWithOwnerInvite(
  admin: AdminClient,
  input: CreateSchoolInput,
  createdBy: string,
  appOrigin: string,
): Promise<{ ok: true; value: CreateSchoolResult } | { ok: false; message: string; status: number }> {
  const { data: existingSchool } = await admin.from("schools").select("id").eq("code", input.schoolCode).maybeSingle();
  if (existingSchool) return { ok: false, message: "That school code is already in use.", status: 409 };

  const { data: school, error: schoolError } = await admin
    .from("schools")
    .insert({
      name: input.schoolName,
      code: input.schoolCode,
      plan_name: input.planName,
      learner_limit: input.learnerLimit,
      subscription_status: input.subscriptionStatus,
      licence_expires_on: input.licenceExpiresOn,
      read_only: input.readOnly,
      assessment_mode: "ges_standard",
    })
    .select("id")
    .single<{ id: string }>();
  if (schoolError || !school) return { ok: false, message: "The school could not be created.", status: 500 };

  // Tracks an Auth user created by this request so a failed creation can undo
  // it. An existing user is never deleted.
  let createdOwnerUserId: string | null = null;

  const rollback = async () => {
    await admin.from("school_licences").delete().eq("school_id", school.id);
    await admin.from("school_members").delete().eq("school_id", school.id);
    await admin.from("schools").delete().eq("id", school.id);
    if (createdOwnerUserId) {
      await admin.auth.admin.deleteUser(createdOwnerUserId);
    }
  };

  const { error: licenceError } = await admin.from("school_licences").insert({
    school_id: school.id,
    plan_name: input.planName,
    learner_limit: input.learnerLimit,
    starts_on: null,
    expires_on: input.licenceExpiresOn,
    note: "Initial licence created by platform owner",
    recorded_by_user_id: createdBy,
  });
  if (licenceError) { await rollback(); return { ok: false, message: "The school could not be created.", status: 500 }; }

  const found = await findAuthUserByEmail(admin, input.ownerEmail);
  if (!found.ok) { await rollback(); return { ok: false, message: found.message, status: 500 }; }

  let ownerUserId = found.userId;
  let existingUser = !!ownerUserId;
  if (!ownerUserId) {
    const created = await createPendingStaffUserLocal(admin, input.ownerEmail);
    if (!created.ok) { await rollback(); return { ok: false, message: created.message, status: 409 }; }
    ownerUserId = created.userId;
    createdOwnerUserId = created.userId;
    existingUser = false;
  }

  // The ownership trigger only allows an owner membership once the school's
  // owner_user_id already points at that user, so assign it first.
  const { error: ownerPointerError } = await admin.from("schools").update({ owner_user_id: ownerUserId }).eq("id", school.id);
  if (ownerPointerError) { await rollback(); return { ok: false, message: "The school owner could not be assigned.", status: 500 }; }

  const { data: membership, error: memberErr } = await admin
    .from("school_members")
    .insert({
      school_id: school.id,
      user_id: ownerUserId,
      role: "school_owner",
      status: "invited",
      first_name: input.ownerFirstName,
      last_name: input.ownerLastName,
    })
    .select("id")
    .single<{ id: string }>();
  if (memberErr || !membership) { await rollback(); return { ok: false, message: "The owner membership could not be created.", status: 500 }; }

  // Reuse pending invitation by checking for existing unaccepted row (no token recoverable) else issue.
  const { data: pendingInvite } = await admin
    .from("staff_invitations")
    .select("id")
    .eq("school_id", school.id)
    .eq("membership_id", membership.id)
    .is("accepted_at", null)
    .is("revoked_at", null)
    .gt("expires_at", new Date().toISOString())
    .maybeSingle<{ id: string }>();

  let activationLink: string | null = null;
  if (!pendingInvite) {
    const { issueStaffInvitation } = await import("@/lib/server/staff-invitations");
    const issued = await issueStaffInvitation(admin, {
      schoolId: school.id,
      membershipId: membership.id,
      userId: ownerUserId,
      email: input.ownerEmail,
      role: "school_owner",
      invitedBy: createdBy,
    });
    if (!issued) { await rollback(); return { ok: false, message: "The owner activation link could not be created.", status: 500 }; }
    activationLink = `${appOrigin.replace(/\/$/, "")}/join#token=${encodeURIComponent(issued.token)}`;
  }

  return { ok: true, value: { schoolId: school.id, schoolCode: input.schoolCode, ownerUserId, activationLink, existingUser } };
}
