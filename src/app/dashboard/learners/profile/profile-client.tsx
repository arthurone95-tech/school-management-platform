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

import { LearnerDataActions } from "./data-actions";
import {
  GENDER_OPTIONS,
  LearnerPrintableProfile,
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

/** The student id lives in the URL fragment, which is never sent to a server. */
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
  schoolName,
  canRead,
  canCorrect,
  canPortalManage,
  canExport,
  canErase,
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

  const [editOpen, setEditOpen] = useState(false);
  const [form, setForm] = useState({
    firstName: "",
    lastName: "",
    gender: "" as Gender | "",
    dateOfBirth: "",
    residentialAddress: "",
    guardianPhone: "",
    guardianEmail: "",
    studentEmail: "",
    healthStatus: "",
  });
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [credential, setCredential] = useState<IssuedCredential | null>(null);
  const [credentialError, setCredentialError] = useState<string | null>(null);
  const [credentialBusy, setCredentialBusy] = useState(false);

  const [printing, setPrinting] = useState(false);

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
      studentEmail: record.studentEmail ?? "",
      healthStatus: record.healthStatus ?? "",
    });
    setEditOpen(true);
  }

  /** Same rule as the list: only fields that changed are sent. */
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
    if (form.studentEmail !== (record.studentEmail ?? ""))
      payload.studentEmail = form.studentEmail;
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
    setCredentialBusy(true);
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
      setCredentialBusy(false);
    }
  }

  function requestPrint() {
    setPrinting(true);
    // The print-only card is committed on the next render; defer the dialog so
    // it is included, then remove the card from the normal UI.
    window.setTimeout(() => {
      window.print();
      setPrinting(false);
    }, 0);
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

  return (
    <div className="dashboard-shell stack">
      {backLink}

      <Card>
        <div className="profile-hero">
          <div className="profile-hero__avatar" aria-hidden="true">
            {initials(detail)}
          </div>
          <div className="profile-hero__main">
            <h1 className="profile-hero__name">{fullName(detail)}</h1>
            <p className="profile-hero__meta">
              <span
                className={`badge badge--${active ? "active" : "inactive"}`}
              >
                {active ? "Enrolled" : "Inactive"}
              </span>
              <span>{detail.className ?? "No class yet"}</span>
              <span>Reg. no. {detail.registrationNumber}</span>
            </p>
          </div>
          <div className="cluster">
            <Button variant="secondary" size="sm" onClick={requestPrint}>
              Print profile
            </Button>
            {canCorrect ? (
              <Button
                variant="primary"
                size="sm"
                onClick={() => openEdit(detail)}
              >
                Edit
              </Button>
            ) : null}
          </div>
        </div>
      </Card>

      {notice ? <Alert variant="success">{notice}</Alert> : null}

      <div className="profile-grid">
        <Card>
          <CardHeader title="Personal details" />
          <CardBody>
            <dl className="profile-fields">
              <ProfileField label="Gender">{detail.gender}</ProfileField>
              <ProfileField label="Date of birth">
                {formatCalendarDate(detail.dateOfBirth)}
              </ProfileField>
              <ProfileField label="Residential address">
                {detail.residentialAddress}
              </ProfileField>
              <ProfileField label="Student email">
                {detail.studentEmail ?? "Not recorded"}
              </ProfileField>
              <ProfileField label="Health / medical status">
                {detail.healthStatus ?? "Not recorded"}
              </ProfileField>
            </dl>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Guardian" />
          <CardBody>
            <dl className="profile-fields">
              <ProfileField label="Guardian phone">
                {detail.guardianPhone}
              </ProfileField>
              <ProfileField label="Guardian email">
                {detail.guardianEmail ?? "Not recorded"}
              </ProfileField>
            </dl>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Enrolment" />
          <CardBody>
            <dl className="profile-fields">
              <ProfileField label="Current class">
                {detail.className ?? "None"}
              </ProfileField>
              <ProfileField label="Registration number">
                {detail.registrationNumber}
              </ProfileField>
              <ProfileField label="Registered">
                {formatDateTime(detail.createdAt)}
              </ProfileField>
              <ProfileField label="Internal student ID">
                <span className="mono">{detail.id}</span>
              </ProfileField>
            </dl>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Portal access" />
          <CardBody className="stack stack--sm">
            <dl className="profile-fields">
              <ProfileField label="Sign-in username">
                {detail.username}
              </ProfileField>
              <ProfileField label="Portal access">
                {portalStateLabel(detail.portalAccessState)}
              </ProfileField>
              <ProfileField label="Last sign-in">
                {formatDateTime(detail.lastSignInAt)}
              </ProfileField>
            </dl>
            {canPortalManage ? (
              <>
                <p className="muted">
                  A code is shown once. Share it directly with the student.
                </p>
                <div className="cluster">
                  <Button
                    variant="secondary"
                    size="sm"
                    loading={credentialBusy}
                    onClick={() => void issueCredential(detail, "activation")}
                  >
                    Issue activation code
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    loading={credentialBusy}
                    onClick={() => void issueCredential(detail, "reset")}
                  >
                    Issue reset code
                  </Button>
                </div>
                {credential ? (
                  <Alert variant="success">
                    {credential.purpose === "activation"
                      ? "Activation"
                      : "Reset"}{" "}
                    code: <strong className="mono">{credential.code}</strong>.
                    Expires {formatDateTime(credential.expiresAt)}.
                  </Alert>
                ) : null}
                {credentialError ? (
                  <Alert variant="error">{credentialError}</Alert>
                ) : null}
              </>
            ) : null}
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader title="Class history" />
        <CardBody>
          {detail.placementHistory.length === 0 ? (
            <p className="muted">No class history recorded.</p>
          ) : (
            <div className="table-wrap">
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
        </CardBody>
      </Card>

      <LearnerDataActions
        learnerId={detail.id}
        registrationNumber={detail.registrationNumber}
        status={detail.status}
        erased={detail.erasedAt !== null}
        canExport={canExport}
        canErase={canErase}
      />

      <div className="profile-split">
        <Card>
          <CardHeader title="Attendance" />
          <CardBody>
            {detail.attendanceHistory.length === 0 ? (
              <p className="muted">No attendance records available.</p>
            ) : (
              <div className="table-wrap">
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
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Assessment results" />
          <CardBody>
            {detail.results.length === 0 ? (
              <p className="muted">No recorded marks available.</p>
            ) : (
              <div className="table-wrap">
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
          </CardBody>
        </Card>
      </div>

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
            label="Student email (optional)"
            name="studentEmail"
            type="email"
            value={form.studentEmail}
            onChange={(event) => updateForm("studentEmail", event.target.value)}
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

      {printing ? (
        <LearnerPrintableProfile detail={detail} schoolName={schoolName} />
      ) : null}
    </div>
  );
}
