"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

import { Alert } from "@/components/ui/alert";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { formatCalendarDate } from "@/lib/domain/display";
import "@/styles/batch-2.css";

type Plan = {
  planName: string;
  learnerLimit: number | null;
  activeLearnerCount: number;
  subscriptionStatus: string;
  licenceExpiresOn: string | null;
  readOnly: boolean;
};

const STATUS_LABELS: Record<string, string> = {
  active: "Active",
  grace: "Grace period",
  expired: "Expired",
  suspended: "Suspended",
  cancelled: "Cancelled",
};

function statusLabel(plan: Plan): string {
  if (plan.readOnly && plan.subscriptionStatus === "active") return "Read-only";
  return STATUS_LABELS[plan.subscriptionStatus] ?? plan.subscriptionStatus;
}

function statusTone(plan: Plan): "ok" | "warning" | "danger" {
  if (plan.readOnly) return "danger";
  if (plan.subscriptionStatus === "grace") return "warning";
  if (plan.subscriptionStatus === "active") return "ok";
  return "danger";
}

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
      } catch {
        setError("Could not load plan.");
      }
    })();
  }, []);

  const used = plan?.activeLearnerCount ?? 0;
  const limit = plan?.learnerLimit ?? null;
  const percent =
    limit !== null && limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : null;
  const atLimit = limit !== null && used >= limit;
  const remaining = limit !== null ? Math.max(0, limit - used) : null;

  return (
    <main className="page" id="main">
      <div className="dashboard-shell stack">
        <PageHeader
          title="Plan & usage"
          description="Your school's plan, how many learners are enrolled against it, and the current licence state."
        />

        {error ? <Alert variant="error">{error}</Alert> : null}
        {plan?.readOnly ? (
          <Alert variant="warning">
            This school is in read-only mode. You can view and export records,
            but changes are temporarily unavailable. Please contact the platform
            owner.
          </Alert>
        ) : null}
        {plan && !plan.readOnly && plan.subscriptionStatus === "grace" ? (
          <Alert variant="warning">
            This school&apos;s licence is in its grace period. Please contact the
            platform owner to renew before it becomes read-only.
          </Alert>
        ) : null}

        <Card>
          <CardHeader title="Current plan" />
          <CardBody className="stack">
            {!plan && !error ? (
              <p className="muted" role="status">
                Loading your plan…
              </p>
            ) : null}

            {plan ? (
              <>
                <div className="plan-summary">
                  <div>
                    <p className="plan-summary__label">Plan</p>
                    <p className="plan-summary__value">{plan.planName}</p>
                  </div>
                  <span className={`plan-status plan-status--${statusTone(plan)}`}>
                    {statusLabel(plan)}
                  </span>
                </div>

                <div className="plan-usage">
                  <div className="plan-usage__head">
                    <span>Active learners</span>
                    <span>
                      <strong>{used}</strong>
                      {limit !== null ? ` of ${limit}` : " (no limit)"}
                    </span>
                  </div>
                  {percent !== null ? (
                    <div
                      className={`plan-meter${atLimit ? " plan-meter--full" : ""}`}
                      role="progressbar"
                      aria-label="Learner limit used"
                      aria-valuenow={percent}
                      aria-valuemin={0}
                      aria-valuemax={100}
                    >
                      <span style={{ width: `${percent}%` }} />
                    </div>
                  ) : null}
                  <p className="muted">
                    {limit === null
                      ? "No learner limit is configured for this school."
                      : atLimit
                        ? "The learner limit is reached. Add more capacity by contacting the platform owner."
                        : `${remaining} learner ${remaining === 1 ? "place" : "places"} left on this plan.`}
                  </p>
                </div>

                <dl className="plan-grid">
                  <div>
                    <dt>Subscription status</dt>
                    <dd>{STATUS_LABELS[plan.subscriptionStatus] ?? plan.subscriptionStatus}</dd>
                  </div>
                  <div>
                    <dt>Licence expires</dt>
                    <dd>
                      {plan.licenceExpiresOn
                        ? formatCalendarDate(plan.licenceExpiresOn)
                        : "No expiry date set"}
                    </dd>
                  </div>
                  <div>
                    <dt>Access mode</dt>
                    <dd>{plan.readOnly ? "Read-only" : "Normal"}</dd>
                  </div>
                </dl>
              </>
            ) : null}
          </CardBody>
        </Card>

        <p className="muted">
          Need a change to your plan?{" "}
          <Link className="link" href="/dashboard/contact">
            Contact the platform team
          </Link>
          .
        </p>
      </div>
    </main>
  );
}
