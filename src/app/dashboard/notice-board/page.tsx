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

export default async function NoticeBoardPage({
  searchParams,
}: {
  readonly searchParams: Promise<{
    tab?: string | string[] | undefined;
  }>;
}) {
  const params = await searchParams;
  const tab = Array.isArray(params.tab) ? params.tab[0] : params.tab;

  return (
    <main className="page" id="main">
      <Suspense fallback={<NoticeBoardLoading />}>
        <NoticeBoardGate initialCategory={tab} />
      </Suspense>
    </main>
  );
}
