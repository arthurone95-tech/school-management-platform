import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

import { createSupabaseAdminClient } from "@/lib/supabase/admin";

/**
 * Platform-administrative school creation.
 *
 * This route creates a tenant and its first school owner. It is intentionally
 * not a public signup endpoint: it requires the same server-only provisioning
 * secret as `/api/admin/provision-school` and never invents credentials. The
 * caller supplies the owner's email and password; the password is never echoed
 * back. All writes use the trusted service client and ownership is recorded on
 * the school row so migration 000010 can protect it.
 */

const SCHOOL_CODE_RE = /^[A-HJ-NP-RT-Y0-9]{4,10}$/;

interface CreateSchoolBody {
  readonly schoolName: string;
  readonly schoolCode: string;
  readonly ownerEmail: string;
  readonly ownerPassword: string;
}

function json(body: unknown, status = 200): NextResponse {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

function isEmail(value: string): boolean {
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value);
}

function parseBody(value: unknown): CreateSchoolBody | null {
  if (typeof value !== "object" || value === null) return null;
  const record = value as Record<string, unknown>;
  const schoolName = record.schoolName;
  const schoolCode = record.schoolCode;
  const ownerEmail = record.ownerEmail ?? record.adminEmail;
  const ownerPassword = record.ownerPassword ?? record.adminPassword;

  if (
    typeof schoolName !== "string" ||
    schoolName.trim().length < 2 ||
    schoolName.trim().length > 120
  ) {
    return null;
  }
  if (typeof schoolCode !== "string" || !SCHOOL_CODE_RE.test(schoolCode)) {
    return null;
  }
  if (typeof ownerEmail !== "string" || !isEmail(ownerEmail)) {
    return null;
  }
  if (typeof ownerPassword !== "string" || ownerPassword.length < 8) {
    return null;
  }

  return {
    schoolName: schoolName.trim(),
    schoolCode,
    ownerEmail: ownerEmail.trim().toLowerCase(),
    ownerPassword,
  };
}

const DEFAULT_GRADE_BANDS: ReadonlyArray<{
  minPercentage: number;
  label: string;
  remark: string;
  isPassing: boolean;
}> = [
  { minPercentage: 0, label: "F", remark: "Fail", isPassing: false },
  { minPercentage: 40, label: "D", remark: "Pass", isPassing: true },
  { minPercentage: 50, label: "C", remark: "Credit", isPassing: true },
  { minPercentage: 60, label: "B", remark: "Good", isPassing: true },
  { minPercentage: 70, label: "A", remark: "Very Good", isPassing: true },
  { minPercentage: 80, label: "A+", remark: "Excellent", isPassing: true },
];

export async function POST(request: NextRequest): Promise<NextResponse> {
  const expected = process.env.PROVISIONING_SECRET;
  const provided = request.headers.get("x-provision-secret");
  if (!expected || provided !== expected) {
    return json({ ok: false, error: "Unauthorized." }, 401);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Invalid request body." }, 400);
  }

  const parsed = parseBody(body);
  if (!parsed) {
    return json({ ok: false, error: "Invalid request body." }, 400);
  }

  const admin = createSupabaseAdminClient();

  // 1. Create the school.
  const { data: school, error: schoolError } = await admin
    .from("schools")
    .insert({ name: parsed.schoolName, code: parsed.schoolCode })
    .select("id, name, code")
    .single<{ id: string; name: string; code: string }>();

  if (schoolError || !school) {
    if (schoolError?.code === "23505") {
      return json(
        { ok: false, error: "That school code is already in use." },
        409,
      );
    }
    return json({ ok: false, error: "The school could not be created." }, 500);
  }

  // 2. Create the owner's Auth account with credentials supplied by the caller.
  const { data: userData, error: userError } =
    await admin.auth.admin.createUser({
      email: parsed.ownerEmail,
      password: parsed.ownerPassword,
      email_confirm: true,
      app_metadata: {
        provisioned_by: "school-platform",
        school_id: school.id,
      },
    });

  if (userError || !userData.user) {
    await admin.from("schools").delete().eq("id", school.id);
    const exists =
      userError?.code === "email_exists" ||
      userError?.code === "user_already_exists" ||
      userError?.message === "User already registered";
    return json(
      {
        ok: false,
        error: exists
          ? "That email already has an account."
          : "The owner account could not be created.",
      },
      exists ? 409 : 500,
    );
  }

  const userId = userData.user.id;

  // 3. Link the user as the school's active owner and record ownership.
  const { error: membershipError } = await admin.from("school_members").insert({
    school_id: school.id,
    user_id: userId,
    role: "school_owner",
    status: "active",
  });

  if (membershipError) {
    await admin.auth.admin.deleteUser(userId);
    await admin.from("schools").delete().eq("id", school.id);
    return json(
      { ok: false, error: "The membership could not be created." },
      500,
    );
  }

  const { error: ownershipError } = await admin
    .from("schools")
    .update({ owner_user_id: userId })
    .eq("id", school.id);

  if (ownershipError) {
    await admin.auth.admin.deleteUser(userId);
    await admin.from("schools").delete().eq("id", school.id);
    return json(
      { ok: false, error: "School ownership could not be recorded." },
      500,
    );
  }

  // 4. Seed default grading bands.
  const { error: bandsError } = await admin.from("grade_bands").insert(
    DEFAULT_GRADE_BANDS.map((band) => ({
      school_id: school.id,
      min_percentage: band.minPercentage,
      label: band.label,
      remark: band.remark,
      is_passing: band.isPassing,
    })),
  );

  const response = {
    ok: true,
    school: { id: school.id, name: school.name, code: school.code },
    // Kept under `admin` for compatibility with existing provisioning callers;
    // the person is the school owner and no password is returned.
    admin: { email: parsed.ownerEmail, userId },
    ...(bandsError
      ? {
          warning:
            "The school and owner were created, but the default grade bands could not be seeded.",
        }
      : {}),
  };
  return json(response, 201);
}
