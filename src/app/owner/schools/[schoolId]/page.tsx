"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { SelectField, TextField } from "@/components/ui/form";
import { PageHeader } from "@/components/ui/page-header";
import { formatCalendarDate } from "@/lib/domain/display";
import {
  licenceTone,
  planOptionsIncluding,
  SUBSCRIPTION_STATUS_OPTIONS,
  subscriptionStatusLabel,
} from "@/lib/school/plans";

import { fetchOwnerSchools, type OwnerSchool } from "../../owner-api";

interface LicenceForm {
  planName: string;
  learnerLimit: string;
  subscriptionStatus: string;
  licenceExpiresOn: string;
  readOnly: boolean;
  note: string;
  amountPaid: string;
  paymentReference: string;
}

function formFromSchool(school: OwnerSchool): LicenceForm {
  return {
    planName: school.planName,
    learnerLimit: school.learnerLimit === null ? "" : String(school.learnerLimit),
    subscriptionStatus: school.subscriptionStatus,
    licenceExpiresOn: school.licenceExpiresOn ?? "",
    readOnly: school.readOnly,
    note: "",
    amountPaid: "",
    paymentReference: "",
  };
}

export default function OwnerSchoolDetailPage() {
  const params = useParams<{ schoolId: string }>();
  const schoolId = params.schoolId;

  const [school, setSchool] = useState<OwnerSchool | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<LicenceForm | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void fetchOwnerSchools().then((result) => {
      if (cancelled) return;
      if (!result.ok) {
        setError(result.error);
        setLoading(false);
        return;
      }
      const found = result.schools.find((s) => s.id === schoolId) ?? null;
      setSchool(found);
      if (found) setForm(formFromSchool(found));
      else setError("That school was not found.");
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [schoolId]);

  async function reload() {
    const result = await fetchOwnerSchools();
    if (!result.ok) {
      setError(result.error);
      return;
    }
    const found = result.schools.find((s) => s.id === schoolId) ?? null;
    setSchool(found);
    if (found) setForm(formFromSchool(found));
  }

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!form) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch(
        `/api/owner/schools/${encodeURIComponent(schoolId)}/licence`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            planName: form.planName,
            learnerLimit:
              form.learnerLimit === "" ? null : Number(form.learnerLimit),
            subscriptionStatus: form.subscriptionStatus,
            licenceExpiresOn: form.licenceExpiresOn || null,
            readOnly: form.readOnly,
            note: form.note,
            amountPaid: form.amountPaid === "" ? null : Number(form.amountPaid),
            paymentReference: form.paymentReference,
          }),
        },
      );
      const data = (await response.json().catch(() => ({}))) as {
        readonly ok?: boolean;
        readonly error?: string;
      };
      if (!response.ok || data.ok !== true) {
        setError(data.error ?? "Could not update the licence.");
        return;
      }
      setNotice("Licence updated and recorded in the history.");
      setEditorOpen(false);
      await reload();
    } catch {
      setError("Could not update the licence.");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <main className="page" id="main">
        <div className="dashboard-shell stack">
          <p className="muted" role="status">
            Loading school…
          </p>
        </div>
      </main>
    );
  }

  if (!school || !form) {
    return (
      <main className="page" id="main">
        <div className="dashboard-shell stack">
          <Link className="owner-back" href="/owner/schools">
            <ArrowLeft size={16} aria-hidden="true" /> Back to schools
          </Link>
          <Alert variant="error">{error ?? "That school was not found."}</Alert>
        </div>
      </main>
    );
  }

  const tone = licenceTone(school.subscriptionStatus, school.readOnly);
  const percent =
    school.learnerLimit !== null && school.learnerLimit > 0
      ? Math.min(
          100,
          Math.round((school.activeLearnerCount / school.learnerLimit) * 100),
        )
      : null;
  const atLimit =
    school.learnerLimit !== null &&
    school.activeLearnerCount >= school.learnerLimit;

  return (
    <main className="page" id="main">
      <div className="dashboard-shell stack">
        <Link className="owner-back" href="/owner/schools">
          <ArrowLeft size={16} aria-hidden="true" /> Back to schools
        </Link>

        <PageHeader
          title={school.name}
          description={`School code ${school.code}`}
          actions={
            <span className={`owner-pill owner-pill--${tone}`}>
              {school.readOnly
                ? "Read-only"
                : subscriptionStatusLabel(school.subscriptionStatus)}
            </span>
          }
        />

        {error ? <Alert variant="error">{error}</Alert> : null}
        {notice ? <Alert variant="success">{notice}</Alert> : null}

        <Card>
          <CardHeader title="Learner capacity" />
          <CardBody className="stack">
            <div className="owner-usage">
              <div className="owner-usage__head">
                <span>Active learners</span>
                <strong>
                  {school.activeLearnerCount}
                  {school.learnerLimit !== null
                    ? ` of ${school.learnerLimit}`
                    : " (no limit)"}
                </strong>
              </div>
              {percent !== null ? (
                <div
                  className={`owner-meter${atLimit ? " owner-meter--full" : ""}`}
                  role="progressbar"
                  aria-label="Learner limit used"
                  aria-valuenow={percent}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <span style={{ width: `${percent}%` }} />
                </div>
              ) : null}
              <p className="owner-note">
                {school.learnerLimit === null
                  ? "No learner limit is configured."
                  : atLimit
                    ? "The limit is reached; new learners are refused until it is raised."
                    : `${school.learnerLimit - school.activeLearnerCount} learner places left.`}
              </p>
            </div>

            <div className="owner-detail-grid">
              <div className="owner-kv">
                <p className="owner-kv__label">School code</p>
                <p className="owner-kv__value">{school.code}</p>
              </div>
              <div className="owner-kv">
                <p className="owner-kv__label">Plan</p>
                <p className="owner-kv__value">{school.planName}</p>
              </div>
              <div className="owner-kv">
                <p className="owner-kv__label">Subscription status</p>
                <p className="owner-kv__value">
                  {subscriptionStatusLabel(school.subscriptionStatus)}
                </p>
              </div>
              <div className="owner-kv">
                <p className="owner-kv__label">Licence expires</p>
                <p className="owner-kv__value">
                  {school.licenceExpiresOn
                    ? formatCalendarDate(school.licenceExpiresOn)
                    : "No expiry set"}
                </p>
              </div>
              <div className="owner-kv">
                <p className="owner-kv__label">Access mode</p>
                <p className="owner-kv__value">
                  {school.readOnly ? "Read-only" : "Normal"}
                </p>
              </div>
              <div className="owner-kv">
                <p className="owner-kv__label">Learner records</p>
                <p className="owner-kv__value">{school.totalLearnerCount}</p>
              </div>
              <div className="owner-kv">
                <p className="owner-kv__label">Phone</p>
                <p className="owner-kv__value">
                  {school.primaryPhone ?? "Not recorded"}
                </p>
              </div>
              <div className="owner-kv">
                <p className="owner-kv__label">Location</p>
                <p className="owner-kv__value">
                  {school.physicalAddress ?? "Not recorded"}
                </p>
              </div>
              <div className="owner-kv">
                <p className="owner-kv__label">School id</p>
                <p className="owner-kv__value">{school.id}</p>
              </div>
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardBody className="stack">
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "1rem",
              }}
            >
              <div>
                <h2 style={{ margin: 0, fontSize: "1.1rem" }}>
                  Update licence
                </h2>
                <p className="muted" style={{ margin: "0.25rem 0 0" }}>
                  Every save appends a row to the licence history.
                </p>
              </div>
              <Button
                type="button"
                variant={editorOpen ? "ghost" : "secondary"}
                size="sm"
                aria-expanded={editorOpen}
                onClick={() => {
                  setEditorOpen((open) => {
                    const next = !open;
                    if (next) setForm(formFromSchool(school));
                    return next;
                  });
                }}
              >
                {editorOpen ? "Cancel" : "Update"}
              </Button>
            </div>

            {editorOpen ? (
              <form className="stack" onSubmit={handleSave} noValidate>
                <div className="owner-form-grid">
                  <SelectField
                    label="Plan"
                    name="planName"
                    options={planOptionsIncluding(form.planName)}
                    value={form.planName}
                    onChange={(event) =>
                      setForm({ ...form, planName: event.target.value })
                    }
                  />
                  <SelectField
                    label="Subscription status"
                    name="subscriptionStatus"
                    options={[...SUBSCRIPTION_STATUS_OPTIONS]}
                    value={form.subscriptionStatus}
                    onChange={(event) =>
                      setForm({ ...form, subscriptionStatus: event.target.value })
                    }
                  />
                  <TextField
                    label="Learner limit"
                    name="learnerLimit"
                    inputMode="numeric"
                    hint="Empty means no limit."
                    value={form.learnerLimit}
                    onChange={(event) =>
                      setForm({
                        ...form,
                        learnerLimit: event.target.value.replace(/[^\d]/g, ""),
                      })
                    }
                  />
                  <TextField
                    label="Licence expires on"
                    name="licenceExpiresOn"
                    type="date"
                    value={form.licenceExpiresOn}
                    onChange={(event) =>
                      setForm({ ...form, licenceExpiresOn: event.target.value })
                    }
                  />
                  <TextField
                    label="Amount paid (GHS)"
                    name="amountPaid"
                    inputMode="decimal"
                    value={form.amountPaid}
                    onChange={(event) =>
                      setForm({ ...form, amountPaid: event.target.value })
                    }
                  />
                  <TextField
                    label="Payment reference"
                    name="paymentReference"
                    value={form.paymentReference}
                    onChange={(event) =>
                      setForm({ ...form, paymentReference: event.target.value })
                    }
                  />
                  <TextField
                    label="Note"
                    name="note"
                    hint="Optional context kept with the history entry."
                    value={form.note}
                    onChange={(event) =>
                      setForm({ ...form, note: event.target.value })
                    }
                  />
                  <label className="owner-check">
                    <input
                      type="checkbox"
                      checked={form.readOnly}
                      onChange={(event) =>
                        setForm({ ...form, readOnly: event.target.checked })
                      }
                    />
                    Read-only mode
                  </label>
                </div>
                <div className="owner-form-actions">
                  <Button type="submit" loading={saving}>
                    {saving ? "Saving…" : "Save licence"}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setForm(formFromSchool(school))}
                  >
                    Reset
                  </Button>
                </div>
              </form>
            ) : null}
          </CardBody>
        </Card>
      </div>
    </main>
  );
}
