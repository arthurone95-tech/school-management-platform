"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ActionMenu } from "@/components/ui/action-menu";
import type { ActionMenuItem } from "@/components/ui/action-menu";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Modal } from "@/components/ui/modal";
import { PageHeader } from "@/components/ui/page-header";
import { SelectField, TextField } from "@/components/ui/form";
import type {
  AssessmentSummary,
  ResultSheet,
} from "@/lib/academics/types";
import {
  attendanceStatusLabel,
  formatCalendarDate,
  formatDateTime,
  formatMeasure,
  portalStateLabel,
} from "@/lib/domain/display";
import {
  GENDERS,
  parseEnrolmentInput,
  parseLearnerCorrectionInput,
  parseLearnerStatusFilter,
  type Gender,
  type LearnerStatus,
} from "@/lib/enrolment/requests";
import type {
  ClassSummary,
  LearnerDetail,
  LearnerSummary,
} from "@/lib/enrolment/types";
import { downloadTextFile } from "@/lib/download";
import { roleLabel } from "@/lib/staff/roles";

type ClassesState =
  | { readonly kind: "loading" }
  | { readonly kind: "ready"; readonly classes: ClassSummary[] }
  | { readonly kind: "error"; readonly message: string };

type ListState =
  | { readonly kind: "loading" }
  | {
      readonly kind: "ready";
      readonly learners: LearnerSummary[];
      readonly page: number;
      readonly pageSize: number;
      readonly total: number;
    }
  | { readonly kind: "error"; readonly message: string };

/** Which inline editor is open for which student. */
type RowEditor =
  | { readonly learnerId: string; readonly mode: "profile" }
  | { readonly learnerId: string; readonly mode: "details" }
  | { readonly learnerId: string; readonly mode: "class" };

interface EnrolSuccess {
  readonly learnerId: string;
  readonly name: string;
  readonly username: string;
  readonly registrationNumber: string;
  readonly className: string;
  readonly completedExisting: boolean;
}

type PrintTarget =
  | { readonly kind: "list"; readonly key: number }
  | { readonly kind: "profile"; readonly key: number }
  | null;

export const GENDER_OPTIONS = [
  { value: "", label: "Select…" },
  ...GENDERS.map((gender) => ({
    value: gender,
    label: gender.charAt(0).toUpperCase() + gender.slice(1),
  })),
];

const EMPTY_FORM = {
  firstName: "",
  lastName: "",
  gender: "" as Gender | "",
  dateOfBirth: "",
  residentialAddress: "",
  guardianPhone: "",
  guardianEmail: "",
  healthStatus: "",
  classId: "",
};

export const NETWORK_MESSAGE =
  "Could not reach the server. Check your connection and try again.";

async function fetchClasses(): Promise<ClassesState> {
  let response: Response;
  try {
    response = await fetch("/api/staff/classes", {
      headers: { Accept: "application/json" },
    });
  } catch {
    return { kind: "error", message: NETWORK_MESSAGE };
  }
  const payload = (await response.json().catch(() => ({}))) as {
    readonly ok?: boolean;
    readonly error?: string;
    readonly classes?: ClassSummary[];
  };
  if (!response.ok || payload.ok !== true || !payload.classes) {
    return {
      kind: "error",
      message: payload.error ?? "The classes could not be loaded.",
    };
  }
  return { kind: "ready", classes: payload.classes };
}

async function fetchLearners(
  page: number,
  status: LearnerStatus | "all",
  search?: string,
  classId?: string,
  gender: Gender | "all" = "all",
): Promise<ListState> {
  let response: Response;
  try {
    const params = new URLSearchParams();
    params.set("page", String(page));
    params.set("status", status);
    if (search && search.trim()) params.set("search", search.trim());
    if (classId) params.set("classId", classId);
    if (gender !== "all") params.set("gender", gender);
    response = await fetch(`/api/staff/learners?${params.toString()}`, {
      headers: { Accept: "application/json" },
    });
  } catch {
    return { kind: "error", message: NETWORK_MESSAGE };
  }
  const payload = (await response.json().catch(() => ({}))) as {
    readonly ok?: boolean;
    readonly error?: string;
    readonly learners?: LearnerSummary[];
    readonly page?: number;
    readonly pageSize?: number;
    readonly total?: number;
  };
  if (
    !response.ok ||
    payload.ok !== true ||
    !payload.learners ||
    typeof payload.page !== "number" ||
    typeof payload.pageSize !== "number" ||
    typeof payload.total !== "number"
  ) {
    return {
      kind: "error",
      message: payload.error ?? "The students could not be loaded.",
    };
  }
  return {
    kind: "ready",
    learners: payload.learners,
    page: payload.page,
    pageSize: payload.pageSize,
    total: payload.total,
  };
}

export async function fetchDetail(
  learnerId: string,
): Promise<
  | { readonly ok: true; readonly learner: LearnerDetail }
  | { readonly ok: false; readonly message: string }
> {
  let response: Response;
  try {
    response = await fetch("/api/staff/learners/detail", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ learnerId }),
    });
  } catch {
    return { ok: false, message: NETWORK_MESSAGE };
  }
  const payload = (await response.json().catch(() => ({}))) as {
    readonly ok?: boolean;
    readonly error?: string;
    readonly learner?: LearnerDetail;
  };
  if (!response.ok || payload.ok !== true || !payload.learner) {
    return {
      ok: false,
      message: payload.error ?? "The student's record could not be loaded.",
    };
  }
  return { ok: true, learner: payload.learner };
}

export function fullName(learner: LearnerSummary): string {
  return `${learner.firstName} ${learner.lastName}`.trim();
}

function ProfileLine({
  label,
  value,
}: {
  readonly label: string;
  readonly value: string;
}) {
  return (
    <p className="record__meta">
      <strong>{label}:</strong> {value}
    </p>
  );
}

