"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { TextField } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { TerminalReportCard } from "@/components/reports/TerminalReportCard";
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
import {
  missingReportDetailFields,
  missingSubmitFieldDetails,
  type MissingSubmitField,
} from "@/lib/reports/submit-validation";
import {
  GES_CLASS_SCORE_MAX,
  GES_EXAM_SCORE_MAX,
  formatGesPosition,
} from "@/lib/school/ges-calculator";
import {
  isHeading,
  isKindergartenClass,
  isKindergartenLevel,
  nextClassName,
  resolveSubjectsForClass,
} from "@/lib/school/subjects";
import {
  clampComponent,
  defaultTermId,
  draftFor,
  loadOptions,
  readComponent,
  saveReportDetails,
  saveScores,
  submitReportCard,
  type ScoreDraft,
} from "../results-api";

/**
 * Kindergarten 1-2 rubrics are GOLD/SILVER/BRONZE; Creche and Nursery keep
 * the developmental VG/G/NH rubrics.
 */
const RUBRIC_OPTION_LABELS: Readonly<Record<string, string>> = {
  GOLD: "Gold (G)",
  SILVER: "Silver (S)",
  BRONZE: "Bronze (B)",
  VG: "VG (Very Good)",
  G: "G (Good)",
  NH: "NH (Needs Help)",
};

function isKindergartenSheet(
  sheet: {
    readonly gesLevel?: string | null;
    readonly className: string;
  } | null | undefined,
): boolean {
  if (!sheet) return false;
  return (
    isKindergartenLevel(sheet.gesLevel ?? "") ||
    isKindergartenClass(sheet.className)
  );
}

type RubricOption = "GOLD" | "SILVER" | "BRONZE" | "VG" | "G" | "NH";

function rubricOptionsForSheet(
  sheet: {
    readonly gesLevel?: string | null;
    readonly className: string;
  } | null | undefined,
): readonly RubricOption[] {
  return isKindergartenSheet(sheet)
    ? (["GOLD", "SILVER", "BRONZE"] as const)
    : (["VG", "G", "NH"] as const);
}

function rubricOptionLabel(option: string): string {
  return RUBRIC_OPTION_LABELS[option] ?? option;
}

/**
 * Live per-subject total from the draft class/exam values (class 50% + exam
 * 50%). Falls back to the stored total only when both components are missing.
 * If one component is present, it is treated as 0 for the total.
 */
function liveSubjectTotal(
  entry: { readonly classScore: string; readonly examScore: string },
  fallback: number | null,
): number | null {
  const classResult = readComponent(entry.classScore, GES_CLASS_SCORE_MAX);
  const examResult = readComponent(entry.examScore, GES_EXAM_SCORE_MAX);
  if (classResult.value === null && examResult.value === null) {
    return fallback;
  }
  const classVal = classResult.value != null ? classResult.value : 0;
  const examVal = examResult.value != null ? examResult.value : 0;
  return classVal + examVal;
}

type TabId = "scores" | "details" | "report";

const TABS: ReadonlyArray<{
  readonly id: TabId;
  readonly label: string;
}> = [
  { id: "scores", label: "Scores" },
  { id: "details", label: "Report details" },
  { id: "report", label: "Report card" },
];

const BACK_LABEL = "← Back to class results";

interface ReportDetailsState {
  readonly conduct: string;
  readonly attitude: string;
  readonly interest: string;
  readonly teacherRemarks: string;
  readonly promotionDecision: string;
  readonly nextTermBegins: string;
  readonly attendancePresent: string;
  readonly attendanceTotal: string;
  readonly feeArrears: string;
  readonly nextTermFee: string;
  readonly totalBalance: string;
  readonly billItem1Amount: string;
  readonly billItem2Amount: string;
  readonly billItem3Amount: string;
  readonly billItem4Amount: string;
}

const EMPTY_DETAILS: ReportDetailsState = {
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
  billItem1Amount: "",
  billItem2Amount: "",
  billItem3Amount: "",
  billItem4Amount: "",
};

/**
 * Dedicated one-learner Results workspace for class teachers.
 *
 * Three horizontal steps — Scores, Report details, Report card — replace the
 * old stacked modals. A sticky bar keeps the learner's status, any decline
 * reason and the complete missing-field checklist in view on every step; each
 * missing item jumps straight to the exact empty input.
 */
