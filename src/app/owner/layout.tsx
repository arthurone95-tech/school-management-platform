import { Suspense, type ReactNode } from "react";
import { connection } from "next/server";

import { Alert } from "@/components/ui/alert";
import { StatusPage } from "@/components/ui/status-page";
import { resolveOwnerAccess } from "@/lib/server/owner-access";
import { createSupabaseServerClient } from "@/lib/supabase/server";

import { OwnerMfaChallenge } from "./owner-mfa-challenge";
import { OwnerShell } from "./owner-shell";
import { OwnerSignIn } from "./owner-sign-in";

/**
 * Owner-console boundary for every /owner route.
 *
 * Access is decided on the server from the verified session, the server-side
 * owner user-id allow-list and MFA (AAL2). API routes repeat the same check,
 * so this page gate is convenience and defence in depth, not the only check.
 * The session-dependent part is streamed behind <Suspense> (Cache Components),
 * and children are not rendered at all when access is denied.
 */
export default function OwnerLayout({
  children,
}: {
  readonly children: ReactNode;
}) {
  return (
    <Suspense fallback={<OwnerLoading />}>
      <OwnerBoundary>{children}</OwnerBoundary>
    </Suspense>
  );
}

function OwnerLoading() {
  return (
    <main className="page" id="main">
      <div className="dashboard-shell stack" aria-busy="true">
        <p className="muted" role="status">
          Loading owner console…
        </p>
      </div>
    </main>
  );
}

async function OwnerBoundary({ children }: { readonly children: ReactNode }) {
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
