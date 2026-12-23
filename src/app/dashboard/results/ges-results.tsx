"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { SelectField, TextField } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { TerminalReportCard } from "@/components/reports/TerminalReportCard";
import type { TermReport } from "@/lib/server/term-report";
import type {
  GesClassOption,
  GesLearnerResult,
  GesSheet,
  GesTermOption,
} from "@/lib/academics/ges-types";
import { utcToday } from "@/lib/dates";
import {
  calculateGesResult,
  GES_CLASS_SCORE_MAX,
  GES_EXAM_SCORE_MAX,
  formatGesPosition,
} from "@/lib/school/ges-calculator";
import {
  isHeading,
  resolveSubjectsForClass,
} from "@/lib/school/subjects";
import type { GesRubric } from "@/lib/academics/ges-types";
import type { ReportCardSignOffSnapshot } from "@/lib/administration/types";
import { readSignOffSnapshot } from "@/lib/reports/sign-off";
import { PromotionPreviewModal } from "./promotion-preview-modal";

const NETWORK_MESSAGE =
  "We could not reach the server. Check your connection and try again.";

interface ApiFailure {
  readonly ok: false;
  readonly error: string;
}

type OptionsPayload = {
  readonly ok: true;
  readonly classes: readonly GesClassOption[];
  readonly terms: readonly GesTermOption[];
  readonly sheet: GesSheet | null;
};

type SavePayload = {
  readonly ok: true;
  readonly sheet: GesSheet;
};

type ScoreDraft = Record<
  string,
  { readonly classScore: string; readonly examScore: string }
>;

function defaultTermId(terms: readonly GesTermOption[]): string {
  const today = utcToday();
  const current = terms.find(
    (term) =>
      term.isCurrent && term.startsOn <= today && term.endsOn >= today,
  );
  return current?.id ?? terms.find((term) => term.isCurrent)?.id ?? terms[0]?.id ?? "";
}

async function readResponse<T>(
  response: Response,
): Promise<T | ApiFailure> {
  const payload = (await response.json().catch(() => ({}))) as
    | T
    | { readonly ok?: boolean; readonly error?: string };
  if (!response.ok || (payload as { ok?: boolean }).ok !== true) {
    return {
      ok: false,
      error:
        (payload as { error?: string }).error ??
        "The data could not be loaded.",
    };
  }
  return payload as T;
}

async function loadOptions(
  mode: "ges_standard" | "custom",
  classId: string,
  termId: string,
): Promise<OptionsPayload | ApiFailure> {
  const params = new URLSearchParams();
  if (classId) params.set("classId", classId);
  if (termId) params.set("termId", termId);
  const endpoint = mode === "custom" ? "/api/staff/results/custom" : "/api/staff/results/ges";

  let response: Response;
  try {
    response = await fetch(
      `${endpoint}${params.size > 0 ? `?${params.toString()}` : ""}`,
      { headers: { Accept: "application/json" } },
    );
  } catch {
    return { ok: false, error: NETWORK_MESSAGE };
  }
  return readResponse<OptionsPayload>(response);
}

async function saveScores(
  mode: "ges_standard" | "custom",
  body: unknown,
): Promise<SavePayload | ApiFailure> {
  let response: Response;
  try {
    response = await fetch(
      mode === "custom" ? "/api/staff/results/custom" : "/api/staff/results/ges",
      {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    return { ok: false, error: NETWORK_MESSAGE };
  }
  return readResponse<SavePayload>(response);
}

function readComponent(
  raw: string,
  max: number,
): { readonly value: number | null; readonly error: string | null } {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return { value: null, error: null };
  }
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > max) {
    return { value: null, error: `0–${max}` };
  }
  return { value: parsed, error: null };
}

/**
 * Keeps a typed score inside 0..max. The browser still allows a number typed
 * past the maximum, so the change is clamped before it reaches the draft.
 */
function clampComponent(raw: string, max: number): string {
  if (raw.trim().length === 0) return "";
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return "";
  if (parsed < 0) return "0";
  if (parsed > max) return String(max);
  return raw;
}

function draftFor(learner: GesLearnerResult): ScoreDraft {
  const draft: ScoreDraft = {};
  for (const subject of learner.subjects) {
    draft[subject.subjectName] = {
      classScore:
        subject.classScore === null ? "" : String(subject.classScore),
      examScore: subject.examScore === null ? "" : String(subject.examScore),
    };
  }
  return draft;
}

