"use client";

import { useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";

interface PastRow {
  readonly id: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly registrationNumber: string;
  readonly deactivatedAt: string | null;
}

export function DataPrivacyCard() {
  const [retentionMonths, setRetentionMonths] = useState<number>(60);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [rows, setRows] = useState<PastRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirm, setConfirm] = useState("");
  const [busyErase, setBusyErase] = useState(false);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/staff/privacy/retention", { headers: { Accept: "application/json" } });
      const body = (await res.json().catch(() => ({}))) as {
        ok?: boolean; error?: string; retentionMonths?: number; pastRetention?: PastRow[];
      };
      if (!res.ok || body.ok !== true) throw new Error(body.error ?? "Could not load data settings.");
      setRetentionMonths(body.retentionMonths ?? 60);
      setRows(body.pastRetention ?? []);
      setLoaded(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load data settings.");
    } finally {
      setLoading(false);
    }
  }

  async function saveRetention(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true); setError(null); setNotice(null);
    try {
      const res = await fetch("/api/staff/privacy/retention", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ retentionMonths }),
      });
      const body = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || body.ok !== true) throw new Error(body.error ?? "Could not save.");
      setNotice("Retention setting saved.");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save.");
    } finally { setSaving(false); }
  }

  async function erasePastRetention() {
    setError(null); setNotice(null);
    if (confirm !== "ERASE PAST RETENTION") {
      setError('Type "ERASE PAST RETENTION" to confirm the bulk erasure.');
      return;
    }
    setBusyErase(true);
    try {
      const res = await fetch("/api/staff/privacy/learners/erase-bulk", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: "ERASE PAST RETENTION" }),
      });
      const body = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; erased?: number; failed?: number };
      if (!res.ok || body.ok !== true) throw new Error(body.error ?? "Bulk erasure could not be completed.");
      setNotice(`Erased ${body.erased ?? 0} learner(s).${(body.failed ?? 0) > 0 ? ` ${body.failed} could not be erased.` : ""}`);
      setConfirm("");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Bulk erasure could not be completed.");
    } finally { setBusyErase(false); }
  }

  return (
    <Card>
      <CardHeader
        title="Data and privacy"
        description="Retention and personal-data erasure for inactive learners. Erasure is permanent and cannot be undone."
      />
      <CardBody className="stack stack--sm">
        {error ? <Alert variant="error">{error}</Alert> : null}
        {notice ? <Alert variant="success">{notice}</Alert> : null}

        {!loaded ? (
          <div>
            <Button type="button" variant="secondary" onClick={() => void load()} loading={loading}>
              {loading ? "Loading..." : "Load data settings"}
            </Button>
          </div>
        ) : (
          <>
            <form className="stack stack--sm" onSubmit={saveRetention}>
              <label className="field">
                <span className="field__label">Keep inactive learner personal data for (months)</span>
                <input
                  className="input"
                  type="number"
                  min={1}
                  max={600}
                  value={retentionMonths}
                  onChange={(e) => setRetentionMonths(Number(e.target.value))}
                />
                <span className="field__hint">Default is 60 months (placeholder until legal review). Applies to inactive learners.</span>
              </label>
              <div>
                <Button type="submit" variant="secondary" loading={saving}>{saving ? "Saving..." : "Save retention setting"}</Button>
              </div>
            </form>

            <div className="stack stack--sm">
              <p className="field__label">Inactive learners past the retention period ({rows.length})</p>
              {rows.length === 0 ? (
                <p className="muted">No inactive learners are past the retention period.</p>
              ) : (
                <ul className="record-list">
                  {rows.map((r) => (
                    <li className="record" key={r.id}>
                      <div className="record__main">
                        <p className="record__title">{r.lastName}, {r.firstName}</p>
                        <p className="record__meta">Reg. no. {r.registrationNumber}{r.deactivatedAt ? ` · inactive since ${new Date(r.deactivatedAt).toLocaleDateString()}` : ""}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              {rows.length > 0 ? (
                <div className="stack stack--sm">
                  <p className="muted">This will erase personal data for up to 50 learners at a time. It cannot be undone. Type <strong>ERASE PAST RETENTION</strong> to confirm.</p>
                  <label className="field">
                    <span className="field__label">Confirmation</span>
                    <input className="input" value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="ERASE PAST RETENTION" />
                  </label>
                  <div>
                    <Button type="button" variant="danger" onClick={() => void erasePastRetention()} loading={busyErase} disabled={busyErase}>
                      {busyErase ? "Erasing..." : "Erase all past retention (max 50)"}
                    </Button>
                  </div>
                </div>
              ) : null}
            </div>
          </>
        )}
      </CardBody>
    </Card>
  );
}
