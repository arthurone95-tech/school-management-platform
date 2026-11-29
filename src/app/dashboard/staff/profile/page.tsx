import type { Metadata } from "next";
import { Suspense } from "react";

import { ProfileGate } from "./profile-gate";

export const metadata: Metadata = {
  title: "Staff profile | School Management Platform",
};

/**
 * Full-page staff profile, matching the Students profile flow. The membership
 * id is read in the browser from the URL fragment so it never reaches a server
 * or proxy access log. The page shell is prerenderable; the session-dependent
 * part streams in behind `<Suspense>`.
 */
function ProfileLoading() {
  return (
    <div className="dashboard-shell stack" aria-busy="true">
      <p className="muted" role="status">
        Loading staff member…
      </p>
    </div>
  );
}

export default function StaffProfilePage() {
  return (
    <main className="page" id="main">
      <Suspense fallback={<ProfileLoading />}>
        <ProfileGate />
      </Suspense>
    </main>
  );
}
