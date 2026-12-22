import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { Alert } from "@/components/ui/alert";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { licenceTone, subscriptionStatusLabel } from "@/lib/school/plans";
import { listOwnerSchools } from "@/lib/server/owner-console";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const metadata: Metadata = {
  title: "Overview | Platform owner",
};

// The overview streams behind its own Suspense boundary. Opt this segment out
// of instant-navigation validation, which cannot observe a dropped segment.
export const instant = false;

export default function OwnerOverviewPage() {
  return (
    <main className="page" id="main">
      <div className="dashboard-shell stack">
        <PageHeader
          title="Overview"
          description="The platform at a glance. School workspaces, learner capacity and licence state, with no learner personal records."
        />
        {/* Live data streams in behind its own boundary so navigation stays
            instant (Cache Components). */}
        <Suspense fallback={<OverviewLoading />}>
          <OwnerOverviewData />
        </Suspense>
      </div>
    </main>
  );
}

function OverviewLoading() {
  return (
    <p className="muted" role="status">
      Loading the platform overview…
    </p>
  );
}

async function OwnerOverviewData() {
  const admin = createSupabaseAdminClient();
  const schools = await listOwnerSchools(admin);

  if (!schools) {
    return <Alert variant="error">Schools could not be loaded.</Alert>;
  }

  const activeLearners = schools.reduce((sum, s) => sum + s.activeLearnerCount, 0);
  const totalLearners = schools.reduce((sum, s) => sum + s.totalLearnerCount, 0);
  const readOnly = schools.filter((s) => s.readOnly).length;
  const grace = schools.filter((s) => s.subscriptionStatus === "grace").length;
  const blocked = schools.filter((s) =>
    ["expired", "suspended", "cancelled"].includes(s.subscriptionStatus),
  ).length;
  const atLimit = schools.filter(
    (s) => s.learnerLimit !== null && s.activeLearnerCount >= s.learnerLimit,
  ).length;
  const attention = schools.filter(
    (s) =>
      s.readOnly ||
      s.subscriptionStatus === "grace" ||
      ["expired", "suspended", "cancelled"].includes(s.subscriptionStatus) ||
      (s.learnerLimit !== null && s.activeLearnerCount >= s.learnerLimit),
  );

  return (
    <>
      <div className="owner-stats">
        <div className="owner-stat">
          <p className="owner-stat__label">Schools</p>
          <p className="owner-stat__value">{schools.length}</p>
        </div>
        <div className="owner-stat">
          <p className="owner-stat__label">Active learners</p>
          <p className="owner-stat__value">{activeLearners}</p>
        </div>
        <div className="owner-stat">
          <p className="owner-stat__label">Learner records</p>
          <p className="owner-stat__value">{totalLearners}</p>
        </div>
        <div className={`owner-stat${readOnly > 0 ? " owner-stat--danger" : ""}`}>
          <p className="owner-stat__label">Read-only schools</p>
          <p className="owner-stat__value">{readOnly}</p>
        </div>
        <div className={`owner-stat${grace > 0 ? " owner-stat--warning" : ""}`}>
          <p className="owner-stat__label">In grace period</p>
          <p className="owner-stat__value">{grace}</p>
        </div>
        <div className={`owner-stat${atLimit > 0 ? " owner-stat--warning" : ""}`}>
          <p className="owner-stat__label">At learner limit</p>
          <p className="owner-stat__value">{atLimit}</p>
        </div>
      </div>

      {blocked > 0 ? (
        <Alert variant="warning">
          {blocked} school{blocked === 1 ? "" : "s"} expired, suspended or
          cancelled. Open Schools to review or renew them.
        </Alert>
      ) : null}

      <Card>
        <CardHeader
          title="Needs attention"
          description="Read-only, grace, expired or over-limit schools."
        />
        <CardBody>
          {attention.length === 0 ? (
            <p className="muted">Every school is active and within its limit.</p>
          ) : (
            <div className="owner-school-list">
              {attention.map((school) => (
                <Link
                  key={school.id}
                  href={`/owner/schools/${school.id}`}
                  className="owner-school-row"
                >
                  <div className="owner-school-row__main">
                    <span className="owner-school-row__name">{school.name}</span>
                    <span className="owner-school-row__meta">
                      {school.code} · {school.activeLearnerCount}
                      {school.learnerLimit !== null
                        ? ` / ${school.learnerLimit}`
                        : ""}{" "}
                      learners
                    </span>
                  </div>
                  <span
                    className={`owner-pill owner-pill--${licenceTone(
                      school.subscriptionStatus,
                      school.readOnly,
                    )}`}
                  >
                    {school.readOnly
                      ? "Read-only"
                      : subscriptionStatusLabel(school.subscriptionStatus)}
                  </span>
                </Link>
              ))}
            </div>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Quick actions" />
        <CardBody>
          <div className="owner-actions-row">
            <Link className="btn btn--primary btn--sm" href="/owner/schools/new">
              Create a school
            </Link>
            <Link className="btn btn--secondary btn--sm" href="/owner/schools">
              View all schools
            </Link>
            <Link className="btn btn--ghost btn--sm" href="/owner/licences">
              Licence history
            </Link>
          </div>
        </CardBody>
      </Card>
    </>
  );
}
