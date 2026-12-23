"use client";

import Link from "next/link";
import {
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { SelectField, TextField } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import {
  attendanceStatusLabel,
  formatCalendarDate,
  formatDateTime,
  formatMeasure,
  portalStateLabel,
} from "@/lib/domain/display";
import {
  parseLearnerCorrectionInput,
  type Gender,
} from "@/lib/enrolment/requests";
import type { LearnerDetail } from "@/lib/enrolment/types";

import {
  GENDER_OPTIONS,
  NETWORK_MESSAGE,
  fetchDetail,
  fullName,
} from "../learners-client";

type DetailResult =
  | { readonly ok: true; readonly learner: LearnerDetail }
  | { readonly ok: false; readonly message: string };

interface IssuedCredential {
  readonly purpose: "activation" | "reset";
  readonly code: string;
  readonly expiresAt: string;
}

type HistoryModal = "attendance" | "results" | "classes" | null;

function subscribeToHash(onChange: () => void) {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}

function readHash(): string {
  try {
    return decodeURIComponent(window.location.hash.slice(1));
  } catch {
    return "";
  }
}

function ProfileField({
  label,
  children,
}: {
  readonly label: string;
  readonly children: ReactNode;
}) {
  return (
    <div className="profile-field">
      <dt className="profile-field__label">{label}</dt>
      <dd className="profile-field__value">{children}</dd>
    </div>
  );
}

function initials(detail: LearnerDetail): string {
  return `${detail.firstName.charAt(0)}${detail.lastName.charAt(0)}`.toUpperCase();
}

export function ProfileClient({
  canRead,
  canCorrect,
  canPortalManage,
}: {
  readonly schoolName: string | null;
  readonly canRead: boolean;
  readonly canCorrect: boolean;
  readonly canPortalManage: boolean;
  readonly canExport: boolean;
  readonly canErase: boolean;
}) {
  const learnerId = useSyncExternalStore(subscribeToHash, readHash, () => "");

  const [loaded, setLoaded] = useState<{
    readonly forId: string;
    readonly result: DetailResult;
  } | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [activeModal, setActiveModal] = useState<HistoryModal>(null);

  const [editOpen, setEditOpen] = useState(false);
  const [form, setForm] = useState({
    firstName: "",
    lastName: "",
    gender: "" as Gender | "",
    dateOfBirth: "",
    residentialAddress: "",
    guardianPhone: "",
    guardianEmail: "",
    healthStatus: "",
  });
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [credential, setCredential] = useState<IssuedCredential | null>(null);
  const [credentialError, setCredentialError] = useState<string | null>(null);
  const [credentialBusy, setCredentialBusy] = useState<
    "activation" | "reset" | null
  >(null);
  const [copied, setCopied] = useState(false);
  const [accessBusy, setAccessBusy] = useState(false);
  const [accessNotice, setAccessNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!canRead || !learnerId) return;
    let cancelled = false;
    void (async () => {
      const result = await fetchDetail(learnerId);
      if (!cancelled) setLoaded({ forId: learnerId, result });
    })();
    return () => {
      cancelled = true;
    };
  }, [canRead, learnerId, reloadKey]);

  const current = loaded && loaded.forId === learnerId ? loaded.result : null;
  const detail = current && current.ok ? current.learner : null;

  function updateForm<K extends keyof typeof form>(
    key: K,
    value: (typeof form)[K],
  ) {
    setForm((previous) => ({ ...previous, [key]: value }));
  }

  function openEdit(record: LearnerDetail) {
    setSaveError(null);
    setNotice(null);
    setForm({
      firstName: record.firstName,
      lastName: record.lastName,
      gender: record.gender as Gender,
      dateOfBirth: record.dateOfBirth,
      residentialAddress: record.residentialAddress,
      guardianPhone: record.guardianPhone,
      guardianEmail: record.guardianEmail ?? "",
      healthStatus: record.healthStatus ?? "",
    });
    setEditOpen(true);
  }

  async function handleSave(record: LearnerDetail) {
    setSaveError(null);
    const payload: Record<string, unknown> = { learnerId: record.id };
    if (form.firstName !== record.firstName) payload.firstName = form.firstName;
    if (form.lastName !== record.lastName) payload.lastName = form.lastName;
    if (form.gender !== record.gender) payload.gender = form.gender;
    if (form.dateOfBirth !== record.dateOfBirth)
      payload.dateOfBirth = form.dateOfBirth;
    if (form.residentialAddress !== record.residentialAddress)
      payload.residentialAddress = form.residentialAddress;
    if (form.guardianPhone !== record.guardianPhone)
      payload.guardianPhone = form.guardianPhone;
    if (form.guardianEmail !== (record.guardianEmail ?? ""))
      payload.guardianEmail = form.guardianEmail;
    if (form.healthStatus !== (record.healthStatus ?? ""))
      payload.healthStatus =
        form.healthStatus.trim() === "" ? null : form.healthStatus;

    if (Object.keys(payload).length === 1) {
      setSaveError("No changes to save.");
      return;
    }

    const parsed = parseLearnerCorrectionInput(payload);
    if (!parsed.ok) {
      setSaveError(parsed.message);
      return;
    }

    setSaving(true);
    try {
      const response = await fetch("/api/staff/learners/update", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.value),
      });
      const body = (await response.json().catch(() => ({}))) as {
        readonly ok?: boolean;
        readonly error?: string;
      };
      if (!response.ok || body.ok !== true) {
        setSaveError(body.error ?? "The student's record could not be saved.");
        return;
      }
      setEditOpen(false);
      setNotice(`Saved changes for ${fullName(record)}.`);
      setReloadKey((key) => key + 1);
    } catch {
      setSaveError(NETWORK_MESSAGE);
    } finally {
      setSaving(false);
    }
  }

  async function issueCredential(
    record: LearnerDetail,
    purpose: "activation" | "reset",
  ) {
    setCredential(null);
    setCredentialError(null);
    setCopied(false);
    setCredentialBusy(purpose);
    try {
      const response = await fetch("/api/admin/portal-credentials", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ learnerId: record.id, purpose }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        readonly ok?: boolean;
        readonly error?: string;
        readonly code?: string;
        readonly expiresAt?: string;
        readonly purpose?: "activation" | "reset";
      };
      if (
        !response.ok ||
        payload.ok !== true ||
        typeof payload.code !== "string" ||
        typeof payload.expiresAt !== "string" ||
        !payload.purpose
      ) {
        setCredentialError(
          payload.error ?? "The credential could not be issued.",
        );
        return;
      }
      setCredential({
        purpose: payload.purpose,
        code: payload.code,
        expiresAt: payload.expiresAt,
      });
    } catch {
      setCredentialError(NETWORK_MESSAGE);
    } finally {
      setCredentialBusy(null);
    }
  }

  async function copyCredential(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCredentialError("The code could not be copied. Select it and copy it.");
    }
  }

  async function setPortalAccess(action: "suspend" | "restore") {
    setAccessBusy(true);
    setCredentialError(null);
    setAccessNotice(null);
    try {
      const response = await fetch("/api/staff/learners/portal-access", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ learnerId, action }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        readonly ok?: boolean;
        readonly error?: string;
      };
      if (!response.ok || payload.ok !== true) {
        setCredentialError(
          payload.error ?? "Portal access could not be changed.",
        );
        return;
      }
      setAccessNotice(
        action === "suspend"
          ? "Portal access suspended."
          : "Portal access restored.",
      );
      setReloadKey((key) => key + 1);
    } catch {
      setCredentialError(NETWORK_MESSAGE);
    } finally {
      setAccessBusy(false);
    }
  }

  const backLink = (
    <Link
      href="/dashboard/learners"
      className="btn btn--ghost btn--sm profile-back"
    >
      ← Back to students
    </Link>
  );

  if (!canRead) {
    return (
      <div className="dashboard-shell stack">
        {backLink}
        <Alert variant="info">Your role cannot view student profiles.</Alert>
      </div>
    );
  }

  if (!learnerId) {
    return (
      <div className="dashboard-shell stack">
        {backLink}
        <Alert variant="info">
          No student selected. Open a student from the Students list.
        </Alert>
      </div>
    );
  }

  if (!current) {
    return (
      <div className="dashboard-shell stack" aria-busy="true">
        {backLink}
        <p className="muted" role="status">
          Loading student…
        </p>
      </div>
    );
  }

  if (!current.ok || !detail) {
    return (
      <div className="dashboard-shell stack">
        {backLink}
        <Alert variant="error">
          {current.ok
            ? "The student's record could not be loaded."
            : current.message}
        </Alert>
      </div>
    );
  }

  const active = detail.status === "active";
  const heroBadge = !active
    ? { className: "badge badge--inactive", label: "Inactive" }
    : detail.portalAccessState === "active"
      ? { className: "badge badge--active", label: "Enrolled" }
      : { className: "badge badge--pending", label: "Pending" };

  return (
    <div className="dashboard-shell stack stack--md">
      <div className="cluster" style={{ justifyContent: "space-between" }}>
        {backLink}
        {canCorrect ? (
          <Button variant="primary" size="sm" onClick={() => openEdit(detail)}>
            Edit profile
          </Button>
        ) : null}
      </div>

      {/* Compact hero + quick KPI strip */}
      <Card>
        <div className="profile-hero">
          <div className="profile-hero__avatar" aria-hidden="true">
            {initials(detail)}
          </div>
          <div className="profile-hero__main">
            <div className="cluster" style={{ gap: "0.5rem" }}>
              <h1 className="profile-hero__name">{fullName(detail)}</h1>
              <span className={heroBadge.className}>{heroBadge.label}</span>
            </div>
            <p className="profile-hero__meta">
              <span>{detail.className ?? "No class yet"}</span>
              <span>Reg. no. {detail.registrationNumber}</span>
              <span>{detail.attendanceHistory.length} attendance logs</span>
              <span>{detail.results.length} assessments</span>
            </p>
          </div>
        </div>
      </Card>

      {notice ? <Alert variant="success">{notice}</Alert> : null}

      {/* Main 2-column workspace: balanced records left, side rail right */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "minmax(0, 2fr) minmax(300px, 1fr)",
          gap: "1rem",
          alignItems: "start",
        }}
      >
        <div className="stack stack--md">
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
              gap: "1rem",
              alignItems: "stretch",
            }}
          >
            <Card>
              <CardHeader title="Personal details" />
              <CardBody>
                <dl className="profile-fields profile-fields--compact">
                  <ProfileField label="Gender">{detail.gender}</ProfileField>
                  <ProfileField label="Date of birth">
                    {formatCalendarDate(detail.dateOfBirth)}
                  </ProfileField>
                  <ProfileField label="Address">
                    {detail.residentialAddress}
                  </ProfileField>
                  <ProfileField label="Health status">
                    {detail.healthStatus ?? "Not recorded"}
                  </ProfileField>
                </dl>
              </CardBody>
            </Card>

            <Card>
              <CardHeader title="Enrolment" />
              <CardBody>
                <dl className="profile-fields profile-fields--compact">
                  <ProfileField label="Current class">
                    {detail.className ?? "None"}
                  </ProfileField>
                  <ProfileField label="Reg. number">
                    {detail.registrationNumber}
                  </ProfileField>
                  <ProfileField label="Registered">
                    {formatDateTime(detail.createdAt)}
                  </ProfileField>
                  <ProfileField label="Student ID">
                    <span className="mono">{detail.id}</span>
                  </ProfileField>
                </dl>
              </CardBody>
            </Card>
          </div>

          {/* Separate action buttons opening each record in its own modal */}
          <Card>
            <CardHeader title="Records & history" />
            <CardBody>
              <div
                className="cluster"
                style={{ gap: "0.75rem", flexWrap: "wrap" }}
              >
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setActiveModal("attendance")}
                >
                  View attendance ({detail.attendanceHistory.length})
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setActiveModal("results")}
                >
                  View results ({detail.results.length})
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setActiveModal("classes")}
                >
                  View class history ({detail.placementHistory.length})
                </Button>
              </div>
            </CardBody>
          </Card>
        </div>

        {/* Sticky right rail: Guardian + Portal access */}
        <aside
          className="stack stack--md"
          style={{ position: "sticky", top: "1rem" }}
        >
          <Card>
            <CardHeader title="Guardian" />
            <CardBody>
              <dl className="profile-fields profile-fields--compact">
                <ProfileField label="Phone">
                  {detail.guardianPhone}
                </ProfileField>
                <ProfileField label="Email">
                  {detail.guardianEmail ?? "Not recorded"}
                </ProfileField>
              </dl>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Portal access" />
            <CardBody className="stack stack--sm">
              <dl className="profile-fields profile-fields--compact">
                <ProfileField label="Username">
                  {detail.username}
                </ProfileField>
                <ProfileField label="Status">
                  <span
                    className={`badge badge--${
                      detail.portalAccessState === "active"
                        ? "active"
                        : "pending"
                    }`}
                  >
                    {portalStateLabel(detail.portalAccessState)}
                  </span>
                </ProfileField>
                <ProfileField label="Last sign-in">
                  {formatDateTime(detail.lastSignInAt)}
                </ProfileField>
              </dl>
              {canPortalManage ? (
                <>
                  <p className="muted" style={{ margin: 0 }}>
                    Codes display once. Share directly with the student.
                  </p>
                  <div className="cluster" style={{ gap: "0.5rem" }}>
                    <Button
                      variant="secondary"
                      size="sm"
                      loading={credentialBusy === "activation"}
                      onClick={() => void issueCredential(detail, "activation")}
                    >
                      {detail.portalAccessState === "none"
                        ? "Issue activation"
                        : "Reissue activation"}
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      loading={credentialBusy === "reset"}
                      onClick={() => void issueCredential(detail, "reset")}
                    >
                      Issue reset
                    </Button>
                    {detail.portalAccessState === "suspended" ? (
                      <Button
                        variant="secondary"
                        size="sm"
                        loading={accessBusy}
                        onClick={() => void setPortalAccess("restore")}
                      >
                        Restore portal access
                      </Button>
                    ) : detail.portalAccessState !== "none" ? (
                      <Button
                        variant="secondary"
                        size="sm"
                        loading={accessBusy}
                        onClick={() => void setPortalAccess("suspend")}
                      >
                        Suspend portal access
                      </Button>
                    ) : null}
                  </div>
                  {accessNotice ? (
                    <Alert variant="success">{accessNotice}</Alert>
                  ) : null}
                  {credential ? (
                    <Alert variant="success">
                      <div
                        className="cluster"
                        style={{
                          alignItems: "center",
                          flexWrap: "wrap",
                          justifyContent: "space-between",
                        }}
                      >
                        <span>
                          {credential.purpose === "activation"
                            ? "Activation"
                            : "Reset"}{" "}
                          code:{" "}
                          <strong className="mono">{credential.code}</strong>.
                          Expires {formatDateTime(credential.expiresAt)}.
                        </span>
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={() => void copyCredential(credential.code)}
                        >
                          {copied ? "Copied" : "Copy code"}
                        </Button>
                      </div>
                    </Alert>
                  ) : null}
                  {credentialError ? (
                    <Alert variant="error">{credentialError}</Alert>
                  ) : null}
                </>
              ) : null}
            </CardBody>
          </Card>
        </aside>
      </div>

      {/* Attendance modal */}
      <Modal
        open={activeModal === "attendance"}
        onClose={() => setActiveModal(null)}
        title={`Attendance - ${fullName(detail)}`}
        size="lg"
      >
        <div className="stack stack--sm">
          {detail.attendanceHistory.length === 0 ? (
            <p className="muted">No attendance records available.</p>
          ) : (
            <div
              className="table-wrap"
              style={{ maxHeight: "60vh", overflowY: "auto" }}
            >
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Subject</th>
                    <th>Status</th>
                    <th>Note</th>
                  </tr>
                </thead>
                <tbody>
                  {detail.attendanceHistory.map((entry, index) => (
                    <tr key={`${entry.sessionDate}-${index}`}>
                      <td>{formatCalendarDate(entry.sessionDate)}</td>
                      <td>{entry.subjectName ?? "Class session"}</td>
                      <td>{attendanceStatusLabel(entry.status)}</td>
                      <td>{entry.note ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="cluster" style={{ justifyContent: "flex-end" }}>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setActiveModal(null)}
            >
              Close
            </Button>
          </div>
        </div>
      </Modal>

      {/* Assessment results modal */}
      <Modal
        open={activeModal === "results"}
        onClose={() => setActiveModal(null)}
        title={`Assessment results - ${fullName(detail)}`}
        size="lg"
      >
        <div className="stack stack--sm">
          {detail.results.length === 0 ? (
            <p className="muted">No recorded marks available.</p>
          ) : (
            <div
              className="table-wrap"
              style={{ maxHeight: "60vh", overflowY: "auto" }}
            >
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Assessment</th>
                    <th>Date</th>
                    <th>Score</th>
                    <th>%</th>
                  </tr>
                </thead>
                <tbody>
                  {detail.results.map((result, index) => (
                    <tr
                      key={`${result.assessmentName}-${result.assessedOn}-${index}`}
                    >
                      <td>
                        {result.assessmentName}
                        {result.subjectName ? ` · ${result.subjectName}` : ""}
                      </td>
                      <td>{formatCalendarDate(result.assessedOn)}</td>
                      <td>
                        {formatMeasure(result.score)} /{" "}
                        {formatMeasure(result.maxScore)}
                      </td>
                      <td>{formatMeasure(result.percentage)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="cluster" style={{ justifyContent: "flex-end" }}>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setActiveModal(null)}
            >
              Close
            </Button>
          </div>
        </div>
      </Modal>

      {/* Class history modal */}
      <Modal
        open={activeModal === "classes"}
        onClose={() => setActiveModal(null)}
        title={`Class history - ${fullName(detail)}`}
        size="lg"
      >
        <div className="stack stack--sm">
          {detail.placementHistory.length === 0 ? (
            <p className="muted">No class history recorded.</p>
          ) : (
            <div
              className="table-wrap"
              style={{ maxHeight: "60vh", overflowY: "auto" }}
            >
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Class</th>
                    <th>From</th>
                    <th>To</th>
                  </tr>
                </thead>
                <tbody>
                  {detail.placementHistory.map((entry, index) => (
                    <tr key={`${entry.classId}-${entry.startedAt}-${index}`}>
                      <td>{entry.className}</td>
                      <td>{formatDateTime(entry.startedAt)}</td>
                      <td>
                        {entry.isCurrent
                          ? "Current"
                          : formatDateTime(entry.endedAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="cluster" style={{ justifyContent: "flex-end" }}>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setActiveModal(null)}
            >
              Close
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        title={`Edit - ${fullName(detail)}`}
        size="lg"
      >
        <form
          className="form-grid"
          onSubmit={(event) => {
            event.preventDefault();
            void handleSave(detail);
          }}
          noValidate
        >
          <TextField
            label="First name"
            name="firstName"
            required
            value={form.firstName}
            onChange={(event) => updateForm("firstName", event.target.value)}
          />
          <TextField
            label="Last name"
            name="lastName"
            required
            value={form.lastName}
            onChange={(event) => updateForm("lastName", event.target.value)}
          />
          <SelectField
            label="Gender"
            name="gender"
            required
            options={GENDER_OPTIONS}
            value={form.gender}
            onChange={(event) =>
              updateForm("gender", event.target.value as Gender | "")
            }
          />
          <TextField
            label="Date of birth"
            name="dob"
            type="date"
            required
            value={form.dateOfBirth}
            onChange={(event) => updateForm("dateOfBirth", event.target.value)}
          />
          <TextField
            label="Residential address"
            name="residentialAddress"
            required
            value={form.residentialAddress}
            onChange={(event) =>
              updateForm("residentialAddress", event.target.value)
            }
          />
          <TextField
            label="Guardian phone"
            name="guardianPhone"
            type="tel"
            required
            value={form.guardianPhone}
            onChange={(event) =>
              updateForm("guardianPhone", event.target.value)
            }
          />
          <TextField
            label="Guardian email (optional)"
            name="guardianEmail"
            type="email"
            value={form.guardianEmail}
            onChange={(event) =>
              updateForm("guardianEmail", event.target.value)
            }
          />
          <TextField
            label="Health / medical status (optional)"
            name="healthStatus"
            value={form.healthStatus}
            onChange={(event) => updateForm("healthStatus", event.target.value)}
          />
          {saveError ? <Alert variant="error">{saveError}</Alert> : null}
          <div className="cluster">
            <Button type="submit" size="sm" loading={saving}>
              Save changes
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setEditOpen(false)}
            >
              Cancel
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