export function LearnerPrintableProfile({
  detail,
  schoolName,
}: {
  readonly detail: LearnerDetail;
  readonly schoolName: string | null;
}) {
  return (
    <div className="terminal-report-card">
      <h2>{fullName(detail)}</h2>
      <p className="muted">
        {schoolName ?? "School"} · Student profile and admission record
      </p>
      <div className="stack stack--sm">
        <ProfileLine label="Registration number" value={detail.registrationNumber} />
        <ProfileLine label="Internal student ID" value={detail.id} />
        <ProfileLine label="Sign-in username" value={detail.username} />
        <ProfileLine label="Gender" value={detail.gender} />
        <ProfileLine
          label="Date of birth"
          value={formatCalendarDate(detail.dateOfBirth)}
        />
        <ProfileLine label="Residential address" value={detail.residentialAddress} />
        <ProfileLine label="Guardian phone" value={detail.guardianPhone} />
        <ProfileLine
          label="Guardian email"
          value={detail.guardianEmail ?? "Not recorded"}
        />
        <ProfileLine
          label="Health / medical status"
          value={detail.healthStatus ?? "Not recorded"}
        />
        <ProfileLine label="Current class" value={detail.className ?? "None"} />
        <ProfileLine
          label="Enrolment status"
          value={detail.status === "active" ? "Enrolled" : "Inactive"}
        />
        <ProfileLine
          label="Registered"
          value={formatDateTime(detail.createdAt)}
        />
        <ProfileLine
          label="Portal access"
          value={portalStateLabel(detail.portalAccessState)}
        />
        <ProfileLine
          label="Last sign-in"
          value={formatDateTime(detail.lastSignInAt)}
        />
      </div>

      <h3>Class history</h3>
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
                    {entry.isCurrent ? "Current" : formatDateTime(entry.endedAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <h3>Attendance history</h3>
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

      <h3>Assessment results</h3>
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
                <th>Percentage</th>
              </tr>
            </thead>
            <tbody>
              {detail.results.map((result, index) => (
                <tr key={`${result.assessmentName}-${result.assessedOn}-${index}`}>
                  <td>
                    {result.assessmentName}
                    {result.subjectName ? ` · ${result.subjectName}` : ""}
                  </td>
                  <td>{formatCalendarDate(result.assessedOn)}</td>
                  <td>
                    {formatMeasure(result.score)} / {formatMeasure(result.maxScore)}
                  </td>
                  <td>{formatMeasure(result.percentage)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function LearnerPrintableList({
  learners,
  schoolName,
}: {
  readonly learners: readonly LearnerSummary[];
  readonly schoolName: string | null;
}) {
  return (
    <div className="terminal-report-card">
      <h2>Student list</h2>
      <p className="muted">{schoolName ?? "School"}</p>
      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Registration number</th>
              <th>Class</th>
              <th>Gender</th>
              <th>Status</th>
              <th>Username</th>
            </tr>
          </thead>
          <tbody>
            {learners.map((learner) => (
              <tr key={learner.id}>
                <td>{fullName(learner)}</td>
                <td>{learner.registrationNumber}</td>
                <td>{learner.className ?? "No class"}</td>
                <td>{learner.gender}</td>
                <td>{learner.status}</td>
                <td>{learner.username}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

interface HistoryRow {
  readonly assessmentId: string;
  readonly name: string;
  readonly className: string;
  readonly subjectName: string | null;
  readonly assessedOn: string;
  readonly score: number | null;
  readonly maxScore: number;
  readonly percentage: number | null;
  readonly grade: string | null;
}

type HistoryState =
  | { readonly kind: "loading" }
  | { readonly kind: "ready"; readonly rows: readonly HistoryRow[] }
  | { readonly kind: "error"; readonly message: string };

/** Reads a learner's recent marks through the existing assessment APIs. */
async function fetchAcademicHistory(learnerId: string): Promise<HistoryState> {
  let response: Response;
  try {
    response = await fetch("/api/staff/assessments", {
      headers: { Accept: "application/json" },
    });
  } catch {
    return { kind: "error", message: NETWORK_MESSAGE };
  }
  const payload = (await response.json().catch(() => ({}))) as {
    readonly ok?: boolean;
    readonly error?: string;
    readonly assessments?: AssessmentSummary[];
  };
  if (!response.ok || payload.ok !== true || !payload.assessments) {
    return {
      kind: "error",
      message: payload.error ?? "The assessment history could not be loaded.",
    };
  }

  const recent = [...payload.assessments]
    .sort((a, b) => (a.assessedOn < b.assessedOn ? 1 : a.assessedOn > b.assessedOn ? -1 : 0))
    .slice(0, 20);
  const rows: HistoryRow[] = [];

  for (const assessment of recent) {
    let sheetResponse: Response;
    try {
      sheetResponse = await fetch(
        `/api/staff/results?assessmentId=${encodeURIComponent(assessment.id)}`,
        { headers: { Accept: "application/json" } },
      );
    } catch {
      return { kind: "error", message: NETWORK_MESSAGE };
    }
    const sheetPayload = (await sheetResponse.json().catch(() => ({}))) as {
      readonly ok?: boolean;
      readonly error?: string;
      readonly sheet?: ResultSheet;
    };
    if (!sheetResponse.ok || sheetPayload.ok !== true || !sheetPayload.sheet) {
      return {
        kind: "error",
        message: sheetPayload.error ?? "The assessment history could not be loaded.",
      };
    }
    const entry = sheetPayload.sheet.entries.find(
      (item) => item.learnerId === learnerId,
    );
    if (!entry) continue;
    rows.push({
      assessmentId: assessment.id,
      name: assessment.name,
      className: assessment.className,
      subjectName: assessment.subjectName,
      assessedOn: assessment.assessedOn,
      score: entry.score,
      maxScore: assessment.maxScore,
      percentage: entry.percentage,
      grade: entry.grade?.label ?? null,
    });
  }

  return { kind: "ready", rows };
}

export function LearnersClient({
  email,
  role,
  schoolName,
  canRead,
  canEnrol,
  canCorrect,
  canChangePlacement,
  canManageClasses,
  canReadHistory,
}: {
  readonly email: string;
  readonly role: string;
  readonly schoolName: string | null;
  readonly canRead: boolean;
  readonly canEnrol: boolean;
  readonly canCorrect: boolean;
  readonly canChangePlacement: boolean;
  readonly canManageClasses: boolean;
  readonly canReadHistory: boolean;
}) {
  const router = useRouter();

  const [classesState, setClassesState] = useState<ClassesState>({
    kind: "loading",
  });
  const [listState, setListState] = useState<ListState>({ kind: "loading" });
  const [page, setPage] = useState(1);
  const [reloadKey, setReloadKey] = useState(0);
  const [searchInput, setSearchInput] = useState("");
  const [classFilter, setClassFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState<LearnerStatus | "all">("all");
  const [genderFilter, setGenderFilter] = useState<Gender | "all">("all");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [appliedClass, setAppliedClass] = useState("");
  const [appliedStatus, setAppliedStatus] = useState<LearnerStatus | "all">("all");
  const [appliedGender, setAppliedGender] = useState<Gender | "all">("all");

  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState<EnrolSuccess | null>(null);
  const [activation, setActivation] = useState<{
    code: string;
    expiresAt: string;
  } | null>(null);
  const [activationBusy, setActivationBusy] = useState(false);
  const [activationError, setActivationError] = useState<string | null>(null);
  const [activationCopied, setActivationCopied] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [importPayload, setImportPayload] = useState<
    | { readonly kind: "csv"; readonly csv: string }
    | { readonly kind: "xlsx"; readonly base64: string }
    | null
  >(null);
  const [importFileName, setImportFileName] = useState("");
  const [importBusy, setImportBusy] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [importOutcome, setImportOutcome] = useState<{
    readonly created: number;
    readonly failed: number;
    readonly results: readonly {
      readonly row: number;
      readonly registrationNumber: string | null;
      readonly firstName: string;
      readonly lastName: string;
      readonly learnerId: string | null;
      readonly created: boolean;
      readonly message: string | null;
    }[];
    readonly issues: readonly { readonly row: number; readonly message: string }[];
  } | null>(null);
  const [activationCodes, setActivationCodes] = useState<
    readonly { readonly name: string; readonly code: string }[]
  >([]);
  const [codesBusy, setCodesBusy] = useState(false);
  const [codesCopied, setCodesCopied] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  // One inline editor at a time, for one student.
  const [editor, setEditor] = useState<RowEditor | null>(null);


  const [confirmDeactivate, setConfirmDeactivate] = useState<LearnerSummary | null>(null);

  const [enrolOpen, setEnrolOpen] = useState(false);
  const [detailState, setDetailState] = useState<
    | { readonly kind: "loading" }
    | { readonly kind: "ready"; readonly detail: LearnerDetail }
    | { readonly kind: "error"; readonly message: string }
  >({ kind: "loading" });
  const [detailForm, setDetailForm] = useState(EMPTY_FORM);
  const [editClassId, setEditClassId] = useState("");
  const [rowBusyId, setRowBusyId] = useState<string | null>(null);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [rowError, setRowError] = useState<string | null>(null);
  const [rowNotice, setRowNotice] = useState<string | null>(null);
  const [printTarget, setPrintTarget] = useState<PrintTarget>(null);
  const [historyLearnerId, setHistoryLearnerId] = useState<string | null>(null);
  const [historyState, setHistoryState] = useState<HistoryState>({
    kind: "loading",
  });

  const canManageRows = canCorrect || canChangePlacement;
  const historyLearner =
    historyLearnerId && listState.kind === "ready"
      ? listState.learners.find((item) => item.id === historyLearnerId)
      : undefined;

  useEffect(() => {
    if (!canEnrol) {
      return;
    }
    let cancelled = false;
    void (async () => {
      const next = await fetchClasses();
      if (!cancelled) {
        setClassesState(next);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [canEnrol, reloadKey]);

  useEffect(() => {
    if (!canRead) {
      return;
    }
    let cancelled = false;
    void (async () => {
      const next = await fetchLearners(
        page,
        appliedStatus,
        appliedSearch,
        appliedClass,
        appliedGender,
      );
      if (!cancelled) {
        setListState(next);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [
    canRead,
    page,
    appliedStatus,
    reloadKey,
    appliedSearch,
    appliedClass,
    appliedGender,
  ]);

  function requestPrint(kind: "list" | "profile") {
    setPrintTarget({ kind, key: Date.now() });
    // The print-only card is committed on the next render. Defer the browser
    // dialog so it is included, then remove the card from the normal UI.
    window.setTimeout(() => {
      window.print();
      setPrintTarget(null);
    }, 0);
  }

  function reloadList() {
    setListState({ kind: "loading" });
    setReloadKey((key) => key + 1);
  }

  function closeEditor() {
    setEditor(null);
    setRowError(null);
    setConfirmingId(null);
  }

  async function openHistory(learner: LearnerSummary) {
    closeEditor();
    setHistoryLearnerId(learner.id);
    setHistoryState({ kind: "loading" });
    const next = await fetchAcademicHistory(learner.id);
    setHistoryState(next);
  }

  function goToPage(next: number) {
    closeEditor();
    setListState({ kind: "loading" });
    setPage(next);
  }



  function update<K extends keyof typeof EMPTY_FORM>(
    key: K,
    value: (typeof EMPTY_FORM)[K],
  ) {
    setForm((previous) => ({ ...previous, [key]: value }));
  }

  function updateDetail<K extends keyof typeof EMPTY_FORM>(
    key: K,
    value: (typeof EMPTY_FORM)[K],
  ) {
    setDetailForm((previous) => ({ ...previous, [key]: value }));
  }

  function openEnrol() {
    setSuccess(null);
    setFormError(null);
    setForm({ ...EMPTY_FORM });
    setEnrolOpen(true);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setSuccess(null);

    const parsed = parseEnrolmentInput(form);
    if (!parsed.ok) {
      setFormError(parsed.message);
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/staff/learners", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.value),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        readonly ok?: boolean;
        readonly error?: string;
        readonly learner?: LearnerSummary;
        readonly completedExisting?: boolean;
      };

      if (!response.ok || payload.ok !== true || !payload.learner) {
        setFormError(payload.error ?? "The student could not be registered.");
        return;
      }

      setSuccess({
        learnerId: payload.learner.id,
        name: fullName(payload.learner),
        username: payload.learner.username,
        registrationNumber: payload.learner.registrationNumber,
        className: payload.learner.className ?? "the class",
        completedExisting: payload.completedExisting === true,
      });
      setActivation(null);
      setActivationError(null);
      setForm({ ...EMPTY_FORM, classId: form.classId });
      setListState({ kind: "loading" });
      setPage(1);
      setReloadKey((key) => key + 1);
    } catch {
      setFormError(NETWORK_MESSAGE);
    } finally {
      setSubmitting(false);
    }
  }

  async function issueActivation(learnerId: string) {
    setActivationBusy(true);
    setActivationError(null);
    setActivation(null);
    setActivationCopied(false);
    try {
      const response = await fetch("/api/admin/portal-credentials", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ learnerId, purpose: "activation" }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        readonly ok?: boolean;
        readonly error?: string;
        readonly code?: string;
        readonly expiresAt?: string;
      };
      if (
        !response.ok ||
        payload.ok !== true ||
        typeof payload.code !== "string" ||
        typeof payload.expiresAt !== "string"
      ) {
        setActivationError(
          payload.error ?? "The activation code could not be issued.",
        );
        return;
      }
      setActivation({ code: payload.code, expiresAt: payload.expiresAt });
    } catch {
      setActivationError(NETWORK_MESSAGE);
    } finally {
      setActivationBusy(false);
    }
  }

  async function copyActivation(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setActivationCopied(true);
      window.setTimeout(() => setActivationCopied(false), 2000);
    } catch {
      setActivationError("The code could not be copied. Select it and copy it.");
    }
  }

  async function handleImportFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      if (/\.xlsx$/i.test(file.name)) {
        const buffer = await file.arrayBuffer();
        const bytes = new Uint8Array(buffer);
        let binary = "";
        for (const byte of bytes) binary += String.fromCharCode(byte);
        setImportPayload({ kind: "xlsx", base64: btoa(binary) });
      } else {
        const text = await file.text();
        setImportPayload({ kind: "csv", csv: text });
      }
      setImportFileName(file.name);
      setImportError(null);
      setImportOutcome(null);
      setActivationCodes([]);
    } catch {
      setImportError("The file could not be read.");
    }
  }

  async function runImport() {
    if (!importPayload) {
      setImportError("Choose a CSV or Excel file first.");
      return;
    }
    setImportBusy(true);
    setImportError(null);
    setImportOutcome(null);
    setActivationCodes([]);
    try {
      const response = await fetch("/api/staff/import/learners", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          importPayload.kind === "csv"
            ? { csv: importPayload.csv }
            : { fileBase64: importPayload.base64 },
        ),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        readonly ok?: boolean;
        readonly error?: string;
        readonly created?: number;
        readonly failed?: number;
        readonly results?: readonly {
          readonly row: number;
          readonly registrationNumber: string | null;
          readonly firstName: string;
          readonly lastName: string;
          readonly learnerId: string | null;
          readonly created: boolean;
          readonly message: string | null;
        }[];
        readonly issues?: readonly {
          readonly row: number;
          readonly message: string;
        }[];
      };
      if (!response.ok || payload.ok !== true) {
        setImportError(payload.error ?? "The file could not be imported.");
        return;
      }
      setImportOutcome({
        created: payload.created ?? 0,
        failed: payload.failed ?? 0,
        results: payload.results ?? [],
        issues: payload.issues ?? [],
      });
      setReloadKey((key) => key + 1);

      // Issue one activation code per created learner and show them together.
      const createdRows = (payload.results ?? []).filter(
        (row) => row.created && row.learnerId,
      );
      if (createdRows.length > 0) {
        setCodesBusy(true);
        const codes: { name: string; code: string }[] = [];
        for (const row of createdRows) {
          try {
            const codeResponse = await fetch("/api/admin/portal-credentials", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                learnerId: row.learnerId,
                purpose: "activation",
              }),
            });
            const codePayload = (await codeResponse.json().catch(() => ({}))) as {
              readonly ok?: boolean;
              readonly code?: string;
            };
            if (
              codeResponse.ok &&
              codePayload.ok === true &&
              typeof codePayload.code === "string"
            ) {
              codes.push({
                name: `${row.firstName} ${row.lastName}`.trim(),
                code: codePayload.code,
              });
            }
          } catch {
            // One failed code does not stop the others.
          }
        }
        setActivationCodes(codes);
      }
    } catch {
      setImportError(NETWORK_MESSAGE);
    } finally {
      setCodesBusy(false);
      setImportBusy(false);
    }
  }

  async function copyAllCodes() {
    try {
      await navigator.clipboard.writeText(
        activationCodes.map((entry) => `${entry.name}: ${entry.code}`).join("\n"),
      );
      setCodesCopied(true);
      window.setTimeout(() => setCodesCopied(false), 2000);
    } catch {
      setImportError("The codes could not be copied. Use Download codes instead.");
    }
  }

  /** Loads the full record on demand for either the profile or correction view. */
  async function loadDetailFor(learner: LearnerSummary, mode: "profile" | "details") {
    setRowNotice(null);
    setRowError(null);
    setConfirmingId(null);
    setEditor({ learnerId: learner.id, mode });
    setDetailState({ kind: "loading" });

    const result = await fetchDetail(learner.id);
    if (!result.ok) {
      setDetailState({ kind: "error", message: result.message });
      return;
    }

    const detail = result.learner;
    setDetailState({ kind: "ready", detail });
    setDetailForm({
      firstName: detail.firstName,
      lastName: detail.lastName,
      gender: detail.gender as Gender,
      dateOfBirth: detail.dateOfBirth,
      residentialAddress: detail.residentialAddress,
      guardianPhone: detail.guardianPhone,
      guardianEmail: detail.guardianEmail ?? "",
      healthStatus: detail.healthStatus ?? "",
      classId: detail.classId ?? "",
    });
  }

  function openDetails(learner: LearnerSummary) {
    void loadDetailFor(learner, "details");
  }

  function openClassChange(learner: LearnerSummary) {
    setRowNotice(null);
    setRowError(null);
    setConfirmingId(null);
    setEditClassId(learner.classId ?? "");
    setEditor({ learnerId: learner.id, mode: "class" });
  }

  /**
   * Saves a correction. Only fields that differ from the loaded record are
   * sent, so an unrelated column is never touched and no empty audit event is
   * written (the endpoint applies only the fields present in the body).
   */
  async function handleSaveDetails(detail: LearnerDetail) {
    setRowError(null);
    setRowNotice(null);

    const payload: Record<string, unknown> = { learnerId: detail.id };
    if (detailForm.firstName !== detail.firstName) {
      payload.firstName = detailForm.firstName;
    }
    if (detailForm.lastName !== detail.lastName) {
      payload.lastName = detailForm.lastName;
    }
    if (detailForm.gender !== detail.gender) {
      payload.gender = detailForm.gender;
    }
    if (detailForm.dateOfBirth !== detail.dateOfBirth) {
      payload.dateOfBirth = detailForm.dateOfBirth;
    }
    if (detailForm.residentialAddress !== detail.residentialAddress) {
      payload.residentialAddress = detailForm.residentialAddress;
    }
    if (detailForm.guardianPhone !== detail.guardianPhone) {
      payload.guardianPhone = detailForm.guardianPhone;
    }
    if (detailForm.guardianEmail !== (detail.guardianEmail ?? "")) {
      payload.guardianEmail = detailForm.guardianEmail;
    }
    if (detailForm.healthStatus !== (detail.healthStatus ?? "")) {
      payload.healthStatus = detailForm.healthStatus.trim() === "" ? null : detailForm.healthStatus;
    }

    if (Object.keys(payload).length === 1) {
      setRowNotice("No changes to save.");
      return;
    }

    const parsed = parseLearnerCorrectionInput(payload);
    if (!parsed.ok) {
      setRowError(parsed.message);
      return;
    }

    setRowBusyId(detail.id);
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
        setRowError(body.error ?? "The student's record could not be saved.");
        return;
      }

      closeEditor();
      setRowNotice(`Saved changes for ${fullName(detail)}.`);
      reloadList();
    } catch {
      setRowError(NETWORK_MESSAGE);
    } finally {
      setRowBusyId(null);
    }
  }

  async function handleSaveClass(learner: LearnerSummary) {
    setRowError(null);
    setRowNotice(null);

    if (editClassId === learner.classId) {
      setRowNotice("That is already the student's class.");
      return;
    }
    if (!editClassId) {
      setRowError("Choose a class for the student.");
      return;
    }

    setRowBusyId(learner.id);
    try {
      const response = await fetch("/api/staff/learners/placement", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ learnerId: learner.id, classId: editClassId }),
      });
      const body = (await response.json().catch(() => ({}))) as {
        readonly ok?: boolean;
        readonly error?: string;
        readonly unchanged?: boolean;
      };

      if (!response.ok || body.ok !== true) {
        setRowError(body.error ?? "The class change could not be saved.");
        return;
      }

      closeEditor();
      setRowNotice(
        body.unchanged === true
          ? "That is already the student's class."
          : `Moved ${fullName(learner)} to the new class.`,
      );
      reloadList();
    } catch {
      setRowError(NETWORK_MESSAGE);
    } finally {
      setRowBusyId(null);
    }
  }

  async function handleSetStatus(
    learner: LearnerSummary,
    status: LearnerStatus,
  ) {
    setRowError(null);
    setRowNotice(null);
    setRowBusyId(learner.id);
    try {
      const response = await fetch("/api/staff/learners/status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ learnerId: learner.id, status }),
      });
      const body = (await response.json().catch(() => ({}))) as {
        readonly ok?: boolean;
        readonly error?: string;
      };

      if (!response.ok || body.ok !== true) {
        setRowError(body.error ?? "The student's status could not be changed.");
        return false;
      }

      setConfirmingId(null);
      closeEditor();
      setRowNotice(
        status === "inactive"
          ? `${fullName(learner)} is now inactive.`
          : `${fullName(learner)} is active again.`,
      );
      reloadList();
      return true;
    } catch {
      setRowError(NETWORK_MESSAGE);
      return false;
    } finally {
      setRowBusyId(null);
    }
  }

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await fetch("/api/staff/sign-out", { method: "POST" });
    } catch {
      // Signing out is best-effort; the redirect below still applies.
    }
    router.replace("/sign-in");
    router.refresh();
  }

  const classes =
    classesState.kind === "ready"
      ? classesState.classes
      : ([] as ClassSummary[]);
  const classOptions = [
    { value: "", label: "Select a class…" },
    ...classes.map((klass) => ({ value: klass.id, label: klass.name })),
  ];
  const noClasses = classesState.kind === "ready" && classes.length === 0;

  const totalPages =
    listState.kind === "ready"
      ? Math.max(1, Math.ceil(listState.total / listState.pageSize))
      : 1;

  return (
    <div className="dashboard-shell stack">
        <PageHeader
          title="Students"
          description="Register a student and place them in a class. Registration numbers are unique within your school."
          actions={
            canEnrol ? (
              <Button variant="primary" size="sm" onClick={openEnrol}>
                Add Student
              </Button>
            ) : null
          }
        />
{!canEnrol ? (
          <Alert variant="info">
            Your role cannot enrol students yet. Only a school administrator can
            register a student.
          </Alert>
        ) : null}

        {!canRead ? (
          <Alert variant="info">
            Your role cannot view the student list yet.
          </Alert>
        ) : (
          <Card>
            <CardHeader
              title="Students"
              description={
                listState.kind === "ready" && listState.total > 0
                  ? `${listState.total} ${appliedStatus === "all" ? "" : appliedStatus + " "}student${listState.total === 1 ? "" : "s"} in your school.`
                  : appliedStatus === "inactive"
                    ? "No inactive students. Deactivated records stay here for lookup and reactivation."
                    : "The students registered in your school."
              }
              actions={
                <div className="cluster">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setImportOpen(true)}
                  >
                    Import
                  </Button>
                  <a
                    className="btn btn--ghost btn--sm"
                    href="/api/staff/export?kind=learners"
                  >
                    Export
                  </a>
                </div>
              }
            />
            <CardBody className="stack stack--sm">
              <div className="cluster">
                <TextField
                  label="Search students"
                  name="student-search"
                  type="search"
                  placeholder="Name, username, registration no. or student ID"
                  value={searchInput}
                  onChange={(event) => {
                    setSearchInput(event.target.value);
                    setAppliedSearch(event.target.value);
                    setPage(1);
                  }}
                />
                <SelectField
                  label="Status"
                  name="status-filter"
                  options={[
                    { value: "all", label: "All" },
                    { value: "active", label: "Active" },
                    { value: "inactive", label: "Inactive" },
                  ]}
                  value={statusFilter}
                  onChange={(event) => {
                    const value = event.target.value as LearnerStatus | "all";
                    setStatusFilter(value);
                    setAppliedStatus(value);
                    setPage(1);
                  }}
                />
                <SelectField
                  label="Gender"
                  name="gender-filter"
                  options={[
                    { value: "all", label: "All genders" },
                    ...GENDERS.map((gender) => ({
                      value: gender,
                      label: gender.charAt(0).toUpperCase() + gender.slice(1),
                    })),
                  ]}
                  value={genderFilter}
                  onChange={(event) => {
                    const value = event.target.value as Gender | "all";
                    setGenderFilter(value);
                    setAppliedGender(value);
                    setPage(1);
                  }}
                />
                <SelectField
                  label="Class"
                  name="class-filter"
                  options={[
                    { value: "", label: "All classes" },
                    ...(classesState.kind === "ready"
                      ? classesState.classes.map((klass) => ({
                          value: klass.id,
                          label: klass.name,
                        }))
                      : []),
                  ]}
                  value={classFilter}
                  onChange={(event) => {
                    setClassFilter(event.target.value);
                    setAppliedClass(event.target.value);
                    setPage(1);
                  }}
                />
                {(appliedSearch ||
                  appliedClass ||
                  appliedStatus !== "all" ||
                  appliedGender !== "all") ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setSearchInput("");
                      setClassFilter("");
                      setStatusFilter("all");
                      setGenderFilter("all");
                      setAppliedSearch("");
                      setAppliedClass("");
                      setAppliedStatus("all");
                      setAppliedGender("all");
                      setPage(1);
                    }}
                  >
                    Clear
                  </Button>
                ) : null}
              </div>
            </CardBody>
            {rowNotice ? (
              <CardBody>
                <Alert variant="success">{rowNotice}</Alert>
              </CardBody>
            ) : null}
            {listState.kind === "error" ? (
              <CardBody>
                <Alert variant="error">{listState.message}</Alert>
              </CardBody>
            ) : listState.kind === "loading" ? (
              <CardBody>
                <p className="muted" role="status">
                  Loading students…
                </p>
              </CardBody>
            ) : listState.learners.length === 0 ? (
              <CardBody>
                <p className="muted">
                  {statusFilter === "inactive"
                    ? "No inactive students."
                    : "No students yet. Register the first one above."}
                </p>
              </CardBody>
            ) : (
              <>
                <ul className="record-list">
                  {listState.learners.map((learner) => {
                    const editing =
                      editor?.learnerId === learner.id ? editor : null;
                    const active = learner.status === "active";
                    const menuItems: ActionMenuItem[] = [
                      ...(canChangePlacement && active
                        ? [
                            {
                              label: "Change class",
                              onSelect: () => openClassChange(learner),
                            },
                          ]
                        : []),
                      ...(canReadHistory
                        ? [
                            {
                              label: "Academic history",
                              onSelect: () => void openHistory(learner),
                            },
                          ]
                        : []),
                      ...(canCorrect
                        ? active
                          ? [
                              {
                                label: "Deactivate",
                                tone: "danger" as const,
                                onSelect: () => setConfirmDeactivate(learner),
                              },
                            ]
                          : [
                              {
                                label: "Reactivate",
                                onSelect: () => void handleSetStatus(learner, "active"),
                              },
                            ]
                        : []),
                    ];

                    return (
                      <li className="record record--row" key={learner.id}>
                        <div className="record__main">
                          <p className="record__title">{fullName(learner)}</p>
                          <p className="record__meta">
                            <span className={`badge badge--${!active ? "inactive" : learner.portalAccessState === "active" ? "active" : "pending"}`}>
                              {!active
                                ? "Inactive"
                                : learner.portalAccessState === "active"
                                  ? "Enrolled"
                                  : "Pending"}
                            </span>
                            <span>{learner.className ?? "No class yet"}</span>
                          </p>
                          {editing && rowError ? (
                            <div className="stack stack--sm">
                              <Alert variant="error">{rowError}</Alert>
                            </div>
                          ) : null}
                        </div>
                        {!editing ? (
                          <div className="record__actions">
                            {canRead ? (
                              <Link
                                href={`/dashboard/learners/profile#${learner.id}`}
                                className="btn btn--secondary btn--sm row-link"
                              >
                                View Profile
                              </Link>
                            ) : null}
                            {menuItems.length > 0 ? (
                              <ActionMenu items={menuItems} />
                            ) : null}
                          </div>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
                {totalPages > 1 ? (
                  <div className="card__footer cluster cluster--end">
                    <span className="muted">
                      Page {listState.page} of {totalPages}
                    </span>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => goToPage(Math.max(1, listState.page - 1))}
                      disabled={listState.page <= 1}
                    >
                      Previous
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() =>
                        goToPage(Math.min(totalPages, listState.page + 1))
                      }
                      disabled={listState.page >= totalPages}
                    >
                      Next
                    </Button>
                  </div>
                ) : null}
              </>
            )}
          </Card>
        )}
        <Modal
          open={Boolean(historyLearner)}
          onClose={() => setHistoryLearnerId(null)}
          title={historyLearner ? `Academic history - ${fullName(historyLearner)}` : "Academic history"}
          size="lg"
        >
          {historyState.kind === "loading" ? (
            <p className="muted" role="status">Loading academic history...</p>
          ) : historyState.kind === "error" ? (
            <Alert variant="error">{historyState.message}</Alert>
          ) : historyState.rows.length === 0 ? (
            <Alert variant="info">
              No recorded marks are available for this learner yet.
            </Alert>
          ) : (
            <ul className="record-list">
              {historyState.rows.map((row) => (
                <li key={row.assessmentId} className="record">
                  <div className="record__main">
                    <p className="record__title">
                      {row.name}
                      {row.subjectName ? ` - ${row.subjectName}` : ""}
                    </p>
                    <p className="record__meta">
                      {row.assessedOn} - {row.className} -{" "}
                      {row.score === null ? "not marked" : `${row.score}/${row.maxScore}`}
                    </p>
                  </div>
                  <div className="record__actions">
                    {row.percentage !== null ? (
                      <span className="badge">{row.percentage}%</span>
                    ) : null}
                    {row.grade ? (
                      <span className="badge badge--active">{row.grade}</span>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Modal>

        {printTarget?.kind === "list" && listState.kind === "ready" ? (
          <LearnerPrintableList
            learners={listState.learners}
            schoolName={schoolName}
          />
        ) : null}
        <ConfirmDialog
          open={confirmDeactivate !== null}
          title="Deactivate student"
          message={
            confirmDeactivate
              ? `Deactivate ${fullName(confirmDeactivate)}? They will no longer appear in routine views.`
              : ""
          }
          confirmLabel="Deactivate"
          tone="danger"
          loading={confirmDeactivate !== null && rowBusyId === confirmDeactivate.id}
          onConfirm={async () => {
            if (!confirmDeactivate) return;
            const changed = await handleSetStatus(confirmDeactivate, "inactive");
            if (changed) setConfirmDeactivate(null);
          }}
          onCancel={() => setConfirmDeactivate(null)}
        />

        <Modal open={editor?.mode === "details"} onClose={closeEditor} title={detailState.kind === "ready" ? `Edit - ${fullName(detailState.detail)}` : "Edit student"} size="lg">
          {detailState.kind === "loading" ? (
            <p className="muted" role="status">Loading student...</p>
          ) : detailState.kind === "error" ? (
            <Alert variant="error">{detailState.message}</Alert>
          ) : detailState.kind === "ready" ? (
            <form className="form-grid" onSubmit={(event) => { event.preventDefault(); void handleSaveDetails(detailState.detail); }} noValidate>
              <TextField label="First name" name="firstName" required value={detailForm.firstName} onChange={(event) => updateDetail("firstName", event.target.value)} />
              <TextField label="Last name" name="lastName" required value={detailForm.lastName} onChange={(event) => updateDetail("lastName", event.target.value)} />
              <SelectField label="Gender" name="gender" required options={GENDER_OPTIONS} value={detailForm.gender} onChange={(event) => updateDetail("gender", event.target.value as Gender | "")} />
              <TextField label="Date of birth" name="dob" type="date" required value={detailForm.dateOfBirth} onChange={(event) => updateDetail("dateOfBirth", event.target.value)} />
              <TextField label="Residential address" name="residentialAddress" required value={detailForm.residentialAddress} onChange={(event) => updateDetail("residentialAddress", event.target.value)} />
              <TextField label="Guardian phone" name="guardianPhone" type="tel" required value={detailForm.guardianPhone} onChange={(event) => updateDetail("guardianPhone", event.target.value)} />
              <TextField label="Guardian email (optional)" name="guardianEmail" type="email" value={detailForm.guardianEmail} onChange={(event) => updateDetail("guardianEmail", event.target.value)} />
              <TextField label="Health / medical status (optional)" name="healthStatus" value={detailForm.healthStatus} onChange={(event) => updateDetail("healthStatus", event.target.value)} />
              {rowError ? <Alert variant="error">{rowError}</Alert> : null}
              <div className="cluster">
                <Button type="submit" size="sm" loading={rowBusyId === detailState.detail.id}>Save changes</Button>
                <Button variant="ghost" size="sm" onClick={closeEditor}>Cancel</Button>
              </div>
            </form>
          ) : null}
        </Modal>

        <Modal open={editor?.mode === "class"} onClose={closeEditor} title="Change class" size="sm">
          {editor?.mode === "class" ? (
            <div className="stack stack--sm">
              <SelectField label="New class" name="class" options={classOptions} value={editClassId} disabled={classesState.kind !== "ready" || noClasses} onChange={(event) => setEditClassId(event.target.value)} />
              <div className="cluster">
                <Button size="sm" loading={rowBusyId === editor.learnerId} disabled={classesState.kind !== "ready" || noClasses} onClick={() => { const learner = listState.kind === "ready" ? listState.learners.find((item) => item.id === editor.learnerId) : undefined; if (learner) void handleSaveClass(learner); }}>
                  Save class
                </Button>
                <Button variant="ghost" size="sm" onClick={closeEditor}>Cancel</Button>
              </div>
            </div>
          ) : null}
        </Modal>

        <Modal open={enrolOpen} onClose={() => setEnrolOpen(false)} title="Add student" description="All fields are required unless marked optional. A username and registration number are generated automatically." size="lg">
          {success ? (
            <Alert variant="success">
              <div className="stack stack--sm">
                <div>
                  {success.completedExisting ? (
                    <>Completed the enrolment for <strong>{success.name}</strong>, placing them in {success.className}. Registration number: <strong>{success.registrationNumber}</strong>. Username: <strong>{success.username}</strong>.</>
                  ) : (
                    <><strong>{success.name}</strong> is enrolled in {success.className}. Registration number: <strong>{success.registrationNumber}</strong>. Username: <strong>{success.username}</strong>.</>
                  )}
                </div>
                <div className="cluster">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    loading={activationBusy}
                    onClick={() => void issueActivation(success.learnerId)}
                  >
                    {activation ? "Reissue activation code" : "Issue activation code"}
                  </Button>
                  {activation ? (
                    <>
                      <strong className="mono">{activation.code}</strong>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => void copyActivation(activation.code)}
                      >
                        {activationCopied ? "Copied" : "Copy code"}
                      </Button>
                    </>
                  ) : null}
                </div>
                {activation ? (
                  <p className="muted" style={{ margin: 0 }}>
                    Expires {formatDateTime(activation.expiresAt)}. Share it with
                    the parent or student.
                  </p>
                ) : null}
                {activationError ? (
                  <p className="field__error" role="alert">
                    {activationError}
                  </p>
                ) : null}
              </div>
            </Alert>
          ) : null}
          {formError ? <Alert variant="error">{formError}</Alert> : null}
          {classesState.kind === "error" ? <Alert variant="error">{classesState.message}</Alert> : null}
          {noClasses ? (
            <Alert variant="info">
              Your school has no active classes yet, so a student cannot be placed. A class must be created before enrolment.
              {canManageClasses ? (<> <Link href="/dashboard/classes">Create a class</Link>.</>) : null}
            </Alert>
          ) : null}
          <form className="form-grid" onSubmit={handleSubmit} noValidate>
            <TextField label="First name" name="firstName" required value={form.firstName} onChange={(event) => update("firstName", event.target.value)} />
            <TextField label="Last name" name="lastName" required value={form.lastName} onChange={(event) => update("lastName", event.target.value)} />
            <SelectField label="Gender" name="gender" required options={GENDER_OPTIONS} value={form.gender} onChange={(event) => update("gender", event.target.value as Gender | "")} />
            <TextField label="Date of birth" name="dateOfBirth" type="date" required value={form.dateOfBirth} onChange={(event) => update("dateOfBirth", event.target.value)} />
            <SelectField label="Class" name="class" required options={classOptions} value={form.classId} disabled={classesState.kind !== "ready" || noClasses} onChange={(event) => update("classId", event.target.value)} />
            <TextField label="Residential address" name="residentialAddress" required value={form.residentialAddress} onChange={(event) => update("residentialAddress", event.target.value)} />
            <TextField label="Guardian phone" name="guardianPhone" type="tel" required value={form.guardianPhone} onChange={(event) => update("guardianPhone", event.target.value)} />
            <TextField label="Guardian email (optional)" name="guardianEmail" type="email" value={form.guardianEmail} onChange={(event) => update("guardianEmail", event.target.value)} />
            <TextField label="Medical/health information (optional)" name="healthStatus" value={form.healthStatus} onChange={(event) => update("healthStatus", event.target.value)} />
            <div className="form-grid__actions">
              <Button type="submit" loading={submitting} disabled={classesState.kind !== "ready" || noClasses}>
                {submitting ? "Registering..." : "Register student"}
              </Button>
            </div>
          </form>
        </Modal>

        <Modal
          open={importOpen}
          onClose={() => setImportOpen(false)}
          title="Import students"
          description="Upload a class list. Registration numbers are generated by the system."
          size="lg"
        >
          <div className="stack stack--sm">
            <p className="muted">
              Download the template, fill one row per student, save it as CSV,
              then choose the file here.
            </p>
            <div className="cluster">
              <a
                className="btn btn--secondary btn--sm"
                href="/api/staff/import/learners/template"
              >
                Download template
              </a>
            </div>
            <ul className="policy__list">
              <li>Gender must be male, female or other.</li>
              <li>Date of birth uses YYYY-MM-DD (for example 2016-05-04).</li>
              <li>Class name must match one of your active classes exactly.</li>
              <li>
                Registration numbers are created automatically - do not type
                them.
              </li>
              <li>Guardian email may be left blank.</li>
            </ul>
            <label className="field">
              <span className="field__label">CSV file</span>
              <input
                className="field__input"
                type="file"
                accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                onChange={(event) => void handleImportFile(event)}
              />
              {importFileName ? (
                <span className="field__hint">{importFileName}</span>
              ) : null}
            </label>
            {importError ? <Alert variant="error">{importError}</Alert> : null}
            <div className="cluster">
              <Button
                type="button"
                loading={importBusy}
                disabled={!importPayload}
                onClick={() => void runImport()}
              >
                Import students
              </Button>
            </div>

            {importOutcome ? (
              <div className="stack stack--sm">
                <Alert
                  variant={importOutcome.failed > 0 ? "warning" : "success"}
                >
                  Imported {importOutcome.created} student(s).
                  {importOutcome.failed > 0
                    ? ` ${importOutcome.failed} failed.`
                    : ""}
                </Alert>
                {importOutcome.issues.length > 0 ? (
                  <ul className="policy__list">
                    {importOutcome.issues.map((issue) => (
                      <li key={`issue-${issue.row}`}>
                        Line {issue.row}: {issue.message}
                      </li>
                    ))}
                  </ul>
                ) : null}
                {importOutcome.results.filter((row) => !row.created).length >
                0 ? (
                  <ul className="policy__list">
                    {importOutcome.results
                      .filter((row) => !row.created)
                      .map((row) => (
                        <li key={`failed-${row.row}`}>
                          Line {row.row} ({row.firstName} {row.lastName}):{" "}
                          {row.message ?? "Could not be imported."}
                        </li>
                      ))}
                  </ul>
                ) : null}
                {codesBusy ? (
                  <p className="muted" role="status">
                    Creating activation codes…
                  </p>
                ) : null}
                {activationCodes.length > 0 ? (
                  <div className="stack stack--sm">
                    <p className="field__label" style={{ margin: 0 }}>
                      Activation codes - shown once, save or copy them now
                    </p>
                    <div className="table-wrap">
                      <table className="data-table">
                        <thead>
                          <tr>
                            <th>Student</th>
                            <th>Activation code</th>
                          </tr>
                        </thead>
                        <tbody>
                          {activationCodes.map((entry) => (
                            <tr key={`${entry.name}-${entry.code}`}>
                              <td>{entry.name}</td>
                              <td className="mono">{entry.code}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <div className="cluster">
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() =>
                          downloadTextFile(
                            "activation-codes.txt",
                            `${activationCodes
                              .map((entry) => `${entry.name}: ${entry.code}`)
                              .join("\n")}\n`,
                          )
                        }
                      >
                        Download codes
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => void copyAllCodes()}
                      >
                        {codesCopied ? "Copied" : "Copy all"}
                      </Button>
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        </Modal>
    </div>
  );
}