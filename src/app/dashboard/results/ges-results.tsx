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
import {
  EMPTY_REPORT_WORKFLOW,
  reportStatusBadgeClass,
  reportStatusLabel,
  submissionCountLabel,
  type ReportWorkflowInfo,
} from "@/lib/reports/workflow";
import { missingSubmitFields } from "@/lib/reports/submit-validation";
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

type SubmitResult =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly error: string;
      readonly missingFields?: readonly string[];
    };

async function submitReportCard(body: unknown): Promise<SubmitResult> {
  let response: Response;
  try {
    response = await fetch("/api/staff/results/ges/report/submit", {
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
    readonly missingFields?: readonly string[];
  };
  if (!response.ok || payload.ok !== true) {
    return {
      ok: false,
      error:
        typeof payload.error === "string"
          ? payload.error
          : "The report card could not be submitted.",
      ...(Array.isArray(payload.missingFields)
        ? { missingFields: payload.missingFields }
        : {}),
    };
  }
  return { ok: true };
}

interface ReviewPayload {
  readonly ok: true;
  readonly status: "approved" | "declined";
}

async function reviewReportCard(body: unknown): Promise<ReviewPayload | ApiFailure> {
  let response: Response;
  try {
    response = await fetch("/api/staff/reports/review", {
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
    readonly status?: "approved" | "declined";
  };
  if (!response.ok || payload.ok !== true) {
    return {
      ok: false,
      error:
        typeof payload.error === "string"
          ? payload.error
          : "The report card could not be reviewed.",
    };
  }
  return { ok: true, status: payload.status ?? "approved" };
}

interface ReviewEntry {
  readonly learnerId: string;
  readonly fullName: string;
  readonly registrationNumber: string;
  readonly status: ReportWorkflowInfo["status"];
  readonly statusLabel: string;
  readonly submissionCount: number;
  readonly submissionLabel: string | null;
  readonly declinedReason: string | null;
  readonly submittedAt: string | null;
  readonly confirmedAt: string | null;
}

export function GesResults({
  assessmentMode,
  schoolName,
  canReadAssessments,
  canReadReport = false,
  canApplyPromotions = false,
  initialClassId,
  initialTermId,
  initialLearnerId,
}: {
  readonly assessmentMode: "ges_standard" | "custom";
  readonly schoolName: string | null;
  readonly canReadAssessments: boolean;
  readonly canReadReport?: boolean;
  readonly canApplyPromotions?: boolean;
  /** Deep link from the dashboard's assessment card. */
  readonly initialClassId?: string;
  readonly initialTermId?: string;
  readonly initialLearnerId?: string;
}) {
  const isCustom = assessmentMode === "custom";
  const isReviewer = canReadReport;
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
  const [reportWorkflow, setReportWorkflow] =
    useState<ReportWorkflowInfo>(EMPTY_REPORT_WORKFLOW);
  const [reportDetailsSaving, setReportDetailsSaving] = useState(false);
  const [reportDetailsError, setReportDetailsError] = useState<string | null>(null);
  const [reportDetailsNotice, setReportDetailsNotice] = useState<string | null>(null);
  const [submitMissing, setSubmitMissing] = useState<readonly string[]>([]);
  const [reportSubmitting, setReportSubmitting] = useState(false);
  const [promotionOpen, setPromotionOpen] = useState(false);

  const [reviewEntries, setReviewEntries] = useState<readonly ReviewEntry[]>([]);
  const [reviewLoading, setReviewLoading] = useState(false);
  const [reviewLearnerId, setReviewLearnerId] = useState("");
  const [reviewReport, setReviewReport] = useState<TermReport | null>(null);
  const [reviewSignOff, setReviewSignOff] =
    useState<ReportCardSignOffSnapshot | null>(null);
  const [reviewLoadingReport, setReviewLoadingReport] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [reviewNotice, setReviewNotice] = useState<string | null>(null);
  const [declining, setDeclining] = useState(false);
  const [declineReason, setDeclineReason] = useState("");
  const [reviewing, setReviewing] = useState(false);

  const [draft, setDraft] = useState<ScoreDraft>({});
  const [rubricDraft, setRubricDraft] = useState<Record<string, GesRubric | null>>({});
  const [draftError, setDraftError] = useState<string | null>(null);

  const initialisedTerm = useRef(Boolean(initialTermId));

  const loadReviewReport = useCallback(async (learnerId: string, reviewTermId: string) => {
    if (!isReviewer || !learnerId || !reviewTermId) return;
    setReviewLoadingReport(true);
    setReviewError(null);
    setReviewNotice(null);
    setReviewReport(null);
    setReviewSignOff(null);
    setDeclining(false);
    setDeclineReason("");
    try {
      const [cardResponse, signOffResponse] = await Promise.all([
        fetch("/api/staff/reports/card", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ learnerId, termId: reviewTermId }),
        }),
        fetch("/api/staff/reports/confirm", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ learnerId, termId: reviewTermId }),
        }),
      ]);
      const [cardPayload, signOffPayload] = await Promise.all([
        cardResponse.json().catch(() => ({})),
        signOffResponse.json().catch(() => ({})),
      ]);
      if (cardResponse.ok && cardPayload.ok === true && cardPayload.report) {
        setReviewReport(cardPayload.report as TermReport);
      } else {
        setReviewError("The report card could not be loaded.");
      }
      if (signOffResponse.ok && signOffPayload.ok === true) {
        setReviewSignOff(readSignOffSnapshot(signOffPayload.reportCard));
      }
    } catch {
      setReviewError(NETWORK_MESSAGE);
    } finally {
      setReviewLoadingReport(false);
    }
  }, [isReviewer]);

  useEffect(() => {
    if (!reviewLearnerId || !termId) return;
    void (async () => {
      await loadReviewReport(reviewLearnerId, termId);
    })();
  }, [reviewLearnerId, termId, loadReviewReport]);

  const loadReviewQueue = useCallback(async () => {
    if (!isReviewer || !classId || !termId) {
      setReviewEntries([]);
      return;
    }
    setReviewLoading(true);
    try {
      const params = new URLSearchParams({ classId, termId });
      if (search.trim()) params.set("search", search.trim());
      const response = await fetch(
        `/api/staff/reports/review?${params.toString()}`,
        { headers: { Accept: "application/json" } },
      );
      const payload = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        entries?: readonly ReviewEntry[];
      };
      setReviewEntries(
        response.ok && payload.ok === true && Array.isArray(payload.entries)
          ? payload.entries
          : [],
      );
    } catch {
      setReviewEntries([]);
    } finally {
      setReviewLoading(false);
    }
  }, [classId, isReviewer, search, termId]);

  useEffect(() => {
    if (!isReviewer) return;
    void (async () => {
      await loadReviewQueue();
    })();
  }, [isReviewer, loadReviewQueue]);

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
          body: JSON.stringify({ learnerId: reportLearnerId, termId }),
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
  }, [reportLearnerId, termId]);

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
          workflow?: ReportWorkflowInfo;
        };
        if (cancelled || !response.ok || payload.ok !== true) return;
        const d = payload.details;
        setReportWorkflow(payload.workflow ?? EMPTY_REPORT_WORKFLOW);
        setSubmitMissing([]);
        setReportDetails({
          conduct: d?.conduct ?? "",
          attitude: d?.attitude ?? "",
          interest: d?.interest ?? "",
          teacherRemarks: d?.teacher_remarks ?? "",
          promotionDecision: d?.promotion_decision ?? "",
          nextTermBegins:
            d?.next_term_begins ?? sheet?.nextTermBegins ?? "",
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
  }, [reportLearnerId, sheet?.nextTermBegins, termId]);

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

  const refreshSheet = useCallback(async () => {
    if (!canReadAssessments || !classId || !termId) return;
    const result = await loadOptions(assessmentMode, classId, termId);
    if (result.ok) {
      setSheet(result.sheet);
    }
  }, [assessmentMode, canReadAssessments, classId, termId]);

  function chooseClass(value: string) {
    setClassId(value);
    setSelectedLearnerId("");
    setReportLearnerId("");
    setReviewLearnerId("");
    setReviewReport(null);
    setReviewSignOff(null);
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
    setReviewLearnerId("");
    setReviewReport(null);
    setReviewSignOff(null);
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
    const learner =
      sheet?.learners.find((entry) => entry.learnerId === learnerId) ?? null;
    setSelectedLearnerId("");
    setReportLearnerId(learnerId);
    setReportWorkflow(learner?.reportStatus ?? EMPTY_REPORT_WORKFLOW);
    setReportSignOff(null);
    setReportDetailsError(null);
    setReportDetailsNotice(null);
    setSubmitMissing([]);
    setNotice(null);
  }

  function openReview(learnerId: string) {
    setReviewLearnerId(learnerId);
  }

  function closeReview() {
    setReviewLearnerId("");
    setReviewReport(null);
    setReviewSignOff(null);
    setReviewError(null);
    setReviewNotice(null);
    setDeclining(false);
    setDeclineReason("");
  }

  function reportDetailsPayload() {
    return {
      learnerId: reportLearnerId,
      termId,
      conduct: reportDetails.conduct || null,
      attitude: reportDetails.attitude || null,
      interest: reportDetails.interest || null,
      teacherRemarks: reportDetails.teacherRemarks || null,
      promotionDecision: reportDetails.promotionDecision || null,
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
        reportDetails.nextTermFee === "" ? null : Number(reportDetails.nextTermFee),
      totalBalance:
        reportDetails.totalBalance === ""
          ? null
          : Number(reportDetails.totalBalance),
    };
  }

  async function saveReport() {
    setReportDetailsSaving(true);
    setReportDetailsError(null);
    setReportDetailsNotice(null);
    const result = await saveReportDetails(reportDetailsPayload());
    setReportDetailsSaving(false);
    if (result.ok) {
      setReportDetailsNotice("Report details saved.");
    } else {
      setReportDetailsError(result.error);
    }
  }

  async function submitSelectedReport() {
    if (!sheet || !reportLearner) return;
    setReportDetailsError(null);
    setReportDetailsNotice(null);
    setSubmitMissing([]);

    const missing = missingSubmitFields({
      isCustom,
      earlyYears: sheet.earlyYears,
      subjects: reportLearner.subjects,
      details: {
        conduct: reportDetails.conduct || null,
        attitude: reportDetails.attitude || null,
        interest: reportDetails.interest || null,
        teacherRemarks: reportDetails.teacherRemarks || null,
        promotionDecision: reportDetails.promotionDecision || null,
        nextTermBegins: reportDetails.nextTermBegins || null,
      },
    });
    if (missing.length > 0) {
      setSubmitMissing(missing);
      setReportDetailsError(
        "Some columns or report details are still empty. Complete them before submitting.",
      );
      return;
    }

    setReportSubmitting(true);
    const saveResult = await saveReportDetails(reportDetailsPayload());
    if (!saveResult.ok) {
      setReportSubmitting(false);
      setReportDetailsError(saveResult.error);
      return;
    }

    const result = await submitReportCard({
      learnerId: reportLearner.learnerId,
      termId,
    });
    setReportSubmitting(false);
    if (!result.ok) {
      if ("missingFields" in result && result.missingFields) {
        setSubmitMissing(result.missingFields);
      }
      setReportDetailsError(result.error);
      return;
    }

    setReportDetailsNotice("Submitted to the administrator.");
    setReportLearnerId("");
    setNotice(
      `${reportLearner.fullName}'s report card was submitted to the administrator.`,
    );
    setError(null);
    await refreshSheet();
  }

  async function decideReview(decision: "approve" | "decline") {
    if (!reviewLearnerId || !termId) return;
    if (decision === "decline" && declineReason.trim().length === 0) {
      setReviewError("Type a reason for declining this report card.");
      return;
    }
    setReviewing(true);
    setReviewError(null);
    setReviewNotice(null);
    const result = await reviewReportCard({
      learnerId: reviewLearnerId,
      termId,
      decision,
      reason: decision === "decline" ? declineReason.trim() : null,
    });
    setReviewing(false);
    if (!result.ok) {
      setReviewError(result.error);
      return;
    }
    setReviewNotice(
      decision === "approve"
        ? "Approved. The headmaster signature is now endorsed on this report card."
        : "Declined and returned to the class teacher with your reason.",
    );
    setDeclining(false);
    setDeclineReason("");
    await loadReviewQueue();
    await loadReviewReport(reviewLearnerId, termId);
  }

  async function saveSelectedLearner() {
    if (!sheet || !selectedLearner) {
      return;
    }
    if (
      selectedLearner.reportStatus.status === "pending" ||
      selectedLearner.reportStatus.status === "approved"
    ) {
      setDraftError(
        "This report card has already been submitted and cannot be edited until the administrator declines it.",
      );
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
    if (
      selectedLearner.reportStatus.status === "pending" ||
      selectedLearner.reportStatus.status === "approved"
    ) {
      setDraftError(
        "This report card has already been submitted and cannot be edited until the administrator declines it.",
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
  const reportLocked =
    reportWorkflow.status === "pending" || reportWorkflow.status === "approved";
  const scoreLocked =
    selectedLearner?.reportStatus.status === "pending" ||
    selectedLearner?.reportStatus.status === "approved";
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
          {isReviewer
            ? "Review report cards submitted by class teachers. Open a learner's report card to approve it with the headmaster signature or decline it with a reason."
            : "Enter subject scores and report details, then submit each learner's report card to the school administrator for review. Only your assigned class appears here."}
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
            {isReviewer && canApplyPromotions ? (
              <Button
                size="sm"
                variant="secondary"
                disabled={!termId}
                onClick={() => setPromotionOpen(true)}
              >
                Apply promotions
              </Button>
            ) : null}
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
          Kindergarten use developmental rubrics (VG/G/NH) instead of the Basic 1
          to 9 50 + 50 numeric sheet.
        </Alert>
      ) : null}

      {isReviewer && sheet ? (
        <Card>
          <CardHeader
            title={`${sheet.className} — ${sheet.termName}`}
            description={`${sheet.academicYearName}. ${reviewEntries.length} learner${reviewEntries.length === 1 ? "" : "s"} in this class. Open a report card to approve or decline it.`}
          />
          {reviewLoading ? (
            <CardBody>
              <p className="muted">Loading review queue…</p>
            </CardBody>
          ) : (
            <ul className="record-list">
              {reviewEntries.length === 0 ? (
                <li className="record">
                  <div className="record__main">
                    <p className="record__title">No learners match.</p>
                  </div>
                </li>
              ) : (
                reviewEntries.map((entry) => (
                  <li className="record" key={entry.learnerId}>
                    <div className="record__main">
                      <p className="record__title">{entry.fullName}</p>
                      <p className="record__meta">
                        <span>{entry.registrationNumber}</span>
                        <span className={reportStatusBadgeClass(entry.status)}>
                          {entry.statusLabel}
                        </span>
                        {entry.submissionLabel ? (
                          <span>{entry.submissionLabel}</span>
                        ) : null}
                      </p>
                      {entry.status === "declined" && entry.declinedReason ? (
                        <p className="record__meta">
                          <span>Decline reason: {entry.declinedReason}</span>
                        </p>
                      ) : null}
                    </div>
                    <div className="record__actions">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => openReview(entry.learnerId)}
                      >
                        View
                      </Button>
                    </div>
                  </li>
                ))
              )}
            </ul>
          )}
        </Card>
      ) : null}

      {!isReviewer && sheet ? (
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
              visibleLearners.map((learner) => {
                const workflow = learner.reportStatus;
                const submissionLabel = submissionCountLabel(
                  workflow.submissionCount,
                );
                return (
                  <li className="record" key={learner.learnerId}>
                    <div className="record__main">
                      <p className="record__title">{learner.fullName}</p>
                      <p className="record__meta">
                        <span>{learner.registrationNumber}</span>
                        <span className={reportStatusBadgeClass(workflow.status)}>
                          {reportStatusLabel(workflow.status)}
                        </span>
                        {submissionLabel ? (
                          <span>{submissionLabel}</span>
                        ) : null}
                        <span>
                          Total:{" "}
                          {learner.totalScore === null
                            ? "–"
                            : learner.totalScore.toFixed(1)}
                        </span>
                        <span>
                          Position: {formatGesPosition(learner.position)}
                        </span>
                        <span>
                          {learner.markedSubjects}/{learner.subjects.length}{" "}
                          subjects marked
                        </span>
                      </p>
                      {workflow.status === "declined" && workflow.declinedReason ? (
                        <p className="record__meta">
                          <span>
                            Decline reason: {workflow.declinedReason}
                          </span>
                        </p>
                      ) : null}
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
                );
              })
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
            {scoreLocked ? (
              <Alert variant="info">
                This report card has been submitted and its scores cannot be
                edited until the administrator declines it.
              </Alert>
            ) : null}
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
                            disabled={!sheet.isEditable || scoreLocked || saving}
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
                              disabled={!sheet.isEditable || scoreLocked || saving}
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
                  disabled={!sheet.isEditable || scoreLocked}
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
            {scoreLocked ? (
              <Alert variant="info">
                This report card has been submitted and its ratings cannot be
                edited until the administrator declines it.
              </Alert>
            ) : null}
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
                            disabled={!sheet.isEditable || scoreLocked || saving}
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
                        disabled={!sheet.isEditable || scoreLocked || saving}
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
                disabled={!sheet.isEditable || scoreLocked}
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
        description="Enter the report details, check the filled portrait report card, then submit it to the administrator."
        size="lg"
      >
        {reportLearner && sheet ? (
          <div className="stack stack--md">
            <div className="cluster">
              <span className={reportStatusBadgeClass(reportWorkflow.status)}>
                {reportStatusLabel(reportWorkflow.status)}
              </span>
              {submissionCountLabel(reportWorkflow.submissionCount) ? (
                <span className="muted">
                  {submissionCountLabel(reportWorkflow.submissionCount)}
                </span>
              ) : null}
            </div>
            {reportWorkflow.status === "declined" &&
            reportWorkflow.declinedReason ? (
              <Alert variant="error">
                Declined by the administrator: {reportWorkflow.declinedReason}.
                Correct the scores or report details and submit again.
              </Alert>
            ) : null}
            {reportLocked ? (
              <Alert variant="info">
                This report card is {reportStatusLabel(reportWorkflow.status).toLowerCase()} and cannot be edited until the administrator declines it.
              </Alert>
            ) : null}
            {submitMissing.length > 0 ? (
              <Alert variant="warning">
                <p style={{ margin: "0 0 0.4rem 0" }}>
                  Complete these columns or details before submitting:
                </p>
                <ul style={{ margin: 0, paddingLeft: "1.25rem" }}>
                  {submitMissing.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </Alert>
            ) : null}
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
                <fieldset
                  disabled={reportLocked || reportDetailsSaving}
                  className="form-grid"
                  style={{ border: 0, margin: 0, padding: 0 }}
                >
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
                </fieldset>
                {!reportLocked ? (
                  <div className="cluster">
                    <Button
                      loading={reportDetailsSaving}
                      disabled={reportSubmitting}
                      onClick={() => void saveReport()}
                    >
                      Save report details
                    </Button>
                    <Button
                      variant="secondary"
                      loading={reportSubmitting}
                      disabled={reportDetailsSaving}
                      onClick={() => void submitSelectedReport()}
                    >
                      Submit to administrator
                    </Button>
                  </div>
                ) : null}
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
                  nextTermBegins={
                    reportDetails.nextTermBegins || sheet.nextTermBegins
                  }
                  term={sheet.termName}
                  academicYear={sheet.academicYearName}
                  createdAt={new Date().toISOString()}
                  subjects={reportSubjects}
                  attendance={
                    reportDetails.attendancePresent === ""
                      ? null
                      : Number(reportDetails.attendancePresent)
                  }
                  totalDays={
                    reportDetails.attendanceTotal === ""
                      ? null
                      : Number(reportDetails.attendanceTotal)
                  }
                  conduct={reportDetails.conduct || null}
                  attitude={reportDetails.attitude || null}
                  interest={reportDetails.interest || null}
                  teacherRemarks={reportDetails.teacherRemarks || null}
                  promotedTo={
                    reportDetails.promotionDecision === "promote"
                      ? "Promoted"
                      : reportDetails.promotionDecision === "repeat"
                        ? "Repeat"
                        : reportDetails.promotionDecision === "graduate"
                          ? "Graduated"
                          : null
                  }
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

      {isReviewer ? (
        <Modal
          open={Boolean(reviewLearnerId)}
          onClose={closeReview}
          title={
            reviewReport
              ? `Review report card — ${reviewReport.learnerName}`
              : "Review report card"
          }
          description="Check the completed portrait report card, then approve it with the headmaster signature or decline it with a reason."
          size="lg"
        >
          {reviewLoadingReport ? (
            <p className="muted">Loading report card…</p>
          ) : (
            <div className="stack stack--sm">
              {(() => {
                const entry = reviewEntries.find(
                  (item) => item.learnerId === reviewLearnerId,
                );
                return entry ? (
                  <div className="cluster">
                    <span
                      className={reportStatusBadgeClass(entry.status)}
                    >
                      {entry.statusLabel}
                    </span>
                    {entry.submissionLabel ? (
                      <span className="muted">{entry.submissionLabel}</span>
                    ) : null}
                  </div>
                ) : null;
              })()}
              {reviewError ? (
                <Alert variant="error">{reviewError}</Alert>
              ) : null}
              {reviewNotice ? (
                <Alert variant="success">{reviewNotice}</Alert>
              ) : null}
              {reviewReport ? (
                <div className="ges-report-sheet">
                  <TerminalReportCard
                    schoolName={reviewReport.schoolName}
                    studentName={reviewReport.learnerName}
                    className={reviewReport.className}
                    positionInClass={reviewReport.positionInClass}
                    nextTermBegins={reviewReport.nextTermBegins}
                    term={reviewReport.term}
                    academicYear={reviewReport.academicYear}
                    createdAt={new Date().toISOString()}
                    subjects={reviewReport.subjects}
                    attendance={reviewReport.attendance}
                    totalDays={reviewReport.totalDays}
                    conduct={reviewReport.conduct}
                    attitude={reviewReport.attitude}
                    interest={reviewReport.interest}
                    teacherRemarks={reviewReport.teacherRemarks}
                    headTeacherRemarks={reviewReport.headTeacherRemarks}
                    reportStatus={
                      reviewSignOff?.status ?? reviewReport.reportStatus
                    }
                    headmasterSignatureUrl={
                      reviewSignOff?.signatureAssetUrl ??
                      reviewSignOff?.headmasterSignatureUrl ??
                      null
                    }
                    signOffMode={reviewSignOff?.signOffMode ?? null}
                    signatoryName={reviewSignOff?.signatoryName ?? null}
                    signatoryTitle={reviewSignOff?.signatoryTitle ?? null}
                    confirmedAt={reviewSignOff?.confirmedAt ?? null}
                    promotedTo={reviewReport.promotedTo}
                    bills={reviewReport.bills}
                    earlyYears={reviewReport.earlyYears}
                  />
                </div>
              ) : null}
              {declining ? (
                <TextField
                  label="Reason for declining"
                  value={declineReason}
                  onChange={(e) => setDeclineReason(e.target.value)}
                  placeholder="Tell the class teacher what to correct."
                />
              ) : null}
              <div className="cluster" style={{ justifyContent: "space-between" }}>
                <div className="cluster">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => window.print()}
                    disabled={!reviewReport}
                  >
                    Print report card
                  </Button>
                  <Button size="sm" variant="ghost" onClick={closeReview}>
                    Close
                  </Button>
                </div>
                {(() => {
                  const entry = reviewEntries.find(
                    (item) => item.learnerId === reviewLearnerId,
                  );
                  if (entry?.status !== "pending") return null;
                  return (
                    <div className="cluster">
                      {declining ? (
                        <>
                          <Button
                            loading={reviewing}
                            onClick={() => void decideReview("decline")}
                          >
                            Confirm decline
                          </Button>
                          <Button
                            variant="ghost"
                            disabled={reviewing}
                            onClick={() => {
                              setDeclining(false);
                              setDeclineReason("");
                              setReviewError(null);
                            }}
                          >
                            Cancel
                          </Button>
                        </>
                      ) : (
                        <>
                          <Button
                            loading={reviewing}
                            onClick={() => void decideReview("approve")}
                          >
                            Approve
                          </Button>
                          <Button
                            variant="secondary"
                            disabled={reviewing}
                            onClick={() => {
                              setDeclining(true);
                              setReviewError(null);
                            }}
                          >
                            Decline
                          </Button>
                        </>
                      )}
                    </div>
                  );
                })()}
              </div>
            </div>
          )}
        </Modal>
      ) : null}

      {promotionOpen && termId ? (
        <PromotionPreviewModal
          open={promotionOpen}
          termId={termId}
          onClose={() => setPromotionOpen(false)}
          onApplied={() => void loadReviewQueue()}
        />
      ) : null}
    </div>
  );
}
