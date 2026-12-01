import type { Metadata } from "next";
import { Suspense } from "react";

import { SchemeGate } from "./scheme-gate";

export const metadata: Metadata = {
  title: "Scheme | School Management Platform",
};

/**
 * Scheme shell (teacher-only). Like the other dashboard pages it is a
 * prerenderable shell; the session-dependent part streams in behind
 * `<Suspense>` (Next.js Cache Components), so the uncached cookie read never
 * reaches the static output.
 */

function SchemeLoading() {
  return (
    <div className="dashboard-shell stack" aria-busy="true">
      <p className="muted" role="status">
        Loading your scheme…
      </p>
    </div>
  );
}

export default function SchemePage() {
  return (
    <main className="page" id="main">
      <Suspense fallback={<SchemeLoading />}>
        <SchemeGate />
      </Suspense>
    </main>
  );
}
