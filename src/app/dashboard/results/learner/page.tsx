import type { Metadata } from "next";
import { Suspense } from "react";

import { LearnerGate } from "./learner-gate";

export const metadata: Metadata = {
  title: "Learner report | School Management Platform",
  description: "Enter scores, report details and submit a learner's report card.",
};

function LearnerLoading() {
  return (
    <div className="dashboard-shell stack" aria-busy="true">
      <p className="muted" role="status">
        Loading learner report…
      </p>
    </div>
  );
}

export default function LearnerReportPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  return (
    <main className="page" id="main">
      <Suspense fallback={<LearnerLoading />}>
        <LearnerGate searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
