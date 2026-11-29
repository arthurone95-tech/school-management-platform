import type { Metadata } from "next";
import { Suspense } from "react";

import { ProfileGate } from "./profile-gate";

export const metadata: Metadata = {
  title: "Student profile | School Management Platform",
};

/**
 * Full-page student profile. The student id is read in the browser from the
 * URL fragment (`/dashboard/learners/profile#<id>`), so it never reaches a
 * server or proxy access log (same reasoning as D-025 and the POST detail
 * endpoint). The page is a prerenderable shell; the session-dependent part
 * streams in behind `<Suspense>`, exactly like the Students list.
 */
function ProfileLoading() {
  return (
    <div className="dashboard-shell stack" aria-busy="true">
      <p className="muted" role="status">
        Loading student…
      </p>
    </div>
  );
}

export default function StudentProfilePage() {
  return (
    <main className="page" id="main">
      <Suspense fallback={<ProfileLoading />}>
        <ProfileGate />
      </Suspense>
    </main>
  );
}
