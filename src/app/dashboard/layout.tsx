import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { AgreementGate } from "@/components/agreement-gate";
import { SidebarLoader } from "@/components/sidebar-loader";
import { getAgreementStatus } from "@/lib/server/privacy/agreements";
import { loadStaffContext } from "@/lib/server/staff-context";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { LicenceBanner } from "./licence-banner";

/**
 * Dashboard shell.
 *
 * The real, permission-aware sidebar is rendered by `SidebarLoader`, which
 * reads the signed-in staff member's context from `/api/staff/context`. The
 * page itself owns the `<main id="main">` element, so the shell only provides
 * the `<div className="app-main">` content column (docs/UI_UX_DOCUMENTATION.md 5).
 */
export default function DashboardLayout({
  children,
}: {
  readonly children: React.ReactNode;
}) {
  return (
    <div className="app-shell">
      <Suspense
        fallback={<aside className="sidebar sidebar--placeholder" aria-hidden="true" />}
      >
        <SidebarLoader />
      </Suspense>
      <div className="app-main">
        <LicenceBanner />
        <Suspense fallback={null}>
          <AgreementBoundary>{children}</AgreementBoundary>
        </Suspense>
      </div>
    </div>
  );
}

async function AgreementBoundary({
  children,
}: {
  readonly children: React.ReactNode;
}) {
  await connection();
  const supabase = await createSupabaseServerClient();
  const context = await loadStaffContext(supabase);
  if (!context) {
    redirect("/sign-in");
  }

  // Only school owner / administrator must accept. Teachers are not blocked.
  if (context.role !== "school_owner" && context.role !== "school_administrator") {
    return <>{children}</>;
  }

  const status = await getAgreementStatus(supabase, context.schoolId);
  if (status.needsAcceptance) {
    return (
      <AgreementGate
        missingTerms={!status.termsAccepted}
        missingDataProcessing={!status.dataProcessingAccepted}
      />
    );
  }

  return <>{children}</>;
}
