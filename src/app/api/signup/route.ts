import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

import { generateSchoolCode } from "@/lib/server/school-code";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

interface SignupBody {
  readonly schoolName: string;
  readonly adminEmail: string;
  readonly adminPassword: string;
}

function json(body: unknown, status = 200): NextResponse {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

type ParseResult =
  | { readonly ok: true; readonly value: SignupBody }
  | { readonly ok: false; readonly error: string };

function parseBody(value: unknown): ParseResult {
  if (typeof value !== "object" || value === null) {
    return { ok: false, error: "Invalid request body." };
  }
  const record = value as Record<string, unknown>;
  const schoolName = record.schoolName;
  const adminEmail = record.adminEmail;
  const adminPassword = record.adminPassword;

  if (
    typeof schoolName !== "string" ||
    schoolName.trim().length < 2 ||
    schoolName.trim().length > 120
  ) {
    return {
      ok: false,
      error: "School name must be between 2 and 120 characters.",
    };
  }
  if (typeof adminEmail !== "string" || adminEmail.trim().length < 6) {
    return {
      ok: false,
      error: "Administrator email must be at least 6 characters.",
    };
  }
  if (typeof adminPassword !== "string" || adminPassword.trim().length < 6) {
    return {
      ok: false,
      error: "Administrator password must be at least 6 characters.",
    };
  }

  return {
    ok: true,
    value: {
      schoolName: schoolName.trim(),
      adminEmail: adminEmail.trim(),
      adminPassword: adminPassword.trim(),
    },
  };
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const body = await request.json();
  const parsed = parseBody(body);
  if (!parsed.ok) {
    return json({ ok: false, error: parsed.error }, 400);
  }

  const { schoolName, adminEmail, adminPassword } = parsed.value;

  const admin = createSupabaseAdminClient();

  // 1. Create the school with a server-generated, globally unique code.
  // A collision is retried with a fresh code; no client-supplied code is used.
  let school: { id: string; name: string; code: string } | null = null;
  let schoolErrorCode: string | undefined;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const code = generateSchoolCode();
    const { data, error } = await admin
      .from("schools")
      .insert({ name: schoolName, code })
      .select("id, name, code")
      .single<{ id: string; name: string; code: string }>();

    if (!error && data) {
      school = data;
      break;
    }
    schoolErrorCode = error?.code;
    if (error?.code !== "23505") break;
  }

  if (!school) {
    if (schoolErrorCode === "23505") {
      return json(
        {
          ok: false,
          error: "A unique school code could not be generated. Please try again.",
        },
        503,
      );
    }
    return json({ ok: false, error: "The school could not be created." }, 500);
  }

  // 2. Create the owner's Auth account (confirmed - can sign in immediately).
  // We set email_confirm: true so the account is immediately active.
  const { data: userData, error: userError } =
    await admin.auth.admin.createUser({
      email: adminEmail,
      password: adminPassword,
      email_confirm: true, // <-- confirmed: immediate sign-in
      app_metadata: { provisioned_by: "school-platform", school_id: school.id },
    });

  if (userError || !userData.user) {
    // Best-effort cleanup of the school row we just created.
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

  // 3. Link the user to the school as its active owner. Email is confirmed, so
  // the membership is active immediately and the user can sign in as the owner.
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

  // 4. Record ownership on the school. This trusted server route is the only
  // place a browser-triggered signup can set owner_user_id; migration 000010
  // prevents a client from later changing it.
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

  // 5. Seed default grading bands.
  const DEFAULT_GRADE_BANDS = [
    { minPercentage: 0, label: "F", remark: "Fail", isPassing: false },
    { minPercentage: 40, label: "D", remark: "Pass", isPassing: true },
    { minPercentage: 50, label: "C", remark: "Credit", isPassing: true },
    { minPercentage: 60, label: "B", remark: "Good", isPassing: true },
    { minPercentage: 70, label: "A", remark: "Very Good", isPassing: true },
    { minPercentage: 80, label: "A+", remark: "Excellent", isPassing: true },
  ];

  const { error: bandsError } = await admin.from("grade_bands").insert(
    DEFAULT_GRADE_BANDS.map((band) => ({
      school_id: school.id,
      min_percentage: band.minPercentage,
      label: band.label,
      remark: band.remark,
      is_passing: band.isPassing,
    })),
  );

  if (bandsError) {
    // Bands are convenience data; report success.
    // Email is confirmed, the owner can sign in immediately.
    return json(
      {
        ok: true,
        needsEmailVerification: false,
        school: { id: school.id, name: school.name, code: school.code },
        admin: {
          email: adminEmail,
          userId,
          // Password not exposed for security.
        },
        message:
          "School created successfully. The school owner account is confirmed and ready to use.",
      },
      201,
    );
  }

  // 6. Success - school created, owner created, ownership recorded, bands seeded.
  // Email is confirmed, admin can sign in immediately without verification.
  return json(
    {
      ok: true,
      needsEmailVerification: false,
      school: { id: school.id, name: school.name, code: school.code },
      admin: {
        email: adminEmail,
        userId,
      },
      message:
        "School created successfully. The administrator account is confirmed and ready to use.",
    },
    201,
  );
}