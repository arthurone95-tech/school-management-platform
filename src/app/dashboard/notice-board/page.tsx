import type { Metadata } from "next";
import { Suspense } from "react";

import { NoticeBoardGate } from "./notice-board-gate";

export const metadata: Metadata = {
  title: "Notice Board | School Management Platform",
};

function NoticeBoardLoading() {
  return (
    <div className="dashboard-shell stack" aria-busy="true">
      <p className="muted" role="status">
        Loading the notice board…
      </p>
    </div>
  );
}

export default function NoticeBoardPage() {
  return (
    <main className="page" id="main">
      <Suspense fallback={<NoticeBoardLoading />}>
        <NoticeBoardGate />
      </Suspense>
    </main>
  );
}
