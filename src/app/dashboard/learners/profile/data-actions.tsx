"use client";

import { useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";

interface Props {
  readonly learnerId: string;
  readonly registrationNumber: string;
  readonly status: string;
  readonly erased: boolean;
  readonly canExport: boolean;
  readonly canErase: boolean;
}

export function LearnerDataActions({
  learnerId,
  registrationNumber,
  status,
  erased,
  canExport,
  canErase,
}: Props) {
  const [busy, setBusy] = useState<"export" | "erase" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmWord, setConfirmWord] = useState("");
  const [confirmReg, setConfirmReg] = useState("");
  const [reason, setReason] = useState("");

  async function doExport() {
    setError(null); setNotice(null); setBusy("export");
    try {
      const res = await fetch("/api/staff/privacy/learners/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ learnerId }),
      });
      const body = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; export?: unknown };
      if (!res.ok || body.ok !== true || !body.export) {
        throw new Error(body.error ?? "The export could not be prepared.");
      }
      const json = JSON.stringify(body.export, null, 2);
      const blob = new Blob([json], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `learner-${registrationNumber}-export.json`;
      a.click();
      URL.revokeObjectURL(url);
      setNotice("Export downloaded. You can also print this page for a readable copy.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "The export could not be prepared.");
    } finally { setBusy(null); }
  }

  async function doErase() {
    setError(null); setNotice(null);
    if (confirmWord !== "ERASE" || confirmReg !== registrationNumber) {
      setError('Type ERASE and the exact registration number to confirm.');
      return;
    }
    if (reason.trim().length < 3) { setError("A short reason is required."); return; }
    setBusy("erase");
    try {
      const res = await fetch("/api/staff/privacy/learners/erase", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ learnerId, confirm: "ERASE", registrationNumber: confirmReg, reason }),
      });
      const body = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || body.ok !== true) throw new Error(body.error ?? "The learner could not be erased.");
      setNotice("Personal data erased. Reloading...");
      window.location.reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : "The learner could not be erased.");
      setBusy(null);
    }
  }

  if (!canExport && !canErase) return null;

  return (
    <Card>
      <CardHeader
        title="Data and privacy"
        description="Export or erase this learner's personal data. Erasure is permanent."
      />
      <CardBody className="stack stack--sm">
        {error ? <Alert variant="error">{error}</Alert> : null}
        {notice ? <Alert variant="success">{notice}</Alert> : null}
        {erased ? <Alert variant="info">This learner&apos;s personal data has been erased.</Alert> : null}

        {canExport ? (
          <div className="cluster">
            <Button type="button" variant="secondary" size="sm" onClick={() => void doExport()} loading={busy === "export"} disabled={busy !== null}>
              {busy === "export" ? "Preparing..." : "Export this learner's data (JSON)"}
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => window.print()} disabled={busy !== null}>
              Print this page
            </Button>
          </div>
        ) : null}

        {canErase && !erased ? (
          <div className="stack stack--sm">
            <p className="muted">
              Erasing removes personal details (name, contact, address, health note, portal access) for this learner. It cannot be undone. Only inactive learners can be erased.
            </p>
            {status !== "inactive" ? (
              <p className="muted">This learner is currently active. Mark the learner inactive before erasing personal data.</p>
            ) : (
              <>
                <label className="field">
                  <span className="field__label">Reason (required)</span>
                  <input className="input" value={reason} onChange={(e) => setReason(e.target.value)} />
                </label>
                <label className="field">
                  <span className="field__label">Type ERASE to confirm</span>
                  <input className="input" value={confirmWord} onChange={(e) => setConfirmWord(e.target.value)} placeholder="ERASE" />
                </label>
                <label className="field">
                  <span className="field__label">Type the registration number ({registrationNumber})</span>
                  <input className="input" value={confirmReg} onChange={(e) => setConfirmReg(e.target.value)} placeholder={registrationNumber} />
                </label>
                <div>
                  <Button type="button" variant="danger" size="sm" onClick={() => void doErase()} loading={busy === "erase"} disabled={busy !== null}>
                    {busy === "erase" ? "Erasing..." : "Erase personal data"}
                  </Button>
                </div>
              </>
            )}
          </div>
        ) : null}
      </CardBody>
    </Card>
  );
}