export function LearnerWorkspace({
  assessmentMode,
  schoolName,
  initialClassId,
  initialTermId,
  initialLearnerId,
}: {
  readonly assessmentMode: "ges_standard" | "custom";
  readonly schoolName: string | null;
  readonly initialClassId?: string;
  readonly initialTermId?: string;
  readonly initialLearnerId: string;
}) {
  const isCustom = assessmentMode === "custom";
  const classId = initialClassId ?? "";
  const [termId, setTermId] = useState(initialTermId ?? "");
  const [sheet, setSheet] = useState<
    Awaited<ReturnType<typeof loadOptions>> extends infer R
      ? R extends { readonly sheet: infer S }
        ? S
        : never
      : never
  >(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<TabId>("scores");
  const [focusTarget, setFocusTarget] = useState<string | null>(null);

  const [draft, setDraft] = useState<ScoreDraft>({});
  const [rubricDraft, setRubricDraft] = useState<Record<string, GesRubric | null>>(
    {},
  );
  const [saving, setSaving] = useState(false);

  const [reportDetails, setReportDetails] =
    useState<ReportDetailsState>(EMPTY_DETAILS);
  const [billOptionalItems, setBillOptionalItems] = useState<string[]>([
    "School Fees",
    "Motivational Fees",
    "Maintenance Fees",
    "First Aid",
  ]);
  const [reportWorkflow, setReportWorkflow] =
    useState<ReportWorkflowInfo>(EMPTY_REPORT_WORKFLOW);
  const [reportSignOff, setReportSignOff] =
    useState<ReportCardSignOffSnapshot | null>(null);
  const [teacherSignaturePreview, setTeacherSignaturePreview] = useState<
    string | null
  >(null);
  const [reportDetailsSaving, setReportDetailsSaving] = useState(false);
  const [reportSubmitting, setReportSubmitting] = useState(false);

  const [feedback, setFeedback] = useState<{
    readonly message: string;
    readonly showChecklist: boolean;
  } | null>(null);
  const [scoreSkipPrompt, setScoreSkipPrompt] =
    useState<readonly MissingSubmitField[] | null>(null);

  const initialisedTerm = useRef(Boolean(initialTermId));
  const initialisedDraftFor = useRef("");

  const learner = useMemo(
    () =>
      sheet?.learners.find((entry) => entry.learnerId === initialLearnerId) ??
      null,
    [sheet, initialLearnerId],
  );

  const load = useCallback(async () => {
    const result = await loadOptions(assessmentMode, classId, termId);
    setLoading(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setSheet(result.sheet);
    if (!initialisedTerm.current && result.terms.length > 0) {
      initialisedTerm.current = true;
      setTermId(defaultTermId(result.terms));
    }
  }, [assessmentMode, classId, termId]);

  useEffect(() => {
    void (async () => {
      await load();
    })();
  }, [load]);

  useEffect(() => {
    if (!learner || !sheet) return;
    const key = `${learner.learnerId}:${sheet.termId}`;
    if (initialisedDraftFor.current === key) return;
    initialisedDraftFor.current = key;
    setDraft(draftFor(learner));
    const nextRubric: Record<string, GesRubric | null> = {};
    if (sheet.earlyYears) {
      for (const subject of learner.subjects) {
        nextRubric[subject.subjectName] = subject.rubric;
      }
    }
    setRubricDraft(nextRubric);
  }, [learner, sheet]);

  useEffect(() => {
    let cancelled = false;
    if (!initialLearnerId || !termId) {
      return () => {
        cancelled = true;
      };
    }
    void (async () => {
      try {
        const response = await fetch("/api/staff/reports/confirm", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ learnerId: initialLearnerId, termId }),
        });
        const payload = (await response.json().catch(() => ({}))) as Record<
          string,
          unknown
        >;
        if (cancelled || !response.ok || payload["ok"] !== true) return;
        setReportSignOff(readSignOffSnapshot(payload["reportCard"]));
      } catch {
        if (!cancelled) setReportSignOff(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [initialLearnerId, termId]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const response = await fetch("/api/staff/account/signature", {
          headers: { Accept: "application/json" },
        });
        const body = (await response.json().catch(() => ({}))) as {
          readonly ok?: boolean;
          readonly signatureUrl?: string | null;
        };
        if (cancelled) return;
        if (response.ok && body.ok === true) {
          setTeacherSignaturePreview(body.signatureUrl ?? null);
        }
      } catch {
        // Leave null; the report card still renders.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    if (!initialLearnerId || !termId) {
      return () => {
        cancelled = true;
      };
    }
    (async () => {
      try {
        const response = await fetch(
          `/api/staff/results/ges/report?learnerId=${encodeURIComponent(
            initialLearnerId,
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
            bill_item_1_amount?: number | null;
            bill_item_2_amount?: number | null;
            bill_item_3_amount?: number | null;
            bill_item_4_amount?: number | null;
          } | null;
          workflow?: ReportWorkflowInfo;
          billOptionalItems?: string[];
        };
        if (cancelled || !response.ok || payload.ok !== true) return;
        const d = payload.details;
        if (Array.isArray(payload.billOptionalItems)) {
          setBillOptionalItems(
            payload.billOptionalItems
              .filter((v): v is string => typeof v === "string")
              .map((v) => v.trim())
              .filter((v) => v.length > 0)
              .slice(0, 4),
          );
        }
        setReportWorkflow(payload.workflow ?? EMPTY_REPORT_WORKFLOW);
        setReportDetails({
          conduct: d?.conduct ?? "",
          attitude: d?.attitude ?? "",
          interest: d?.interest ?? "",
          teacherRemarks: d?.teacher_remarks ?? "",
          promotionDecision: d?.promotion_decision ?? "",
          nextTermBegins: d?.next_term_begins ?? sheet?.nextTermBegins ?? "",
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
          billItem1Amount:
            d?.bill_item_1_amount === null || d?.bill_item_1_amount === undefined
              ? ""
              : String(d.bill_item_1_amount),
          billItem2Amount:
            d?.bill_item_2_amount === null || d?.bill_item_2_amount === undefined
              ? ""
              : String(d.bill_item_2_amount),
          billItem3Amount:
            d?.bill_item_3_amount === null || d?.bill_item_3_amount === undefined
              ? ""
              : String(d.bill_item_3_amount),
          billItem4Amount:
            d?.bill_item_4_amount === null || d?.bill_item_4_amount === undefined
              ? ""
              : String(d.bill_item_4_amount),
        });
      } catch {
        // Leave defaults.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [initialLearnerId, sheet?.nextTermBegins, termId]);

  // Move focus to the exact input after a missing-field link switches tabs.
  useEffect(() => {
    if (!focusTarget || activeTab === "report") return;
    const timer = window.setTimeout(() => {
      const element = document.querySelector<HTMLElement>(
        `[data-field-id="${focusTarget}"]`,
      );
      element?.focus();
      element?.scrollIntoView({ block: "center", behavior: "smooth" });
    }, 0);
    return () => window.clearTimeout(timer);
  }, [activeTab, focusTarget]);

  const reportLocked =
    reportWorkflow.status === "pending" || reportWorkflow.status === "approved";
  const scoreLocked = learner?.reportStatus.status === "pending" ||
    learner?.reportStatus.status === "approved";

  const backHref = `/dashboard/results${classId || termId ? `?${new URLSearchParams({ ...(classId ? { class: classId } : {}), ...(termId ? { term: termId } : {}) }).toString()}` : ""}`;

  function showFeedback(message: string, showChecklist = false) {
    setFeedback({ message, showChecklist });
    setNotice(null);
  }

  function clearFeedback() {
    setFeedback(null);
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

  function checkScores(): { readonly ok: true } | { readonly ok: false; readonly error: string } {
    if (!sheet || !learner) return { ok: true };
    if (sheet.earlyYears) return { ok: true };
    const scores = learner.subjects.map((subject) => {
      const entry = draft[subject.subjectName] ?? {
        classScore: "",
        examScore: "",
      };
      const classResult = readComponent(entry.classScore, GES_CLASS_SCORE_MAX);
      const examResult = readComponent(entry.examScore, GES_EXAM_SCORE_MAX);
      return {
        subjectName: subject.subjectName,
        error: classResult.error ?? examResult.error,
      };
    });
    const invalid = scores.find((score) => score.error !== null);
    if (invalid) {
      return {
        ok: false,
        error: isCustom
          ? `Check the ${invalid.subjectName} score. It must be between 0 and its component maximum.`
          : `Check the ${invalid.subjectName} score. Class and exam scores must be between 0 and 50.`,
      };
    }
    return { ok: true };
  }

  // Live overall total from the draft class/exam values (class 50% + exam
  // 50%). Falls back to the stored total only when every subject has no
  // entered component; otherwise partial entries still update the total.
  const liveLearnerTotal = useMemo(() => {
    if (!learner) return null;
    const totals = learner.subjects.map((subject) => {
      const entry = draft[subject.subjectName] ?? {
        classScore: "",
        examScore: "",
      };
      return liveSubjectTotal(entry, subject.totalScore);
    });
    const values: number[] = [];
    for (const total of totals) {
      if (total !== null) values.push(total);
    }
    if (values.length === 0) {
      return learner.totalScore;
    }
    const sum = values.reduce((acc, total) => acc + total, 0);
    return Math.round((sum / values.length) * 100) / 100;
  }, [draft, learner]);

  const currentMissingFields = useCallback((): MissingSubmitField[] => {
    if (!sheet || !learner) return [];
    const subjects = learner.subjects.map((subject) => {
      const entry = draft[subject.subjectName] ?? {
        classScore:
          subject.classScore === null ? "" : String(subject.classScore),
        examScore:
          subject.examScore === null ? "" : String(subject.examScore),
      };
      return {
        subjectName: subject.subjectName,
        classScore: readComponent(entry.classScore, GES_CLASS_SCORE_MAX).value,
        examScore: readComponent(entry.examScore, GES_EXAM_SCORE_MAX).value,
        rubric: sheet.earlyYears
          ? rubricDraft[subject.subjectName] ?? undefined
          : undefined,
      };
    });
    return missingSubmitFieldDetails({
      isCustom,
      earlyYears: sheet.earlyYears,
      subjects,
      details: {
        conduct: reportDetails.conduct || null,
        attitude: reportDetails.attitude || null,
        interest: reportDetails.interest || null,
        teacherRemarks: reportDetails.teacherRemarks || null,
        promotionDecision: reportDetails.promotionDecision || null,
        nextTermBegins: reportDetails.nextTermBegins || null,
      },
    });
  }, [draft, isCustom, learner, reportDetails, rubricDraft, sheet]);

  const currentMissingDetails = useCallback(
    (): MissingSubmitField[] =>
      missingReportDetailFields({
        conduct: reportDetails.conduct || null,
        attitude: reportDetails.attitude || null,
        interest: reportDetails.interest || null,
        teacherRemarks: reportDetails.teacherRemarks || null,
        promotionDecision: reportDetails.promotionDecision || null,
        nextTermBegins: reportDetails.nextTermBegins || null,
      }),
    [reportDetails],
  );

  // Only Report details appear in the sticky checklist: empty subject scores
  // are handled separately by the acknowledgement pop-up on the Scores tab.
  const displayedMissing = useMemo(
    () => (feedback?.showChecklist ? currentMissingDetails() : []),
    [currentMissingDetails, feedback],
  );
  const feedbackMessage =
    feedback && (!feedback.showChecklist || displayedMissing.length > 0)
      ? feedback.message
      : null;

  function jumpToField(field: MissingSubmitField) {
    setActiveTab(field.tab);
    setFocusTarget(field.id);
    setError(null);
  }

  function confirmDetails() {
    setScoreSkipPrompt(null);
    setActiveTab("details");
    setFocusTarget(null);
    setError(null);
  }

  /** Tab 1 Next: ask before continuing when any subject score is still empty. */
  async function goToDetails() {
    const missingScores = currentMissingFields().filter(
      (item) => item.tab === "scores",
    );
    if (missingScores.length > 0) {
      setScoreSkipPrompt(missingScores);
      return;
    }
    // Auto-save the completed score stage before moving on.
    await persistScores(false);
    confirmDetails();
  }

  async function persistScores(announce = false): Promise<boolean> {
    if (!sheet || !learner || scoreLocked) return true;
    const scoresCheck = checkScores();
    if (!scoresCheck.ok) {
      showFeedback(scoresCheck.error);
      setActiveTab("scores");
      return false;
    }
    setSaving(true);
    setError(null);
    const body = sheet.earlyYears
      ? {
          classId: sheet.classId,
          termId: sheet.termId,
          learnerId: learner.learnerId,
          scores: sheet.subjects.map((subjectName) => ({
            subjectName,
            classScore: null,
            examScore: null,
            rubric: rubricDraft[subjectName] ?? null,
          })),
        }
      : {
          classId: sheet.classId,
          termId: sheet.termId,
          learnerId: learner.learnerId,
          scores: learner.subjects.map((subject) => {
            const entry = draft[subject.subjectName] ?? {
              classScore: "",
              examScore: "",
            };
            return {
              subjectName: subject.subjectName,
              classScore: readComponent(entry.classScore, GES_CLASS_SCORE_MAX).value,
              examScore: readComponent(entry.examScore, GES_EXAM_SCORE_MAX).value,
            };
          }),
        };
    const result = await saveScores(assessmentMode, body);
    setSaving(false);
    if (!result.ok) {
      showFeedback(result.error);
      return false;
    }
    setSheet(result.sheet);
    if (announce) {
      clearFeedback();
      setNotice(
        sheet.earlyYears
          ? "Saved qualitative ratings."
          : "Saved learner scores.",
      );
    }
    const updated =
      result.sheet.learners.find(
        (entry) => entry.learnerId === learner.learnerId,
      ) ?? null;
    if (updated) {
      setDraft(draftFor(updated));
      if (sheet.earlyYears) {
        const nextRubric: Record<string, GesRubric | null> = {};
        for (const subject of updated.subjects) {
          nextRubric[subject.subjectName] = subject.rubric;
        }
        setRubricDraft(nextRubric);
      }
    }
    return true;
  }

  /** Tab 2 Next: only Report details are required to reach the Report card. */
  async function goToReport() {
    if (!sheet || !learner) return;
    setError(null);
    if (reportLocked) {
      setActiveTab("report");
      setFocusTarget(null);
      return;
    }
    const missing = currentMissingDetails();
    if (missing.length > 0) {
      showFeedback("Complete these before continuing:", true);
      setActiveTab("details");
      setFocusTarget(null);
      return;
    }
    clearFeedback();
    const saved = await saveReportDetails(reportDetailsPayload());
    if (!saved.ok) {
      showFeedback(saved.error);
      return;
    }
    setActiveTab("report");
    setFocusTarget(null);
  }

  function optionalNumber(value: string): number | null {
    if (value.trim() === "") return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }

  function reportDetailsPayload() {
    return {
      learnerId: initialLearnerId,
      termId,
      conduct: reportDetails.conduct || null,
      attitude: reportDetails.attitude || null,
      interest: reportDetails.interest || null,
      teacherRemarks: reportDetails.teacherRemarks || null,
      promotionDecision: reportDetails.promotionDecision || null,
      nextTermBegins: reportDetails.nextTermBegins || null,
      attendancePresentOverride: optionalNumber(reportDetails.attendancePresent),
      attendanceTotalOverride: optionalNumber(reportDetails.attendanceTotal),
      feeArrears: optionalNumber(reportDetails.feeArrears),
      nextTermFee: optionalNumber(reportDetails.nextTermFee),
      totalBalance: (() => {
        const n = (v: string) => {
          const t = v.trim();
          if (!t) return 0;
          const x = Number(t);
          return Number.isFinite(x) ? x : 0;
        };
        const optionalKeys = ["billItem1Amount", "billItem2Amount", "billItem3Amount", "billItem4Amount"] as const;
        const activeOptional = optionalKeys.slice(0, billOptionalItems.length);
        const hasAny = [
          reportDetails.feeArrears,
          reportDetails.nextTermFee,
          ...activeOptional.map((k) => (reportDetails as unknown as Record<string, string>)[k] ?? ""),
        ].some((v) => v.trim() !== "");
        return hasAny
          ? Math.abs(n(reportDetails.feeArrears)) +
              n(reportDetails.nextTermFee) +
              activeOptional.reduce((sum, k) => sum + n((reportDetails as unknown as Record<string, string>)[k] ?? ""), 0)
          : null;
      })(),
      billItem1Amount: billOptionalItems.length >= 1 ? optionalNumber(reportDetails.billItem1Amount) : null,
      billItem2Amount: billOptionalItems.length >= 2 ? optionalNumber(reportDetails.billItem2Amount) : null,
      billItem3Amount: billOptionalItems.length >= 3 ? optionalNumber(reportDetails.billItem3Amount) : null,
      billItem4Amount: billOptionalItems.length >= 4 ? optionalNumber(reportDetails.billItem4Amount) : null,
    };
  }

  async function saveReport() {
    setReportDetailsSaving(true);
    setError(null);
    const result = await saveReportDetails(reportDetailsPayload());
    setReportDetailsSaving(false);
    if (!result.ok) {
      showFeedback(result.error);
      return;
    }
    clearFeedback();
    setNotice("Report details saved.");
  }

  async function submit() {
    if (!sheet || !learner || reportLocked) return;
    setError(null);
    // Skipped subject scores were already acknowledged on the Scores tab and
    // never block submission.
    const missing = currentMissingDetails();
    if (missing.length > 0) {
      showFeedback("Complete these before submitting:", true);
      return;
    }
    setReportSubmitting(true);
    const saveResult = await saveReportDetails(reportDetailsPayload());
    if (!saveResult.ok) {
      setReportSubmitting(false);
      showFeedback(saveResult.error);
      return;
    }
    const result = await submitReportCard({
      learnerId: learner.learnerId,
      termId,
    });
    setReportSubmitting(false);
    if (!result.ok) {
      showFeedback(
        result.error,
        Array.isArray(result.missingFields) && result.missingFields.length > 0,
      );
      return;
    }
    clearFeedback();
    setReportWorkflow({
      status: "pending",
      submissionCount: reportWorkflow.submissionCount + 1,
      declinedReason: null,
      declinedAt: null,
      submittedAt: new Date().toISOString(),
      confirmedAt: null,
    });
    setNotice("Submitted. The report card is now pending administrator review.");
    await load();
  }

  const reportSubjects = learner
    ? learner.subjects.map((subject) => ({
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

  const missingByTab = (tab: TabId) =>
    currentMissingFields().filter((item) => item.tab === tab).length;

  return (
    <div className="dashboard-shell stack">
      <div className="learner-sticky-bar">
        <div className="learner-sticky-bar__head">
          <Link href={backHref} className="btn btn--ghost btn--sm">
            {BACK_LABEL}
          </Link>
          {learner ? (
            <>
              <h1 className="learner-sticky-bar__title">
                {learner.fullName}
              </h1>
              <span className="muted">{learner.registrationNumber}</span>
              <span className={reportStatusBadgeClass(reportWorkflow.status)}>
                {reportStatusLabel(reportWorkflow.status)}
              </span>
              {submissionCountLabel(reportWorkflow.submissionCount) ? (
                <span className="muted">
                  {submissionCountLabel(reportWorkflow.submissionCount)}
                </span>
              ) : null}
            </>
          ) : null}
        </div>
        {reportWorkflow.status === "declined" &&
        reportWorkflow.declinedReason ? (
          <Alert variant="error">
            Declined by the administrator: {reportWorkflow.declinedReason}.
            Correct the scores or report details and submit again.
          </Alert>
        ) : null}
        {scoreSkipPrompt && (
          <Modal
            open={true}
            onClose={() => setScoreSkipPrompt(null)}
            title="You have not finished the Scores tab"
            description="These subjects have no score entered. You can continue and fill them later."
            size="sm"
            footer={
              <div className="cluster">
                <Button
                  variant="ghost"
                  onClick={() => setScoreSkipPrompt(null)}
                >
                  Cancel
                </Button>
                <Button onClick={confirmDetails}>Continue</Button>
              </div>
            }
          >
            <div className="score-skip-list">
              <ul className="learner-feedback__list" style={{ display: "block" }}>
                {scoreSkipPrompt.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      className="learner-feedback__item"
                      onClick={() => {
                        setScoreSkipPrompt(null);
                        jumpToField(item);
                      }}
                    >
                      {item.label}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </Modal>
        )}
        {feedbackMessage ? (
          displayedMissing.length > 0 ? (
            <div className="learner-feedback" role="alert">
              <p className="learner-feedback__title">{feedbackMessage}</p>
              <ul className="learner-feedback__list">
                {displayedMissing.map((field) => (
                  <li key={field.id}>
                    <button
                      type="button"
                      className="learner-feedback__item"
                      onClick={() => jumpToField(field)}
                    >
                      {field.label}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <Alert variant="error">{feedbackMessage}</Alert>
          )
        ) : null}
        {notice ? <Alert variant="success">{notice}</Alert> : null}
      </div>

      {error ? <Alert variant="error">{error}</Alert> : null}
      {loading ? (
        <p className="muted" role="status">
          Loading the learner&rsquo;s report…
        </p>
      ) : null}

      {!loading && (!sheet || !learner) ? (
        <Card>
          <CardBody className="stack stack--sm">
            <Alert variant="warning">
              This learner is not on your assigned class&rsquo;s results sheet.
            </Alert>
            <div>
              <Link href="/dashboard/results" className="btn btn--primary btn--sm">
                Back to class results
              </Link>
            </div>
          </CardBody>
        </Card>
      ) : null}

      {sheet && learner ? (
        <>
          <div className="learner-tabs" role="tablist" aria-label="Learner report steps">
            {TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                id={`learner-tab-${tab.id}`}
                aria-selected={activeTab === tab.id}
                aria-controls={`learner-panel-${tab.id}`}
                className={`learner-tab${activeTab === tab.id ? " learner-tab--active" : ""}`}
                onClick={() => {
                  if (tab.id === "report") {
                    void goToReport();
                    return;
                  }
                  setActiveTab(tab.id);
                  setFocusTarget(null);
                  setError(null);
                }}
              >
                {tab.label}
                {missingByTab(tab.id) > 0 ? ` (${missingByTab(tab.id)})` : ""}
              </button>
            ))}
          </div>

          {sheet.earlyYears ? (
            <Alert variant="info">
              {sheet.className} is an early-years class. Creche and Nursery use developmental rubrics (VG/G/NH). Kindergarten 1-2 use Gold, Silver and Bronze. Basic 1-9 use the 50% class score and 50% exam score.
            </Alert>
          ) : null}

          {/* Step 1 — Scores */}
          <div
            role="tabpanel"
            id="learner-panel-scores"
            aria-labelledby="learner-tab-scores"
            hidden={activeTab !== "scores"}
          >
            {activeTab === "scores" ? (
              <Card>
                <CardHeader
                  title="Scores"
                  description={
                    sheet.earlyYears
                      ? `${learner.registrationNumber}. ${
                          isKindergartenSheet(sheet)
                            ? "Use Gold (G), Silver (S), or Bronze (B) for each learning area."
                            : "Use VG (Very Good), G (Good), or NH (Needs Help) for each learning area."
                        }`
                      : isCustom
                        ? `${learner.registrationNumber}. Enter the class score for each component.`
                        : `${learner.registrationNumber}. Enter the class score out of 50 and the exam score out of 50.`
                  }
                />
                <CardBody className="stack stack--sm">
                  {scoreLocked ? (
                    <Alert variant="info">
                      This report card has been submitted and its{" "}
                      {sheet.earlyYears ? "ratings" : "scores"} cannot be edited
                      until the administrator declines it.
                    </Alert>
                  ) : null}
                  {sheet.earlyYears ? (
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
                        const fieldId = `rubric:${entry.name}`;
                        const missing = displayedMissing.some(
                          (item) => item.id === fieldId,
                        );
                        return (
                          <div key={entry.name} className="ges-rubric-row">
                            <span className="ges-rubric-subject">
                              {entry.name}
                            </span>
                            <div className="ges-rubric-options">
                              {(rubricOptionsForSheet(sheet)).map((option) => (
                                <label
                                  key={option}
                                  className="ges-rubric-option"
                                >
                                  <input
                                    type="radio"
                                    name={`rubric-${entry.name}`}
                                    value={option}
                                    data-field-id={fieldId}
                                    className={
                                      missing ? "learner-field--missing" : ""
                                    }
                                    checked={rubricDraft[entry.name] === option}
                                    onChange={() =>
                                      setRubricDraft((current) => ({
                                        ...current,
                                        [entry.name]: option,
                                      }))
                                    }
                                    disabled={scoreLocked || saving}
                                  />
                                  <span>{rubricOptionLabel(option)}</span>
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
                                disabled={scoreLocked || saving}
                              >
                                Clear
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="ges-score-table-wrap">
                      <table className="ges-score-table">
                        <thead>
                          <tr>
                            <th scope="col">Subject</th>
                            <th scope="col">Class / {GES_CLASS_SCORE_MAX}</th>
                            {!isCustom ? (
                              <th scope="col">Exam / {GES_EXAM_SCORE_MAX}</th>
                            ) : null}
                            <th scope="col">Total</th>
                          </tr>
                        </thead>
                        <tbody>
                          {learner.subjects.map((subject) => {
                            const entry = draft[subject.subjectName] ?? {
                              classScore: "",
                              examScore: "",
                            };
                            const liveTotal = liveSubjectTotal(
                              entry,
                              subject.totalScore,
                            );
                            const classMissing = displayedMissing.some(
                              (item) =>
                                item.id ===
                                `classScore:${subject.subjectName}`,
                            );
                            const examMissing = displayedMissing.some(
                              (item) =>
                                item.id === `examScore:${subject.subjectName}`,
                            );
                            return (
                              <tr key={subject.subjectName}>
                                <th scope="row">{subject.subjectName}</th>
                                <td>
                                  <input
                                    type="number"
                                    inputMode="numeric"
                                    min={0}
                                    max={GES_CLASS_SCORE_MAX}
                                    aria-label={`${subject.subjectName} class score`}
                                    data-field-id={`classScore:${subject.subjectName}`}
                                    className={
                                      classMissing
                                        ? "learner-field--missing"
                                        : ""
                                    }
                                    value={entry.classScore}
                                    onChange={(event) =>
                                      updateDraft(
                                        subject.subjectName,
                                        "classScore",
                                        clampComponent(
                                          event.target.value,
                                          GES_CLASS_SCORE_MAX,
                                        ),
                                      )
                                    }
                                    disabled={scoreLocked || saving}
                                  />
                                </td>
                                {!isCustom ? (
                                  <td>
                                    <input
                                      type="number"
                                      inputMode="numeric"
                                      min={0}
                                      max={GES_EXAM_SCORE_MAX}
                                      aria-label={`${subject.subjectName} exam score`}
                                      data-field-id={`examScore:${subject.subjectName}`}
                                      className={
                                        examMissing
                                          ? "learner-field--missing"
                                          : ""
                                      }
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
                                      disabled={scoreLocked || saving}
                                    />
                                  </td>
                                ) : null}
                                <td>
                                  {liveTotal === null
                                    ? "–"
                                    : liveTotal.toFixed(1)}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                  <div className="cluster" style={{ justifyContent: "space-between" }}>
                    <Button
                      onClick={() => void persistScores(true)}
                      loading={saving}
                      disabled={scoreLocked}
                    >
                      {sheet.earlyYears
                        ? "Save qualitative ratings"
                        : "Save learner scores"}
                    </Button>
                    <Button variant="secondary" onClick={() => void goToDetails()}>
                      Next
                    </Button>
                  </div>
                  <p className="muted">
                    Total:{" "}
                    {liveLearnerTotal === null
                      ? "–"
                      : liveLearnerTotal.toFixed(1)}{" "}
                    · Position: {formatGesPosition(learner.position)}
                  </p>
                </CardBody>
              </Card>
            ) : null}
          </div>

          {/* Step 2 — Report details */}
          <div
            role="tabpanel"
            id="learner-panel-details"
            aria-labelledby="learner-tab-details"
            hidden={activeTab !== "details"}
          >
            {activeTab === "details" ? (
              <Card>
                <CardHeader
                  title="Report details"
                  description="Conduct, attendance, remarks and promotion for this learner."
                />
                <CardBody className="stack stack--sm">
                  {reportLocked ? (
                    <Alert variant="info">
                      This report card is{" "}
                      {reportStatusLabel(reportWorkflow.status).toLowerCase()} and
                      cannot be edited until the administrator declines it.
                    </Alert>
                  ) : null}
                  <fieldset
                    disabled={reportLocked || reportDetailsSaving}
                    className="form-grid"
                    style={{ border: 0, margin: 0, padding: 0 }}
                  >
                    <TextField
                      label="Conduct"
                      data-field-id="detail:conduct"
                      className={
                        displayedMissing.some((item) => item.id === "detail:conduct")
                          ? "learner-field--missing"
                          : ""
                      }
                      value={reportDetails.conduct}
                      onChange={(e) =>
                        setReportDetails((p) => ({
                          ...p,
                          conduct: e.target.value,
                        }))
                      }
                    />
                    <TextField
                      label="Attitude"
                      data-field-id="detail:attitude"
                      className={
                        displayedMissing.some(
                          (item) => item.id === "detail:attitude",
                        )
                          ? "learner-field--missing"
                          : ""
                      }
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
                      data-field-id="detail:interest"
                      className={
                        displayedMissing.some((item) => item.id === "detail:interest")
                          ? "learner-field--missing"
                          : ""
                      }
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
                      data-field-id="detail:teacherRemarks"
                      className={
                        displayedMissing.some(
                          (item) => item.id === "detail:teacherRemarks",
                        )
                          ? "learner-field--missing"
                          : ""
                      }
                      value={reportDetails.teacherRemarks}
                      onChange={(e) =>
                        setReportDetails((p) => ({
                          ...p,
                          teacherRemarks: e.target.value,
                        }))
                      }
                    />
                    <div className="field">
                      <label className="field__label" htmlFor="promotion-decision">
                        Promotion decision
                      </label>
                      <select
                        id="promotion-decision"
                        data-field-id="detail:promotionDecision"
                        className={[
                          "field__input",
                          "field__select",
                          displayedMissing.some(
                            (item) => item.id === "detail:promotionDecision",
                          )
                            ? "learner-field--missing"
                            : "",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                        value={reportDetails.promotionDecision}
                        onChange={(e) =>
                          setReportDetails((p) => ({
                            ...p,
                            promotionDecision: e.target.value,
                          }))
                        }
                      >
                        <option value="">No Decision</option>
                        <option value="promote">Promote</option>
                        <option value="repeat">Repeat</option>
                        <option value="pending">Pending</option>
                      </select>
                    </div>
                    <TextField
                      label="Next term begins"
                      type="date"
                      data-field-id="detail:nextTermBegins"
                      className={
                        displayedMissing.some(
                          (item) => item.id === "detail:nextTermBegins",
                        )
                          ? "learner-field--missing"
                          : ""
                      }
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
                      inputMode="numeric"
                      className="field__input--number"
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
                      inputMode="numeric"
                      className="field__input--number"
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
                      inputMode="numeric"
                      className="field__input--number"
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
                      inputMode="numeric"
                      className="field__input--number"
                      value={reportDetails.nextTermFee}
                      onChange={(e) =>
                        setReportDetails((p) => ({
                          ...p,
                          nextTermFee: e.target.value,
                        }))
                      }
                    />
                    {billOptionalItems.map((label, index) => {
                      const key = (["billItem1Amount","billItem2Amount","billItem3Amount","billItem4Amount"] as const)[index]!;
                      const value = (reportDetails as unknown as Record<string, string>)[key] ?? "";
                      return (
                        <TextField
                          key={label + index}
                          label={label}
                          type="number"
                          inputMode="numeric"
                          className="field__input--number"
                          value={value}
                          onChange={(e) =>
                            setReportDetails((p) => ({
                              ...p,
                              [key]: e.target.value,
                            } as ReportDetailsState))
                          }
                        />
                      );
                    })}
                    <div className="field">
                      <span className="field__label">Total</span>
                      <div className="field__input" aria-readonly="true">
                        {(() => {
                          const n = (v: string) => { const t=v.trim(); if(!t) return 0; const x=Number(t); return Number.isFinite(x)?x:0; };
                          const keys = (["billItem1Amount","billItem2Amount","billItem3Amount","billItem4Amount"] as const).slice(0, billOptionalItems.length);
                          const vals = keys.map((k) => (reportDetails as unknown as Record<string, string>)[k] ?? "");
                          const hasAny = [reportDetails.feeArrears, reportDetails.nextTermFee, ...vals].some(v=>v.trim()!=="");
                          const total = Math.abs(n(reportDetails.feeArrears)) + n(reportDetails.nextTermFee) + vals.reduce((sum,v)=>sum+n(v),0);
                          return hasAny ? total.toFixed(2) : "-";
                        })()}
                      </div>
                    </div>
                  </fieldset>
                  <div
                    className="cluster"
                    style={{ justifyContent: "space-between" }}
                  >
                    <Button
                      onClick={() => void saveReport()}
                      loading={reportDetailsSaving}
                      disabled={reportLocked || reportSubmitting}
                    >
                      Save report details
                    </Button>
                    <Button
                      variant="secondary"
                      loading={reportDetailsSaving}
                      disabled={reportDetailsSaving}
                      onClick={() => void goToReport()}
                    >
                      Next
                    </Button>
                  </div>
                </CardBody>
              </Card>
            ) : null}
          </div>

          {/* Step 3 — Filled portrait report card and Submit */}
          <div
            role="tabpanel"
            id="learner-panel-report"
            aria-labelledby="learner-tab-report"
            hidden={activeTab !== "report"}
          >
            {activeTab === "report" ? (
              <Card>
                <CardHeader
                  title={`Terminal report card — ${learner.fullName}`}
                  description="Check the completed portrait report card, then submit it."
                  actions={
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => window.print()}
                    >
                      Print report card
                    </Button>
                  }
                />
                <CardBody className="stack stack--sm">
                  <div className="ges-report-sheet">
                    <TerminalReportCard
                      schoolName={schoolName ?? "School"}
                      studentName={learner.fullName}
                      className={sheet.className}
                      gesLevel={sheet.gesLevel}
                      positionInClass={learner.position}
                      numberOnRoll={sheet.learners.length}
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
                          ? nextClassName(sheet.className)
                          : reportDetails.promotionDecision === "repeat"
                            ? sheet.className
                            : reportDetails.promotionDecision === "pending"
                              ? "-"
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
                        total: (() => {
                          const n = (v: string) => { const t=v.trim(); if(!t) return 0; const x=Number(t); return Number.isFinite(x)?x:0; };
                          const keys = (["billItem1Amount","billItem2Amount","billItem3Amount","billItem4Amount"] as const).slice(0, billOptionalItems.length);
                          const vals = keys.map((k) => (reportDetails as unknown as Record<string, string>)[k] ?? "");
                          const hasAny = [reportDetails.feeArrears, reportDetails.nextTermFee, ...vals].some(v=>v.trim()!=="");
                          return hasAny ? Math.abs(n(reportDetails.feeArrears)) + n(reportDetails.nextTermFee) + vals.reduce((sum,v)=>sum+n(v),0) : null;
                        })(),
                        optionalItems: [0,1,2,3].map((i) => {
                          const label = billOptionalItems[i] ?? "";
                          const key = (["billItem1Amount","billItem2Amount","billItem3Amount","billItem4Amount"] as const)[i]!;
                          const raw = (reportDetails as unknown as Record<string, string>)[key] ?? "";
                          return { label, amount: label && raw !== "" ? Number(raw) : null };
                        }),
                      }}
                      earlyYears={sheet.earlyYears}
                      reportStatus={reportSignOff?.status}
                      headmasterSignatureUrl={
                        reportSignOff?.signatureAssetUrl ??
                        reportSignOff?.headmasterSignatureUrl ??
                        null
                      }
                      teacherSignatureUrl={teacherSignaturePreview}
                      signOffMode={reportSignOff?.signOffMode ?? null}
                      signatoryName={reportSignOff?.signatoryName ?? null}
                      signatoryTitle={reportSignOff?.signatoryTitle ?? null}
                      confirmedAt={reportSignOff?.confirmedAt ?? null}
                      headTeacherRemarks={reportSignOff?.headmasterRemark ?? null}
                    />
                  </div>
                  <div className="cluster" style={{ justifyContent: "space-between" }}>
                    <Button
                      variant="ghost"
                      onClick={() => setActiveTab("details")}
                      disabled={reportSubmitting}
                    >
                      Back
                    </Button>
                    {!reportLocked ? (
                      <Button
                        loading={reportSubmitting}
                        disabled={saving || reportDetailsSaving}
                        onClick={() => void submit()}
                      >
                        Submit
                      </Button>
                    ) : null}
                  </div>
                </CardBody>
              </Card>
            ) : null}
          </div>
        </>
      ) : null}
    </div>
  );
}