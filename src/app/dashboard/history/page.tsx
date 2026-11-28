import type { Metadata } from "next";
import { Suspense } from "react";

import { HistoryGate } from "./history-gate";

export const metadata: Metadata = {
  title: "History | School Management Platform",
  description: "School activity and audit history.",
};

function HistoryLoading() {
  return (
    <div className="dashboard-shell stack" aria-busy="true">
      <p className="muted" role="status">
        Loading history…
      </p>
    </div>
  );
}

export default function HistoryPage() {
  return (
    <main className="page" id="main">
      <Suspense fallback={<HistoryLoading />}>
        <HistoryGate />
      </Suspense>
    </main>
  );
}
