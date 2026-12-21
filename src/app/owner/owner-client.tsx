"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import "@/styles/batch-2.css";

type School = {
  id: string; name: string; code: string; planName: string; learnerLimit: number | null;
  subscriptionStatus: string; licenceExpiresOn: string | null; readOnly: boolean;
  activeLearnerCount: number; totalLearnerCount: number;
};

const EMPTY = { schoolName:"", schoolCode:"", ownerEmail:"", ownerFirstName:"", ownerLastName:"", planName:"pilot_free", learnerLimit:"", subscriptionStatus:"active", licenceExpiresOn:"", readOnly:false };

export default function OwnerClient() {
  const [schools, setSchools] = useState<School[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [createdLink, setCreatedLink] = useState<string | null>(null);

  async function load() {
    setLoading(true); setError(null);
    try {
      const res = await fetch("/api/owner/schools", { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok) { setError(data?.error || "Could not load schools."); setSchools([]); }
      else setSchools(data.schools ?? []);
    } catch { setError("Could not load schools."); }
    finally { setLoading(false); }
  }

  // Initial load runs in the effect with state updates in promise callbacks,
  // rather than calling a setState-writing helper synchronously.
  useEffect(() => {
    let cancelled = false;
    fetch("/api/owner/schools", { cache: "no-store" })
      .then(async (res) => ({ res, data: await res.json().catch(() => ({})) }))
      .then(({ res, data }) => {
        if (cancelled) return;
        if (!res.ok || !data?.ok) {
          setError(data?.error || "Could not load schools.");
          setSchools([]);
        } else {
          setSchools(data.schools ?? []);
        }
      })
      .catch(() => {
        if (!cancelled) setError("Could not load schools.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, []);

  async function createSchool(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(null); setNotice(null); setCreatedLink(null);
    try {
      const res = await fetch("/api/owner/schools/create", { method:"POST", headers:{"Content-Type":"application/json"}, body: JSON.stringify({ ...form, learnerLimit: form.learnerLimit === "" ? null : Number(form.learnerLimit) }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok) { setError(data?.error || "Could not create school."); }
      else { setNotice(`School created (${data.schoolCode}). ${data.activationLink ? "Share the owner activation link securely." : "Owner already has a pending/active account context; no new activation link was generated."}`); setCreatedLink(data.activationLink ?? null); setForm(EMPTY); await load(); }
    } catch { setError("Could not create school."); }
    finally { setBusy(false); }
  }

  async function saveLicence(s: School) {
    setBusy(true); setError(null); setNotice(null);
    try {
      const res = await fetch(`/api/owner/schools/${encodeURIComponent(s.id)}/licence`, { method:"POST", headers:{"Content-Type":"application/json"}, body: JSON.stringify({ planName:s.planName, learnerLimit:s.learnerLimit, subscriptionStatus:s.subscriptionStatus, licenceExpiresOn:s.licenceExpiresOn, readOnly:s.readOnly, note:"Updated from owner console" }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok) setError(data?.error || "Could not update licence.");
      else { setNotice(`Updated ${s.name}.`); await load(); }
    } catch { setError("Could not update licence."); }
    finally { setBusy(false); }
  }

  function updateSchool(id: string, patch: Partial<School>) {
    setSchools((prev) => prev.map((s) => s.id === id ? { ...s, ...patch } : s));
  }

  return (
    <main className="page" id="main">
      <div className="dashboard-shell stack">
        <PageHeader title="Platform owner console" description="Create schools and manage licences. No student, guardian, or teacher personal records are shown here." />
        {error ? <Alert variant="error">{error}</Alert> : null}
        {notice ? <Alert variant="success">{notice}</Alert> : null}
        {createdLink ? <Alert variant="info">Owner activation link (shown once): <code className="owner-link">{createdLink}</code></Alert> : null}

        <Card>
          <CardHeader title="Create school" />
          <CardBody>
            <form className="owner-form" onSubmit={createSchool}>
              <label>School name<input className="field" value={form.schoolName} onChange={(e)=>setForm({...form,schoolName:e.target.value})} required /></label>
              <label>School code<input className="field" value={form.schoolCode} onChange={(e)=>setForm({...form,schoolCode:e.target.value.toUpperCase()})} required /></label>
              <label>Owner email<input className="field" type="email" value={form.ownerEmail} onChange={(e)=>setForm({...form,ownerEmail:e.target.value})} required /></label>
              <label>Owner first name<input className="field" value={form.ownerFirstName} onChange={(e)=>setForm({...form,ownerFirstName:e.target.value})} required /></label>
              <label>Owner last name<input className="field" value={form.ownerLastName} onChange={(e)=>setForm({...form,ownerLastName:e.target.value})} required /></label>
              <label>Plan<input className="field" value={form.planName} onChange={(e)=>setForm({...form,planName:e.target.value})} /></label>
              <label>Learner limit (blank = no limit)<input className="field" value={form.learnerLimit} onChange={(e)=>setForm({...form,learnerLimit:e.target.value})} /></label>
              <label>Status<select className="field" value={form.subscriptionStatus} onChange={(e)=>setForm({...form,subscriptionStatus:e.target.value})}><option value="active">active</option><option value="grace">grace</option><option value="expired">expired</option><option value="suspended">suspended</option><option value="cancelled">cancelled</option></select></label>
              <label>Licence expires on<input className="field" type="date" value={form.licenceExpiresOn} onChange={(e)=>setForm({...form,licenceExpiresOn:e.target.value})} /></label>
              <label className="owner-check"><input type="checkbox" checked={form.readOnly} onChange={(e)=>setForm({...form,readOnly:e.target.checked})} /> Read-only mode</label>
              <div className="owner-actions"><Button type="submit" disabled={busy}>{busy ? "Working..." : "Create school"}</Button></div>
            </form>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Schools" />
          <CardBody>
            {loading ? <p className="muted">Loading schools...</p> : null}
            {!loading && schools.length === 0 ? <p className="muted">No schools found.</p> : null}
            <div className="owner-school-list">
              {schools.map((s) => (
                <div key={s.id} className="owner-school-card">
                  <div className="owner-school-meta">
                    <strong>{s.name}</strong> <span className="muted">({s.code})</span>
                    <div className="muted">Active learners: {s.activeLearnerCount}{s.learnerLimit !== null ? ` / ${s.learnerLimit}` : ""} · Total records: {s.totalLearnerCount}</div>
                  </div>
                  <div className="owner-form owner-form--compact">
                    <label>Plan<input className="field" value={s.planName} onChange={(e)=>updateSchool(s.id,{planName:e.target.value})} /></label>
                    <label>Limit<input className="field" value={s.learnerLimit ?? ""} onChange={(e)=>updateSchool(s.id,{learnerLimit: e.target.value === "" ? null : Number(e.target.value)})} /></label>
                    <label>Status<select className="field" value={s.subscriptionStatus} onChange={(e)=>updateSchool(s.id,{subscriptionStatus:e.target.value})}><option value="active">active</option><option value="grace">grace</option><option value="expired">expired</option><option value="suspended">suspended</option><option value="cancelled">cancelled</option></select></label>
                    <label>Expires<input className="field" type="date" value={s.licenceExpiresOn ?? ""} onChange={(e)=>updateSchool(s.id,{licenceExpiresOn:e.target.value || null})} /></label>
                    <label className="owner-check"><input type="checkbox" checked={s.readOnly} onChange={(e)=>updateSchool(s.id,{readOnly:e.target.checked})} /> Read-only</label>
                  </div>
                  <div className="owner-actions"><Button type="button" variant="secondary" disabled={busy} onClick={() => void saveLicence(s)}>Save licence</Button></div>
                </div>
              ))}
            </div>
          </CardBody>
        </Card>
        <p className="muted"><Link href="/" className="link">Back to home</Link></p>
      </div>
    </main>
  );
}
