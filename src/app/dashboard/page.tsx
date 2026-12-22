import type { Metadata } from "next";
import { Suspense } from "react";

import { DashboardGate } from "./dashboard-gate";

export const metadata: Metadata = {
  title: "School overview | School Management Platform",
};

// The session-dependent part streams behind Suspense below. Opt this segment
// out of instant-navigation validation, which cannot observe a dropped segment.
export const instant = false;

/**
 * Staff dashboard shell (D-024 Phase 2 slice).
 *
 * The page itself is a prerenderable shell; the part that reads the session
 * streams in behind the `<Suspense>` boundary, as required when Cache
 * Components is enabled (Next.js `authentication-with-cache-components` guide).
 * That keeps an uncached `cookies()` read out of the static shell.
 */

function DashboardLoading() {
  return (
    <div className="dashboard-shell stack" aria-busy="true">
      <p className="muted" role="status">
        Loading your school dashboard…
      </p>
    </div>
  );
}

export default function DashboardPage() {
  return (
    <main className="page" id="main">
      <Suspense fallback={<DashboardLoading />}>
        <DashboardGate />
      </Suspense>
    </main>
  );
}
