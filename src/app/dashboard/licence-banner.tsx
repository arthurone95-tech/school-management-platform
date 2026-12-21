"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

import { Alert } from "@/components/ui/alert";
import {
  GRACE_PERIOD_MESSAGE,
  LEARNER_LIMIT_MESSAGE,
  READ_ONLY_MESSAGE,
} from "@/lib/school/licence-messages";

interface PlanState {
  readonly learnerLimit: number | null;
  readonly activeLearnerCount: number;
  readonly subscriptionStatus: string;
  readonly readOnly: boolean;
}

/**
 * Advisory licence banner. Shown only on the dashboard overview and the plan
 * page, as requested in docs/handoffs/BATCH-2-NEEDS.md. It is display-only:
 * write endpoints enforce the licence server-side (licence-guards.ts).
 */
export function LicenceBanner() {
  const pathname = usePathname();
  const visible = pathname === "/dashboard" || pathname === "/dashboard/plan";
  const [plan, setPlan] = useState<PlanState | null>(null);

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch("/api/staff/licence", { cache: "no-store" });
        const body = (await response.json().catch(() => ({}))) as {
          readonly ok?: boolean;
          readonly plan?: PlanState;
        };
        if (!cancelled && response.ok && body.ok === true && body.plan) {
          setPlan(body.plan);
        }
      } catch {
        // The banner is advisory; a failed fetch must not disturb the page.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [visible]);

  if (!visible || !plan) return null;

  if (plan.readOnly) {
    return (
      <Alert variant="warning" role={null}>
        {READ_ONLY_MESSAGE}
      </Alert>
    );
  }
  if (plan.subscriptionStatus === "grace") {
    return (
      <Alert variant="warning" role={null}>
        {GRACE_PERIOD_MESSAGE}
      </Alert>
    );
  }
  if (plan.learnerLimit !== null && plan.activeLearnerCount >= plan.learnerLimit) {
    return (
      <Alert variant="warning" role={null}>
        {LEARNER_LIMIT_MESSAGE}
      </Alert>
    );
  }
  return null;
}
