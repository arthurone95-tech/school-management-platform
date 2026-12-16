import type { Metadata } from "next";
import { Suspense } from "react";

import { ReportIssueGate } from "./report-issue-gate";

export const metadata: Metadata = {
  title: "Help & Support | School Management Platform",
  description:
    "Contact the platform team or report a technical problem with the school management system.",
};

/**
 * Report-issue shell. The session-dependent half streams in behind
 * `<Suspense>` so this page itself stays prerenderable (D-029 pattern).
 */

function ReportIssueLoading() {
  return (
    <div className="dashboard-shell stack" aria-busy="true">
      <p className="muted" role="status">
        Loading report form…
      </p>
    </div>
  );
}

export default function ReportIssuePage() {
  return (
    <main className="page" id="main">
      <Suspense fallback={<ReportIssueLoading />}>
        <ReportIssueGate />
      </Suspense>
    </main>
  );
}
