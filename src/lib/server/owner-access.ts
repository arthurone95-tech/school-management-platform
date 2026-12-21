import "server-only";

import type { createSupabaseServerClient } from "@/lib/supabase/server";

export type OwnerAccess =
  | { ok: true; userId: string; email: string }
  | { ok: false; status: 401 | 403 | 500; message: string };

type ServerClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;

function configuredOwnerIds(): Set<string> {
  const raw = process.env.PLATFORM_OWNER_USER_IDS ?? "";
  return new Set(raw.split(",").map((v) => v.trim()).filter(Boolean));
}

function configuredOwnerEmails(): Set<string> {
  const raw = process.env.PLATFORM_OWNER_EMAILS ?? "";
  return new Set(raw.split(",").map((v) => v.trim().toLowerCase()).filter(Boolean));
}

function isConfiguredOwner(userId: string, email: string | null | undefined): boolean {
  const ids = configuredOwnerIds();
  const emails = configuredOwnerEmails();
  // Fail closed when no owner identity is configured.
  if (ids.size === 0 && emails.size === 0) return false;
  if (ids.has(userId)) return true;
  const normalized = (email ?? "").trim().toLowerCase();
  return normalized.length > 0 && emails.has(normalized);
}

/**
 * Server-side platform owner gate. Owner identity is configured server-side only
 * (env), never trusted from client input. Requires a verified session and MFA AAL2.
 */
export async function resolveOwnerAccess(supabase: ServerClient): Promise<OwnerAccess> {
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) {
    return { ok: false, status: 401, message: "Not signed in." };
  }

  const email = userData.user.email ?? "";
  if (!isConfiguredOwner(userData.user.id, email)) {
    return { ok: false, status: 403, message: "Not permitted." };
  }

  // MFA gate (AAL2) required for owner console/actions.
  const { data: aalData, error: aalError } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aalError) {
    return { ok: false, status: 500, message: "Owner verification could not be completed." };
  }
  // Allow when currentLevel is aal2. If MFA not enrolled, this fails closed.
  if (!aalData || aalData.currentLevel !== "aal2") {
    return {
      ok: false,
      status: 403,
      message: "Multi-factor authentication is required for the owner console.",
    };
  }

  return { ok: true, userId: userData.user.id, email };
}
