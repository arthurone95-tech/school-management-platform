import type { Metadata } from "next";
import { connection } from "next/server";

import { Alert } from "@/components/ui/alert";
import { StatusPage } from "@/components/ui/status-page";
import { resolveOwnerAccess } from "@/lib/server/owner-access";
import { createSupabaseServerClient } from "@/lib/supabase/server";

import OwnerClient from "./owner-client";
import { OwnerMfaChallenge } from "./owner-mfa-challenge";
import { OwnerSignIn } from "./owner-sign-in";

export const metadata: Metadata = {
  title: "Owner console | School Management Platform",
};

// The console reads the session, so it cannot be prerendered. Cache Components
// requires this explicit opt-out for a blocking, session-dependent route.
export const instant = false;

/**
 * Platform-owner console entry.
 *
 * Access is decided on the server from the verified session, a server-side
 * owner allow-list and MFA (AAL2). The API routes repeat the same check, so the
 * page gate is convenience, not the authorization boundary.
 */
export default async function OwnerPage() {
  // Render at request time: the Supabase session handling reads the clock,
  // which Cache Components must not evaluate during prerendering.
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

  return <OwnerClient />;
}
