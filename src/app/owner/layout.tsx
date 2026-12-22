import type { ReactNode } from "react";
import { connection } from "next/server";

import { Alert } from "@/components/ui/alert";
import { StatusPage } from "@/components/ui/status-page";
import { resolveOwnerAccess } from "@/lib/server/owner-access";
import { createSupabaseServerClient } from "@/lib/supabase/server";

import { OwnerMfaChallenge } from "./owner-mfa-challenge";
import { OwnerShell } from "./owner-shell";
import { OwnerSignIn } from "./owner-sign-in";

// The console reads the session and live school data, so it cannot be
// prerendered. Cache Components requires this explicit opt-out for a blocking,
// session-dependent route.
export const instant = false;

/**
 * Owner-console boundary for every /owner route.
 *
 * Access is decided on the server from the verified session, the server-side
 * owner user-id allow-list and MFA (AAL2). API routes repeat the same check,
 * so this page gate is convenience and defence in depth, not the only check.
 * Children are not rendered at all when access is denied.
 */
export default async function OwnerLayout({
  children,
}: {
  readonly children: ReactNode;
}) {
  // Request time: Supabase session handling reads the clock, which Cache
  // Components must not evaluate while prerendering.
  await connection();

  const supabase = await createSupabaseServerClient();
  const access = await resolveOwnerAccess(supabase);

  if (!access.ok) {
    if (access.reason === "not_signed_in") {
      return (
        <StatusPage title="Platform owner">
          <OwnerSignIn />
        </StatusPage>
      );
    }
    if (access.reason === "mfa_required") {
      return (
        <StatusPage title="Platform owner">
          <OwnerMfaChallenge />
        </StatusPage>
      );
    }
    return (
      <StatusPage title="Platform owner">
        <Alert variant="error" role={null}>
          {access.message}
        </Alert>
        <p className="muted">
          The owner console is restricted to configured platform owners with
          multi-factor authentication enabled.
        </p>
      </StatusPage>
    );
  }

  return <OwnerShell email={access.email}>{children}</OwnerShell>;
}
