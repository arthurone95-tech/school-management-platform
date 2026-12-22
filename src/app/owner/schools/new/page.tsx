"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { SelectField, TextField } from "@/components/ui/form";
import { PageHeader } from "@/components/ui/page-header";
import {
  OWNER_PLAN_OPTIONS,
  SUBSCRIPTION_STATUS_OPTIONS,
} from "@/lib/school/plans";

const EMPTY = {
  schoolName: "",
  primaryPhone: "",
  physicalAddress: "",
  ownerEmail: "",
  ownerFirstName: "",
  ownerLastName: "",
  planName: "pilot_free",
  learnerLimit: "",
  subscriptionStatus: "active",
  licenceExpiresOn: "",
  readOnly: false,
};

export default function OwnerCreateSchoolPage() {
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<{
    schoolCode: string;
    activationLink: string | null;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  function set<K extends keyof typeof EMPTY>(key: K, value: (typeof EMPTY)[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function copyActivationLink() {
    const link = created?.activationLink;
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("The link could not be copied automatically. Select it and copy it.");
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setCreated(null);
    setCopied(false);
    try {
      const response = await fetch("/api/owner/schools/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          learnerLimit: form.learnerLimit === "" ? null : Number(form.learnerLimit),
        }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        readonly ok?: boolean;
        readonly error?: string;
        readonly schoolCode?: string;
        readonly activationLink?: string | null;
      };
      if (!response.ok || data.ok !== true) {
        setError(data.error ?? "Could not create school.");
        return;
      }
      setCreated({
        schoolCode: data.schoolCode ?? "",
        activationLink: data.activationLink ?? null,
      });
      setForm(EMPTY);
    } catch {
      setError("Could not create school.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="page" id="main">
      <div className="dashboard-shell stack">
        <Link className="owner-back" href="/owner/schools">
          <ArrowLeft size={16} aria-hidden="true" /> Back to schools
        </Link>
        <PageHeader
          title="Create school"
          description="Create the school workspace and invite its first school owner. The school code is the tenant reference used at student sign-in."
        />

        {error ? <Alert variant="error">{error}</Alert> : null}
        {created ? (
          <Alert variant="success">
            <strong>School created ({created.schoolCode}).</strong>
            <br />
            {created.activationLink ? (
              <>
                Share this owner activation link securely. It is shown once:
                <br />
                <div className="cluster">
                  <code className="owner-activation">{created.activationLink}</code>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => void copyActivationLink()}
                  >
                    {copied ? "Copied" : "Copy link"}
                  </Button>
                </div>
              </>
            ) : (
              "The owner already has a pending or active account, so no new activation link was generated."
            )}
            <br />
            <Link className="link" href="/owner/schools">
              Go to the school list
            </Link>
          </Alert>
        ) : null}

        <Card>
          <CardHeader title="School details" />
          <CardBody>
            <form className="stack" onSubmit={handleSubmit} noValidate>
              <div className="owner-form-grid">
                <TextField
                  label="School name"
                  name="schoolName"
                  required
                  value={form.schoolName}
                  onChange={(event) => set("schoolName", event.target.value)}
                />
                <TextField
                  label="School telephone"
                  name="primaryPhone"
                  type="tel"
                  required
                  value={form.primaryPhone}
                  onChange={(event) => set("primaryPhone", event.target.value)}
                />
                <TextField
                  label="School location / address"
                  name="physicalAddress"
                  required
                  value={form.physicalAddress}
                  onChange={(event) => set("physicalAddress", event.target.value)}
                />
                <TextField
                  label="Owner email"
                  name="ownerEmail"
                  type="email"
                  autoComplete="off"
                  required
                  value={form.ownerEmail}
                  onChange={(event) => set("ownerEmail", event.target.value)}
                />
                <TextField
                  label="Owner first name"
                  name="ownerFirstName"
                  required
                  value={form.ownerFirstName}
                  onChange={(event) => set("ownerFirstName", event.target.value)}
                />
                <TextField
                  label="Owner last name"
                  name="ownerLastName"
                  required
                  value={form.ownerLastName}
                  onChange={(event) => set("ownerLastName", event.target.value)}
                />
              </div>

              <div className="owner-form-grid">
                <SelectField
                  label="Plan"
                  name="planName"
                  options={[...OWNER_PLAN_OPTIONS]}
                  value={form.planName}
                  onChange={(event) => set("planName", event.target.value)}
                />
                <TextField
                  label="Learner limit"
                  name="learnerLimit"
                  inputMode="numeric"
                  hint="Leave empty for no limit."
                  value={form.learnerLimit}
                  onChange={(event) =>
                    set("learnerLimit", event.target.value.replace(/[^\d]/g, ""))
                  }
                />
                <SelectField
                  label="Subscription status"
                  name="subscriptionStatus"
                  options={[...SUBSCRIPTION_STATUS_OPTIONS]}
                  value={form.subscriptionStatus}
                  onChange={(event) =>
                    set("subscriptionStatus", event.target.value)
                  }
                />
                <TextField
                  label="Licence expires on"
                  name="licenceExpiresOn"
                  type="date"
                  value={form.licenceExpiresOn}
                  onChange={(event) =>
                    set("licenceExpiresOn", event.target.value)
                  }
                />
                <label className="owner-check">
                  <input
                    type="checkbox"
                    checked={form.readOnly}
                    onChange={(event) => set("readOnly", event.target.checked)}
                  />
                  Start in read-only mode
                </label>
              </div>

              <div className="owner-form-actions">
                <Button type="submit" loading={busy}>
                  {busy ? "Creating…" : "Create school"}
                </Button>
                <Link className="btn btn--ghost btn--sm" href="/owner/schools">
                  Cancel
                </Link>
              </div>
            </form>
          </CardBody>
        </Card>
      </div>
    </main>
  );
}
