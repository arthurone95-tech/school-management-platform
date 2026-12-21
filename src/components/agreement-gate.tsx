"use client";

import { useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";

export function AgreementGate({
  missingTerms,
  missingDataProcessing,
}: {
  readonly missingTerms: boolean;
  readonly missingDataProcessing: boolean;
}) {
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function accept() {
    setError(null);
    if (!confirmed) {
      setError("Please read the confirmation and tick the box before continuing.");
      return;
    }
    setBusy(true);
    try {
      const keys: Array<"terms" | "data_processing"> = [];
      if (missingTerms) keys.push("terms");
      if (missingDataProcessing) keys.push("data_processing");
      for (const key of keys) {
        const res = await fetch("/api/staff/agreements/accept", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ agreementKey: key }),
        });
        const body = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
        if (!res.ok || body.ok !== true) {
          throw new Error(body.error ?? "The agreement could not be recorded.");
        }
      }
      window.location.reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : "The agreement could not be recorded.");
      setBusy(false);
    }
  }

  return (
    <main className="page" id="main">
      <div className="dashboard-shell stack policy">
        <PageHeader
          title="School agreement required"
          description="A school owner or administrator must confirm this before using the platform."
        />
        {error ? <Alert variant="error">{error}</Alert> : null}
        <Card>
          <CardHeader title="Before you continue" />
          <CardBody className="stack stack--sm">
            <p>
              By continuing, you confirm on behalf of your school that you have read the{" "}
              <a className="link" href="/terms" target="_blank" rel="noreferrer">Terms of use</a> and the{" "}
              <a className="link" href="/privacy" target="_blank" rel="noreferrer">Privacy notice</a>, and that you accept them for your school&apos;s use of this platform.
            </p>
            <p>
              You also confirm that your school has the authority, and where required the parents&apos; or guardians&apos; consent or other lawful basis, to register learners and to record the information kept about them (including contact details and any health notes the school chooses to record).
            </p>
            <p className="muted">This confirmation is recorded for your school. If the terms change, you will be asked to confirm again.</p>
            <label className="cluster cluster--sm" style={{ alignItems: "flex-start" }}>
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
              />
              <span>I confirm the above on behalf of my school.</span>
            </label>
            <div>
              <Button type="button" onClick={accept} loading={busy} disabled={busy}>
                {busy ? "Saving..." : "Accept and continue"}
              </Button>
            </div>
          </CardBody>
        </Card>
      </div>
    </main>
  );
}
