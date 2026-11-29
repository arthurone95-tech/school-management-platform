import type { Metadata } from "next";
import { Suspense } from "react";

import { AccountGate } from "./account-gate";

export const metadata: Metadata = {
  title: "My account | School Management Platform",
};

function AccountLoading() {
  return (
    <div className="dashboard-shell stack" aria-busy="true">
      <p className="muted" role="status">Loading your account…</p>
    </div>
  );
}

export default function AccountPage() {
  return (
    <main className="page" id="main">
      <Suspense fallback={<AccountLoading />}>
        <AccountGate />
      </Suspense>
    </main>
  );
}