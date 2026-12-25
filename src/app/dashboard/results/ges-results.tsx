"use client";

import Link from "next/link";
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
  GesSheet,
  GesTermOption,
} from "@/lib/academics/ges-types";
import { formatGesPosition } from "@/lib/school/ges-calculator";
import type { ReportCardSignOffSnapshot } from "@/lib/administration/types";
import { readSignOffSnapshot } from "@/lib/reports/sign-off";
import {
  reportStatusBadgeClass,
  reportStatusLabel,
  submissionCountLabel,
  type ReportWorkflowInfo,
} from "@/lib/reports/workflow";
import { PromotionPreviewModal } from "./promotion-preview-modal";
import {
  NETWORK_MESSAGE,
  defaultTermId,
  loadOptions,
  type ApiFailure,
} from "./results-api";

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
  canReadAssessments,
  canReadReport = false,
  canApplyPromotions = false,
  initialClassId,
  initialTermId,
}: {
  readonly assessmentMode: "ges_standard" | "custom";
  readonly canReadAssessments: boolean;
  readonly canReadReport?: boolean;
  readonly canApplyPromotions?: boolean;
  readonly initialClassId?: string;
  readonly initialTermId?: string;
}) {
  const isReviewer = canReadReport;
  const [classes, setClasses] = useState<readonly GesClassOption[]>([]);
  const [terms, setTerms] = useState<readonly GesTermOption[]>([]);
  const [classId, setClassId] = useState(initialClassId ?? "");
  const [termId, setTermId] = useState(initialTermId ?? "");
  const [sheet, setSheet] = useState<GesSheet | null>(null);

  const [loading, setLoading] = useState(canReadAssessments);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [search, setSearch] = useState("");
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

  const activeClasses = classes.filter((klass) => klass.isActive);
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
    setReviewLearnerId("");
    setReviewReport(null);
    setReviewSignOff(null);
    setSheet(null);
    setNotice(null);
    setLoading(true);
  }

  function chooseTerm(value: string) {
    setTermId(value);
    setReviewLearnerId("");
    setReviewReport(null);
    setReviewSignOff(null);
    setSheet(null);
    setNotice(null);
    setLoading(true);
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
              <div className="btn-tooltip-wrap">
                <Button
                  variant="primary"
                  disabled={!termId}
                  onClick={() => setPromotionOpen(true)}
                  aria-describedby="apply-promotions-tip"
                >
                  Apply promotions
                </Button>
                <span className="btn-tooltip" role="tooltip" id="apply-promotions-tip">
                  Moves learners to their next class using this term&apos;s promotion
                  decisions.
                </span>
              </div>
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
          {sheet.className} is an early-years class. Creche and Nursery use developmental rubrics (VG/G/NH). Kindergarten 1-2 use Gold, Silver and Bronze. Basic 1-9 use the 50% class score and 50% exam score.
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
                const hrefParams = new URLSearchParams({
                  class: sheet.classId,
                  term: sheet.termId,
                  learner: learner.learnerId,
                });
                return (
                  <li key={learner.learnerId}>
                    <Link
                      href={`/dashboard/results/learner?${hrefParams.toString()}`}
                      className="learner-row"
                    >
                      <div className="record__main">
                        <p className="record__title">{learner.fullName}</p>
                      </div>
                      <div className="record__meta-row">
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
                        <div className="record__actions">Open report →</div>
                      </div>
                      {workflow.status === "declined" &&
                      workflow.declinedReason ? (
                        <p className="record__meta">
                          <span>
                            Decline reason: {workflow.declinedReason}
                          </span>
                        </p>
                      ) : null}
                    </Link>
                  </li>
                );
              })
            )}
          </ul>
        </Card>
      ) : null}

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
              {(() => {
                const entry = reviewEntries.find(
                  (item) => item.learnerId === reviewLearnerId,
                );
                if (
                  entry?.status === "pending" &&
                  reviewReport &&
                  !reviewReport.teacherSignatureUrl
                ) {
                  return (
                    <Alert variant="warning">
                      This report card was submitted without a teacher signature.
                    </Alert>
                  );
                }
                return null;
              })()}
              {reviewReport ? (
                <div className="ges-report-sheet">
                  <TerminalReportCard
                    schoolName={reviewReport.schoolName}
                    studentName={reviewReport.learnerName}
                    className={reviewReport.className}
                    gesLevel={reviewReport.gesLevel}
                    positionInClass={reviewReport.positionInClass}
                    numberOnRoll={reviewReport.numberOnRoll}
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
                    teacherSignatureUrl={reviewReport.teacherSignatureUrl}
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