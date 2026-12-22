import "server-only";

import type { createSupabaseServerClient } from "@/lib/supabase/server";

export type OwnerAccess =
  | { ok: true; userId: string; email: string }
  | {
      ok: false;
      status: 401 | 403 | 500;
      message: string;
      /** Machine-readable cause for the owner page's sign-in steps. */
      reason?: "not_signed_in" | "mfa_required";
    };

type ServerClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;

function configuredOwnerIds(): Set<string> {
  const raw = process.env.PLATFORM_OWNER_USER_IDS ?? "";
  return new Set(raw.split(",").map((v) => v.trim()).filter(Boolean));
}

/**
 * Whether a user id is on the platform-owner allow-list.
 *
 * This is a display/classification helper only (for example, to word an
 * invitation). It performs no session or MFA check and must never be used to
 * authorize an operation; use {@link resolveOwnerAccess} for that.
 */
export function isPlatformOwnerId(userId: string | null | undefined): boolean {
  if (!userId) return false;
  return configuredOwnerIds().has(userId);
}

function isConfiguredOwner(userId: string): boolean {
  const ids = configuredOwnerIds();
  // Fail closed when no owner identity is configured.
  if (ids.size === 0) return false;
  return ids.has(userId);
}

/**
 * Server-side platform owner gate. Owner identity is configured server-side only
 * (env), never trusted from client input. Requires a verified session and MFA AAL2.
 */
export async function resolveOwnerAccess(supabase: ServerClient): Promise<OwnerAccess> {
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) {
    return { ok: false, status: 401, message: "Not signed in.", reason: "not_signed_in" };
  }

  const email = userData.user.email ?? "";
  if (!isConfiguredOwner(userData.user.id)) {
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
      reason: "mfa_required",
    };
  }

  return { ok: true, userId: userData.user.id, email };
}