async function saveReportDetails(body: unknown): Promise<{ ok: true } | ApiFailure> {
  let response: Response;
  try {
    response = await fetch("/api/staff/results/ges/report", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    return { ok: false, error: NETWORK_MESSAGE };
  }
  const payload = (await response.json().catch(() => ({}))) as {
    readonly ok?: boolean;
    readonly error?: string;
  };
  if (!response.ok || payload.ok !== true) {
    return {
      ok: false,
      error:
        typeof payload.error === "string"
          ? payload.error
          : "The report details could not be saved.",
    };
  }
  return { ok: true };
}

export function GesResults({
  assessmentMode,
  schoolName,
  canReadAssessments,
  canReadReport = false,
  canExportReport = false,
  canApplyPromotions = false,
  initialClassId,
  initialTermId,
  initialLearnerId,
}: {
  readonly assessmentMode: "ges_standard" | "custom";
  readonly schoolName: string | null;
  readonly canReadAssessments: boolean;
  readonly canReadReport?: boolean;
  readonly canExportReport?: boolean;
  readonly canApplyPromotions?: boolean;
  /** Deep link from the dashboard's assessment card. */
  readonly initialClassId?: string;
  readonly initialTermId?: string;
  readonly initialLearnerId?: string;
}) {
  const isCustom = assessmentMode === "custom";
  const [classes, setClasses] = useState<readonly GesClassOption[]>([]);
  const [terms, setTerms] = useState<readonly GesTermOption[]>([]);
  const [classId, setClassId] = useState(initialClassId ?? "");
  const [termId, setTermId] = useState(initialTermId ?? "");
  const [sheet, setSheet] = useState<GesSheet | null>(null);

  const [loading, setLoading] = useState(canReadAssessments);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [selectedLearnerId, setSelectedLearnerId] = useState(
    initialLearnerId ?? "",
  );
  const [reportLearnerId, setReportLearnerId] = useState("");
  const [reportSignOff, setReportSignOff] =
    useState<ReportCardSignOffSnapshot | null>(null);
  const [reportDetails, setReportDetails] = useState({
    conduct: "",
    attitude: "",
    interest: "",
    teacherRemarks: "",
    promotionDecision: "",
    nextTermBegins: "",
    attendancePresent: "",
    attendanceTotal: "",
    feeArrears: "",
    nextTermFee: "",
    totalBalance: "",
  });
  const [reportDetailsSaving, setReportDetailsSaving] = useState(false);
  const [reportDetailsError, setReportDetailsError] = useState<string | null>(null);
  const [reportDetailsNotice, setReportDetailsNotice] = useState<string | null>(null);
  const [reportCards, setReportCards] = useState<Array<Record<string, unknown>>>([]);
  const [rcLoading, setRcLoading] = useState(false);
  const [promotionOpen, setPromotionOpen] = useState(false);
  const [rcClassId, setRcClassId] = useState("");
  const [rcTermId, setRcTermId] = useState("");
  const [rcStatus, setRcStatus] = useState("");
  const [rcSearch, setRcSearch] = useState("");
  const [rcViewLearnerId, setRcViewLearnerId] = useState("");
  const [rcViewTermId, setRcViewTermId] = useState("");
  const [rcReport, setRcReport] = useState<TermReport | null>(null);
  const [draft, setDraft] = useState<ScoreDraft>({});
  const [rubricDraft, setRubricDraft] = useState<Record<string, GesRubric | null>>({});
  const [draftError, setDraftError] = useState<string | null>(null);

  const initialisedTerm = useRef(Boolean(initialTermId));

  const loadReportCards = useCallback(async () => {
    if (!canReadReport) return;
    setRcLoading(true);
    try {
      const params = new URLSearchParams();
      if (rcClassId) params.set("classId", rcClassId);
      if (rcTermId) params.set("termId", rcTermId);
      if (rcStatus) params.set("status", rcStatus);
      if (rcSearch) params.set("search", rcSearch);
      const response = await fetch(`/api/staff/reports/cards?${params.toString()}`, {
        headers: { Accept: "application/json" },
      });
      const payload = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        reportCards?: Array<Record<string, unknown>>;
      };
      if (response.ok && payload.ok && payload.reportCards) {
        setReportCards(payload.reportCards);
      } else {
        setReportCards([]);
      }
    } catch {
      setReportCards([]);
    } finally {
      setRcLoading(false);
    }
  }, [canReadReport, rcClassId, rcTermId, rcStatus, rcSearch]);

  useEffect(() => {
    if (!canReadReport) return;
    void (async () => {
      await loadReportCards();
    })();
  }, [canReadReport, loadReportCards]);

  useEffect(() => {
    if (!rcViewLearnerId || !rcViewTermId) {
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const response = await fetch("/api/staff/reports/card", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ learnerId: rcViewLearnerId, termId: rcViewTermId }),
        });
        const payload = (await response.json().catch(() => ({}))) as {
          ok?: boolean;
          report?: TermReport;
        };
        if (!cancelled && response.ok && payload.ok && payload.report) {
          setRcReport(payload.report);
        }
      } catch {
        // ignore
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [rcViewLearnerId, rcViewTermId]);

  const load = useCallback(async () => {
    if (!canReadAssessments) {
      return;
    }
    const result = await loadOptions(assessmentMode, classId, termId);
    setLoading(false);

    if (!result.ok) {
      setError(result.error);
      return;
    }

    setClasses(result.classes);
    setTerms(result.terms);
    setSheet(result.sheet);

    if (!initialisedTerm.current && result.terms.length > 0) {
      initialisedTerm.current = true;
      setTermId(defaultTermId(result.terms));
    }
  }, [assessmentMode, canReadAssessments, classId, termId]);

  useEffect(() => {
    void (async () => {
      await load();
    })();
  }, [load]);

  const selectedLearner = useMemo(
    () =>
      sheet?.learners.find((entry) => entry.learnerId === selectedLearnerId) ??
      null,
    [sheet, selectedLearnerId],
  );
  const reportLearner = useMemo(
    () =>
      sheet?.learners.find((entry) => entry.learnerId === reportLearnerId) ??
      null,
    [sheet, reportLearnerId],
  );

  useEffect(() => {
    let cancelled = false;
    if (!reportLearnerId) {
      return () => {
        cancelled = true;
      };
    }
    void (async () => {
      try {
        const response = await fetch("/api/staff/reports/confirm", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ learnerId: reportLearnerId }),
        });
        const payload = (await response.json().catch(() => ({}))) as Record<
          string,
          unknown
        >;
        if (cancelled || !response.ok || payload["ok"] !== true) {
          return;
        }
        setReportSignOff(readSignOffSnapshot(payload["reportCard"]));
      } catch {
        if (!cancelled) {
          setReportSignOff(null);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [reportLearnerId]);

  useEffect(() => {
    let cancelled = false;
    if (!reportLearnerId || !termId) {
      return () => {
        cancelled = true;
      };
    }
    (async () => {
      try {
        const response = await fetch(
          `/api/staff/results/ges/report?learnerId=${encodeURIComponent(
            reportLearnerId,
          )}&termId=${encodeURIComponent(termId)}`,
          { headers: { Accept: "application/json" } },
        );
        const payload = (await response.json().catch(() => ({}))) as {
          ok?: boolean;
          details?: {
            conduct?: string | null;
            attitude?: string | null;
            interest?: string | null;
            teacher_remarks?: string | null;
            promotion_decision?: string | null;
            next_term_begins?: string | null;
            attendance_present_override?: number | null;
            attendance_total_override?: number | null;
            fee_arrears?: number | null;
            next_term_fee?: number | null;
            total_balance?: number | null;
          } | null;
        };
        if (cancelled || !response.ok || payload.ok !== true) return;
        const d = payload.details;
        setReportDetails({
          conduct: d?.conduct ?? "",
          attitude: d?.attitude ?? "",
          interest: d?.interest ?? "",
          teacherRemarks: d?.teacher_remarks ?? "",
          promotionDecision: d?.promotion_decision ?? "",
          nextTermBegins: d?.next_term_begins ?? "",
          attendancePresent:
            d?.attendance_present_override === null ||
            d?.attendance_present_override === undefined
              ? ""
              : String(d.attendance_present_override),
          attendanceTotal:
            d?.attendance_total_override === null ||
            d?.attendance_total_override === undefined
              ? ""
              : String(d.attendance_total_override),
          feeArrears:
            d?.fee_arrears === null || d?.fee_arrears === undefined
              ? ""
              : String(d.fee_arrears),
          nextTermFee:
            d?.next_term_fee === null || d?.next_term_fee === undefined
              ? ""
              : String(d.next_term_fee),
          totalBalance:
            d?.total_balance === null || d?.total_balance === undefined
              ? ""
              : String(d.total_balance),
        });
      } catch {
        // Leave defaults.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [reportLearnerId, termId]);

  const visibleLearners = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!sheet || query.length === 0) {
      return sheet?.learners ?? [];
    }
    return sheet.learners.filter(
      (learner) =>
        learner.fullName.toLowerCase().includes(query) ||
        learner.registrationNumber.toLowerCase().includes(query),
    );
  }, [sheet, search]);

  function chooseClass(value: string) {
    setClassId(value);
    setSelectedLearnerId("");
    setReportLearnerId("");
    setReportSignOff(null);
    setSheet(null);
    setDraft({});
    setRubricDraft({});
    setDraftError(null);
    setNotice(null);
    setLoading(true);
  }

  function chooseTerm(value: string) {
    setTermId(value);
    setSelectedLearnerId("");
    setReportLearnerId("");
    setReportSignOff(null);
    setSheet(null);
    setDraft({});
    setRubricDraft({});
    setDraftError(null);
    setNotice(null);
    setLoading(true);
  }

  function updateDraft(
    subjectName: string,
    component: "classScore" | "examScore",
    value: string,
  ) {
    setDraft((current) => ({
      ...current,
      [subjectName]: {
        classScore: current[subjectName]?.classScore ?? "",
        examScore: current[subjectName]?.examScore ?? "",
        [component]: value,
      },
    }));
  }

  function openLearner(learnerId: string) {
    const learner =
      sheet?.learners.find((entry) => entry.learnerId === learnerId) ?? null;
    setSelectedLearnerId(learnerId);
    setDraft(learner ? draftFor(learner) : {});
    const nextRubric: Record<string, GesRubric | null> = {};
    if (learner) {
      for (const subject of learner.subjects) {
        nextRubric[subject.subjectName] = subject.rubric;
      }
    }
    setRubricDraft(nextRubric);
    setReportLearnerId("");
    setReportSignOff(null);
    setDraftError(null);
    setNotice(null);
  }

  function openReport(learnerId: string) {
    setSelectedLearnerId("");
    setReportLearnerId(learnerId);
    setReportSignOff(null);
    setReportDetailsError(null);
    setReportDetailsNotice(null);
    setNotice(null);
  }

  async function saveSelectedLearner() {
    if (!sheet || !selectedLearner) {
      return;
    }

    const scores = selectedLearner.subjects.map((subject) => {
      const entry = draft[subject.subjectName] ?? {
        classScore: "",
        examScore: "",
      };
      const classResult = readComponent(
        entry.classScore,
        GES_CLASS_SCORE_MAX,
      );
      const examResult = readComponent(entry.examScore, GES_EXAM_SCORE_MAX);
      return {
        subjectName: subject.subjectName,
        classScore: classResult.value,
        examScore: examResult.value,
        error: classResult.error ?? examResult.error,
      };
    });

    const invalid = scores.find((score) => score.error !== null);
    if (invalid) {
      setDraftError(
        isCustom
          ? `Check the ${invalid.subjectName} score. It must be between 0 and its component maximum.`
          : `Check the ${invalid.subjectName} score. Class and exam scores must be between 0 and 50.`,
      );
      return;
    }

    setSaving(true);
    setDraftError(null);
    setError(null);
    setNotice(null);

    const result = await saveScores(assessmentMode, {
      classId: sheet.classId,
      termId: sheet.termId,
      learnerId: selectedLearner.learnerId,
      scores: scores.map((score) => ({
        subjectName: score.subjectName,
        classScore: score.classScore,
        examScore: score.examScore,
      })),
    });
    setSaving(false);

    if (!result.ok) {
      setError(result.error);
      return;
    }

    setSheet(result.sheet);
    const updated =
      result.sheet.learners.find(
        (entry) => entry.learnerId === selectedLearner.learnerId,
      ) ?? null;
    setDraft(updated ? draftFor(updated) : {});
    setRubricDraft({});
    setNotice(`Saved ${selectedLearner.fullName}'s subject scores.`);
  }

  async function saveEarlyYearsLearner() {
    if (!sheet || !selectedLearner) {
      return;
    }

    setSaving(true);
    setDraftError(null);
    setError(null);
    setNotice(null);

    const result = await saveScores(assessmentMode, {
      classId: sheet.classId,
      termId: sheet.termId,
      learnerId: selectedLearner.learnerId,
      scores: sheet.subjects.map((subjectName) => ({
        subjectName,
        classScore: null,
        examScore: null,
        rubric: rubricDraft[subjectName] ?? null,
      })),
    });
    setSaving(false);

    if (!result.ok) {
      setError(result.error);
      return;
    }

    setSheet(result.sheet);
    const updated =
      result.sheet.learners.find(
        (entry) => entry.learnerId === selectedLearner.learnerId,
      ) ?? null;
    const nextRubric: Record<string, GesRubric | null> = {};
    if (updated) {
      for (const subject of updated.subjects) {
        nextRubric[subject.subjectName] = subject.rubric;
      }
    }
    setRubricDraft(nextRubric);
    setNotice(`Saved ${selectedLearner.fullName}'s qualitative ratings.`);
  }

  const activeClasses = classes.filter((klass) => klass.isActive);
  const reportSubjects = reportLearner
    ? reportLearner.subjects.map((subject) => ({
        name: subject.subjectName,
        classScore: subject.classScore,
        examScore: subject.examScore,
        totalScore: subject.totalScore,
        position: subject.position,
        remarks: subject.proficiency,
        grade: subject.grade,
        rubric: subject.rubric,
      }))
    : [];

  return (
    <div className="dashboard-shell stack">
      <div className="stack stack--sm">
        <h1>GES terminal results</h1>
        <p className="muted">
          Class score out of 50 and an exam score out of 50. The total, grade,
          proficiency remark and class positions are calculated from the saved
          marks. Only the classes you are assigned to appear here.
        </p>
      </div>

      {!canReadAssessments ? (
        <Alert variant="warning">
          You do not have permission to view assessment results.
        </Alert>
      ) : null}

      {error ? <Alert variant="error">{error}</Alert> : null}
      {notice ? <Alert variant="success">{notice}</Alert> : null}

      {/* Excel-grid & alignment styles for terminal report cards inside this view */}
      <style>{`
        .ges-report-sheet table {
          width: 100%;
          border-collapse: collapse;
          table-layout: fixed;
          font-variant-numeric: tabular-nums;
        }
        .ges-report-sheet th,
        .ges-report-sheet td {
          border: 1px solid currentColor;
          padding: 0.4rem 0.5rem;
          vertical-align: middle;
          overflow-wrap: anywhere;
        }
        .ges-report-sheet th:first-child,
        .ges-report-sheet td:first-child {
          text-align: left;
          width: 22%;
        }
        .ges-report-sheet th:not(:first-child):not(:last-child),
        .ges-report-sheet td:not(:first-child):not(:last-child) {
          text-align: center;
          width: 11%;
        }
        .ges-report-sheet th:last-child,
        .ges-report-sheet td:last-child {
          text-align: center;
          width: 23%;
          white-space: nowrap;
        }
        .ges-bills-table {
          width: 100%;
          border-collapse: collapse;
          table-layout: fixed;
        }
        .ges-bills-table th,
        .ges-bills-table td {
          border: 1px solid currentColor;
          padding: 0.4rem 0.6rem;
          vertical-align: middle;
        }
        .ges-bills-table th:first-child,
        .ges-bills-table td:first-child {
          text-align: left;
          width: 65%;
        }
        .ges-bills-table th:last-child,
        .ges-bills-table td:last-child {
          text-align: center;
          width: 35%;
        }
      `}</style>

      {/* Compact single-row controls: Class, Term, and Find a learner */}
      <Card>
        <CardBody>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
              gap: "0.75rem",
              alignItems: "end",
            }}
          >
            <SelectField
              label="Class"
              required
              value={classId}
              onChange={(event) => chooseClass(event.target.value)}
              options={[
                { value: "", label: "Choose a class" },
                ...activeClasses.map((klass) => ({
                  value: klass.id,
                  label: klass.name,
                })),
              ]}
            />
            <SelectField
              label="Term"
              required
              value={termId || sheet?.termId || ""}
              onChange={(event) => chooseTerm(event.target.value)}
              options={[
                { value: "", label: "Choose a term" },
                ...terms.map((term) => ({
                  value: term.id,
                  label: `${term.academicYearName} — ${term.name}`,
                })),
              ]}
              disabled={terms.length === 0}
            />
            <TextField
              label="Find a learner"
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Name or reg. no."
            />
          </div>
          {terms.length === 0 ? (
            <p className="muted" style={{ marginTop: "0.75rem" }}>
              No academic terms are configured. An administrator must set up the
              academic year and its terms before GES results can be recorded.
            </p>
          ) : null}
        </CardBody>
      </Card>

      {loading ? (
        <p className="muted" role="status">
          Loading the GES sheet…
        </p>
      ) : null}

      {!loading && classId && terms.length > 0 && sheet === null ? (
        <Alert variant="info">
          Choose a term to load this class&rsquo;s terminal sheet.
        </Alert>
      ) : null}

      {sheet?.earlyYears ? (
        <Alert variant="info">
          {sheet.className} is an early-years class. Crèche, Nursery and
          Kindergarten use developmental rubrics (VG/G/NH), not the Basic 1 to 9
          50 + 50 numeric sheet, so a numeric terminal report is not available
          here.
        </Alert>
      ) : null}

      {sheet && !sheet.earlyYears ? (
        <Card>
          <CardHeader
            title={`${sheet.className} — ${sheet.termName}`}
            description={`${sheet.academicYearName}. ${sheet.learners.length} learner${sheet.learners.length === 1 ? "" : "s"}; ${sheet.subjects.length} official subjects.${
              !sheet.isEditable
                ? " Read-only: recording GES marks requires both result.record and assessment.manage."
                : ""
            }`}
          />
          <ul className="record-list">
            {visibleLearners.length === 0 ? (
              <li className="record">
                <div className="record__main">
                  <p className="record__title">No learners match.</p>
                </div>
              </li>
            ) : (
              visibleLearners.map((learner) => (
                <li className="record" key={learner.learnerId}>
                  <div className="record__main">
                    <p className="record__title">{learner.fullName}</p>
                    <p className="record__meta">
                      <span>{learner.registrationNumber}</span>
                      <span>
                        Total:{" "}
                        {learner.totalScore === null
                          ? "–"
                          : learner.totalScore.toFixed(1)}
                      </span>
                      <span>Position: {formatGesPosition(learner.position)}</span>
                      <span>
                        {learner.markedSubjects}/{learner.subjects.length}{" "}
                        subjects marked
                      </span>
                      {learner.isComplete ? (
                        <span className="badge badge--accepted">Complete</span>
                      ) : (
                        <span className="badge badge--pending">In progress</span>
                      )}
                    </p>
                  </div>
                  <div className="record__actions">
                    <Button
                      size="sm"
                      variant={
                        selectedLearnerId === learner.learnerId
                          ? "primary"
                          : "secondary"
                      }
                      onClick={() => openLearner(learner.learnerId)}
                    >
                      Enter scores
                    </Button>
                    {!sheet.earlyYears ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => openReport(learner.learnerId)}
                      >
                        Report card
                      </Button>
                    ) : null}
                  </div>
                </li>
              ))
            )}
          </ul>
        </Card>
      ) : null}

      {/* One-student-at-a-time modal: Score entry (Basic 50/50) — Grade column removed */}
      <Modal
        open={Boolean(selectedLearner && sheet && !sheet.earlyYears)}
        onClose={() => {
          setSelectedLearnerId("");
          setDraft({});
          setDraftError(null);
        }}
        title={
          selectedLearner
            ? `Subject scores — ${selectedLearner.fullName}`
            : "Subject scores"
        }
        description={
          selectedLearner
            ? `${selectedLearner.registrationNumber}. Enter the class score out of 50 and the exam score out of 50.`
            : undefined
        }
        size="lg"
      >
        {selectedLearner && sheet ? (
          <div className="stack stack--sm">
            {draftError ? <Alert variant="error">{draftError}</Alert> : null}
            <div className="ges-score-table-wrap">
              <table className="ges-score-table">
                <thead>
                  <tr>
                    <th scope="col">Subject</th>
                    <th scope="col">Class / {GES_CLASS_SCORE_MAX}</th>
                    <th scope="col">Exam / {GES_EXAM_SCORE_MAX}</th>
                    <th scope="col">Total / 100</th>
                    <th scope="col">Proficiency</th>
                    <th scope="col">Position</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedLearner.subjects.map((subject) => {
                    const entry = draft[subject.subjectName] ?? {
                      classScore: "",
                      examScore: "",
                    };
                    const maxScore =
                      sheet.scoreMaxima?.[subject.subjectName] ??
                      GES_CLASS_SCORE_MAX;
                    const classResult = readComponent(entry.classScore, maxScore);
                    const examResult = readComponent(
                      entry.examScore,
                      GES_EXAM_SCORE_MAX,
                    );
                    const weightMatch = subject.subjectName.match(
                      /(\d+(?:\.\d+)?)%\s*$/,
                    );
                    const weight = weightMatch ? Number(weightMatch[1]) : 0;
                    const contribution =
                      classResult.value === null
                        ? null
                        : Math.round(
                            ((classResult.value ?? 0) / maxScore) * weight * 10,
                          ) / 10;
                    const calculated = isCustom
                      ? {
                          totalScore: contribution,
                          grade: subject.grade,
                          proficiency: null,
                          remark: null,
                        }
                      : calculateGesResult(
                          classResult.value,
                          examResult.value,
                        );
                    return (
                      <tr key={subject.subjectName}>
                        <th scope="row">{subject.subjectName}</th>
                        <td>
                          <input
                            className="field__input ges-score-input"
                            type="number"
                            inputMode="decimal"
                            min={0}
                            max={maxScore}
                            step="0.01"
                            placeholder={`0–${maxScore}`}
                            value={entry.classScore}
                            onChange={(event) =>
                              updateDraft(
                                subject.subjectName,
                                "classScore",
                                clampComponent(event.target.value, maxScore),
                              )
                            }
                            aria-label={`${subject.subjectName} class score`}
                            aria-invalid={classResult.error ? true : undefined}
                            disabled={!sheet.isEditable || saving}
                          />
                          {classResult.error ? (
                            <span className="field__error">
                              {classResult.error}
                            </span>
                          ) : null}
                        </td>
                        {isCustom ? null : (
                          <td>
                            <input
                              className="field__input ges-score-input"
                              type="number"
                              inputMode="decimal"
                              min={0}
                              max={GES_EXAM_SCORE_MAX}
                              step="0.01"
                              placeholder={`0–${GES_EXAM_SCORE_MAX}`}
                              value={entry.examScore}
                              onChange={(event) =>
                                updateDraft(
                                  subject.subjectName,
                                  "examScore",
                                  clampComponent(
                                    event.target.value,
                                    GES_EXAM_SCORE_MAX,
                                  ),
                                )
                              }
                              aria-label={`${subject.subjectName} exam score`}
                              aria-invalid={examResult.error ? true : undefined}
                              disabled={!sheet.isEditable || saving}
                            />
                            {examResult.error ? (
                              <span className="field__error">
                                {examResult.error}
                              </span>
                            ) : null}
                          </td>
                        )}
                        <td>{calculated.totalScore ?? "–"}</td>
                        {isCustom ? null : (
                          <td>{calculated.proficiency ?? "–"}</td>
                        )}
                        <td>{formatGesPosition(subject.position)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="cluster" style={{ justifyContent: "space-between" }}>
              <div className="cluster">
                <Button
                  onClick={() => void saveSelectedLearner()}
                  loading={saving}
                  disabled={!sheet.isEditable}
                >
                  Save learner scores
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setSelectedLearnerId("");
                    setDraft({});
                    setDraftError(null);
                  }}
                >
                  Close
                </Button>
              </div>
              <span className="muted">
                Position updates after saving, when the whole class is
                re-ranked.
              </span>
            </div>
          </div>
        ) : null}
      </Modal>

      {/* One-student-at-a-time modal: Early-years qualitative ratings */}
      <Modal
        open={Boolean(selectedLearner && sheet && sheet.earlyYears)}
        onClose={() => {
          setSelectedLearnerId("");
          setRubricDraft({});
          setDraftError(null);
        }}
        title={
          selectedLearner
            ? `Qualitative ratings - ${selectedLearner.fullName}`
            : "Qualitative ratings"
        }
        description={
          selectedLearner
            ? `${selectedLearner.registrationNumber}. Use VG (Very Good), G (Good), or NH (Needs Help) for each learning area.`
            : undefined
        }
        size="lg"
      >
        {selectedLearner && sheet ? (
          <div className="stack stack--sm">
            {draftError ? <Alert variant="error">{draftError}</Alert> : null}
            <div className="ges-rubric-list">
              {resolveSubjectsForClass({
                gesLevel: sheet.gesLevel,
                name: sheet.className,
              }).map((entry, index) => {
                if (isHeading(entry)) {
                  return (
                    <div
                      key={`heading-${entry.name}-${index}`}
                      className="ges-rubric-heading"
                    >
                      {entry.name}
                    </div>
                  );
                }
                return (
                  <div key={entry.name} className="ges-rubric-row">
                    <span className="ges-rubric-subject">{entry.name}</span>
                    <div className="ges-rubric-options">
                      {(["VG", "G", "NH"] as const).map((option) => (
                        <label key={option} className="ges-rubric-option">
                          <input
                            type="radio"
                            name={`rubric-${entry.name}`}
                            value={option}
                            checked={rubricDraft[entry.name] === option}
                            onChange={() =>
                              setRubricDraft((current) => ({
                                ...current,
                                [entry.name]: option,
                              }))
                            }
                            disabled={!sheet.isEditable || saving}
                          />
                          <span>{option}</span>
                        </label>
                      ))}
                      <button
                        type="button"
                        className="btn btn--ghost btn--sm"
                        onClick={() =>
                          setRubricDraft((current) => ({
                            ...current,
                            [entry.name]: null,
                          }))
                        }
                        disabled={!sheet.isEditable || saving}
                      >
                        Clear
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="cluster">
              <Button
                onClick={() => void saveEarlyYearsLearner()}
                loading={saving}
                disabled={!sheet.isEditable}
              >
                Save qualitative ratings
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setSelectedLearnerId("");
                  setRubricDraft({});
                  setDraftError(null);
                }}
              >
                Close
              </Button>
            </div>
          </div>
        ) : null}
      </Modal>

      {/* One-student-at-a-time modal: Report details + Terminal report card */}
      <Modal
        open={Boolean(reportLearner && sheet && !sheet.earlyYears)}
        onClose={() => setReportLearnerId("")}
        title={
          reportLearner
            ? `Report card — ${reportLearner.fullName}`
            : "Report card"
        }
        description="Edit report details and preview or print the official GES terminal report sheet."
        size="lg"
      >
        {reportLearner && sheet ? (
          <div className="stack stack--md">
            <Card>
              <CardHeader
                title="Report details"
                description="Conduct, attendance, remarks and promotion for this learner."
              />
              <CardBody className="stack stack--sm">
                {reportDetailsError ? (
                  <Alert variant="error">{reportDetailsError}</Alert>
                ) : null}
                {reportDetailsNotice ? (
                  <Alert variant="success">{reportDetailsNotice}</Alert>
                ) : null}
                <div className="form-grid">
                  <TextField
                    label="Conduct"
                    value={reportDetails.conduct}
                    onChange={(e) =>
                      setReportDetails((p) => ({ ...p, conduct: e.target.value }))
                    }
                  />
                  <TextField
                    label="Attitude"
                    value={reportDetails.attitude}
                    onChange={(e) =>
                      setReportDetails((p) => ({
                        ...p,
                        attitude: e.target.value,
                      }))
                    }
                  />
                  <TextField
                    label="Interest"
                    value={reportDetails.interest}
                    onChange={(e) =>
                      setReportDetails((p) => ({
                        ...p,
                        interest: e.target.value,
                      }))
                    }
                  />
                  <TextField
                    label="Class teacher remarks"
                    value={reportDetails.teacherRemarks}
                    onChange={(e) =>
                      setReportDetails((p) => ({
                        ...p,
                        teacherRemarks: e.target.value,
                      }))
                    }
                  />
                  <select
                    value={reportDetails.promotionDecision}
                    onChange={(e) =>
                      setReportDetails((p) => ({
                        ...p,
                        promotionDecision: e.target.value,
                      }))
                    }
                  >
                    <option value="">No decision</option>
                    <option value="promote">Promote</option>
                    <option value="repeat">Repeat</option>
                    <option value="graduate">Graduate</option>
                  </select>
                  <TextField
                    label="Next term begins"
                    type="date"
                    value={reportDetails.nextTermBegins}
                    onChange={(e) =>
                      setReportDetails((p) => ({
                        ...p,
                        nextTermBegins: e.target.value,
                      }))
                    }
                  />
                  <TextField
                    label="Attendance present (override)"
                    type="number"
                    value={reportDetails.attendancePresent}
                    onChange={(e) =>
                      setReportDetails((p) => ({
                        ...p,
                        attendancePresent: e.target.value,
                      }))
                    }
                  />
                  <TextField
                    label="Attendance total (override)"
                    type="number"
                    value={reportDetails.attendanceTotal}
                    onChange={(e) =>
                      setReportDetails((p) => ({
                        ...p,
                        attendanceTotal: e.target.value,
                      }))
                    }
                  />
                  <TextField
                    label="Fee arrears"
                    type="number"
                    value={reportDetails.feeArrears}
                    onChange={(e) =>
                      setReportDetails((p) => ({
                        ...p,
                        feeArrears: e.target.value,
                      }))
                    }
                  />
                  <TextField
                    label="Next term fee"
                    type="number"
                    value={reportDetails.nextTermFee}
                    onChange={(e) =>
                      setReportDetails((p) => ({
                        ...p,
                        nextTermFee: e.target.value,
                      }))
                    }
                  />
                  <TextField
                    label="Total balance"
                    type="number"
                    value={reportDetails.totalBalance}
                    onChange={(e) =>
                      setReportDetails((p) => ({
                        ...p,
                        totalBalance: e.target.value,
                      }))
                    }
                  />
                </div>
                <div className="cluster">
                  <Button
                    loading={reportDetailsSaving}
                    onClick={async () => {
                      setReportDetailsSaving(true);
                      setReportDetailsError(null);
                      setReportDetailsNotice(null);
                      const result = await saveReportDetails({
                        learnerId: reportLearnerId,
                        termId,
                        conduct: reportDetails.conduct || null,
                        attitude: reportDetails.attitude || null,
                        interest: reportDetails.interest || null,
                        teacherRemarks: reportDetails.teacherRemarks || null,
                        promotionDecision:
                          reportDetails.promotionDecision || null,
                        nextTermBegins: reportDetails.nextTermBegins || null,
                        attendancePresentOverride:
                          reportDetails.attendancePresent === ""
                            ? null
                            : Number(reportDetails.attendancePresent),
                        attendanceTotalOverride:
                          reportDetails.attendanceTotal === ""
                            ? null
                            : Number(reportDetails.attendanceTotal),
                        feeArrears:
                          reportDetails.feeArrears === ""
                            ? null
                            : Number(reportDetails.feeArrears),
                        nextTermFee:
                          reportDetails.nextTermFee === ""
                            ? null
                            : Number(reportDetails.nextTermFee),
                        totalBalance:
                          reportDetails.totalBalance === ""
                            ? null
                            : Number(reportDetails.totalBalance),
                      });
                      setReportDetailsSaving(false);
                      if (result.ok) {
                        setReportDetailsNotice("Report details saved.");
                      } else {
                        setReportDetailsError(result.error);
                      }
                    }}
                  >
                    Save report details
                  </Button>
                </div>
              </CardBody>
            </Card>

            <Card>
              <CardHeader
                title={`Terminal report card — ${reportLearner.fullName}`}
                description="The official GES terminal report sheet. Use Print to produce an A4 copy."
                actions={
                  <div className="cluster">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => window.print()}
                    >
                      Print report card
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setReportLearnerId("")}
                    >
                      Close
                    </Button>
                  </div>
                }
              />
              <CardBody className="ges-report-sheet">
                <TerminalReportCard
                  schoolName={schoolName ?? "School"}
                  studentName={reportLearner.fullName}
                  className={sheet.className}
                  positionInClass={reportLearner.position}
                  nextTermBegins={sheet.nextTermBegins}
                  term={sheet.termName}
                  academicYear={sheet.academicYearName}
                  createdAt={new Date().toISOString()}
                  subjects={reportSubjects}
                  bills={{
                    arrears:
                      reportDetails.feeArrears === ""
                        ? null
                        : Number(reportDetails.feeArrears),
                    nextTermFee:
                      reportDetails.nextTermFee === ""
                        ? null
                        : Number(reportDetails.nextTermFee),
                    total:
                      reportDetails.totalBalance === ""
                        ? null
                        : Number(reportDetails.totalBalance),
                  }}
                  earlyYears={sheet.earlyYears}
                  reportStatus={reportSignOff?.status}
                  headmasterSignatureUrl={
                    reportSignOff?.signatureAssetUrl ??
                    reportSignOff?.headmasterSignatureUrl ??
                    null
                  }
                  signOffMode={reportSignOff?.signOffMode ?? null}
                  signatoryName={reportSignOff?.signatoryName ?? null}
                  signatoryTitle={reportSignOff?.signatoryTitle ?? null}
                  confirmedAt={reportSignOff?.confirmedAt ?? null}
                  headTeacherRemarks={reportSignOff?.headmasterRemark ?? null}
                />
              </CardBody>
            </Card>
          </div>
        ) : null}
      </Modal>

      {canReadReport ? (
        <Card>
          <CardHeader
            title="Report cards"
            description="Administrator view of school report cards."
          />
          <CardBody className="stack stack--sm">
            <div className="cluster">
              <SelectField
                label="Class"
                value={rcClassId}
                onChange={(e) => setRcClassId(e.target.value)}
                options={[
                  { value: "", label: "All classes" },
                  ...classes.map((c) => ({ value: c.id, label: c.name })),
                ]}
              />
              <SelectField
                label="Term"
                value={rcTermId}
                onChange={(e) => setRcTermId(e.target.value)}
                options={[
                  { value: "", label: "All terms" },
                  ...terms.map((t) => ({ value: t.id, label: t.name })),
                ]}
              />
              <SelectField
                label="Status"
                value={rcStatus}
                onChange={(e) => setRcStatus(e.target.value)}
                options={[
                  { value: "", label: "All" },
                  { value: "draft", label: "Draft" },
                  { value: "confirmed", label: "Confirmed" },
                ]}
              />
              <TextField
                label="Search learner"
                value={rcSearch}
                onChange={(e) => setRcSearch(e.target.value)}
              />
              <Button
                size="sm"
                onClick={() => void loadReportCards()}
                loading={rcLoading}
              >
                Refresh
              </Button>
              {canApplyPromotions ? (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={!rcTermId}
                  onClick={() => setPromotionOpen(true)}
                >
                  Apply promotions
                </Button>
              ) : null}
            </div>
            {rcLoading ? <p className="muted">Loading…</p> : null}
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Learner</th>
                    <th>Class</th>
                    <th>Term</th>
                    <th>Status</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {reportCards.map((card) => (
                    <tr key={String(card.id)}>
                      <td>{String(card.learnerName)}</td>
                      <td>{String(card.className)}</td>
                      <td>{String(card.termName)}</td>
                      <td>{String(card.status)}</td>
                      <td>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            setRcViewLearnerId(String(card.learnerId));
                            setRcViewTermId(String(card.termId));
                          }}
                        >
                          View
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {rcViewLearnerId && rcReport ? (
              <div
                className="modal-backdrop"
                onClick={() => {
                  setRcViewLearnerId("");
                  setRcViewTermId("");
                }}
              >
                <div
                  className="modal ges-report-sheet"
                  onClick={(e) => e.stopPropagation()}
                >
                  <TerminalReportCard
                    schoolName={schoolName ?? "School"}
                    studentName={rcReport.learnerName}
                    className={rcReport.className}
                    positionInClass={rcReport.positionInClass}
                    nextTermBegins={rcReport.nextTermBegins}
                    term={rcReport.term}
                    academicYear={rcReport.academicYear}
                    createdAt={new Date().toISOString()}
                    subjects={rcReport.subjects}
                    attendance={rcReport.attendance}
                    totalDays={rcReport.totalDays}
                    conduct={rcReport.conduct}
                    attitude={rcReport.attitude}
                    interest={rcReport.interest}
                    teacherRemarks={rcReport.teacherRemarks}
                    headTeacherRemarks={rcReport.headTeacherRemarks}
                    reportStatus={rcReport.reportStatus}
                    bills={rcReport.bills}
                    earlyYears={rcReport.earlyYears}
                  />
                  <div className="cluster">
                    <Button size="sm" onClick={() => window.print()}>
                      Print
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setRcViewLearnerId("");
                        setRcViewTermId("");
                      }}
                    >
                      Close
                    </Button>
                  </div>
                </div>
              </div>
            ) : null}
          </CardBody>
        </Card>
      ) : null}

      {promotionOpen && rcTermId ? (
        <PromotionPreviewModal
          open={promotionOpen}
          termId={rcTermId}
          onClose={() => setPromotionOpen(false)}
          onApplied={() => void loadReportCards()}
        />
      ) : null}
    </div>
  );
}
