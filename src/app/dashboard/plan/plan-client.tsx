"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Alert } from "@/components/ui/alert";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import "@/styles/batch-2.css";

type Plan = { planName:string; learnerLimit:number|null; activeLearnerCount:number; subscriptionStatus:string; licenceExpiresOn:string|null; readOnly:boolean; };

export default function PlanClient() {
  const [plan, setPlan] = useState<Plan | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/staff/licence", { cache: "no-store" });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data?.ok) setError(data?.error || "Could not load plan.");
        else setPlan(data.plan as Plan);
      } catch { setError("Could not load plan."); }
    })();
  }, []);

  return (
    <main className="page" id="main">
      <div className="dashboard-shell stack">
        <PageHeader title="Plan & usage" description="Your school's plan, learner limit, and subscription state." />
        {error ? <Alert variant="error">{error}</Alert> : null}
        {plan?.readOnly ? <Alert variant="warning">This school is in read-only mode. You can view and export records, but changes are temporarily unavailable. Please contact the platform owner.</Alert> : null}
        <Card>
          <CardHeader title="Current plan" />
          <CardBody>
            {!plan && !error ? <p className="muted">Loading…</p> : null}
            {plan ? (
              <dl className="plan-grid">
                <div><dt>Plan</dt><dd>{plan.planName}</dd></div>
                <div><dt>Active learners</dt><dd>{plan.activeLearnerCount}{plan.learnerLimit !== null ? ` / ${plan.learnerLimit}` : " (no limit)"}</dd></div>
                <div><dt>Status</dt><dd>{plan.subscriptionStatus}</dd></div>
                <div><dt>Licence expires</dt><dd>{plan.licenceExpiresOn ?? "Not set"}</dd></div>
                <div><dt>Mode</dt><dd>{plan.readOnly ? "Read-only" : "Normal"}</dd></div>
              </dl>
            ) : null}
          </CardBody>
        </Card>
        <p className="muted">Need help? <Link className="link" href="/contact">Contact the platform team</Link>.</p>
      </div>
    </main>
  );
}
