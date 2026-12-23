"use client";

import type { AssessmentMode } from "@/lib/school/assessment-mode";

import { GesResults } from "./ges-results";
import { ResultsClient } from "./results-client";

/**
 * Chooses the results experience for the school's active assessment framework.
 *
 * Both modes now share the same entry sheet and terminal report card. The API
 * selects the correct calculator and storage shape from the school's active
 * framework, so this is presentation routing rather than the authorization
 * boundary.
 */
export function ResultsShell({
  assessmentMode,
  email,
  role,
  schoolName,
  canReadAssessments,
  canManageAssessments,
  canRecordResults,
  canReadReport,
  canExportReport,
  canApplyPromotions,
  initialClassId,
  initialTermId,
  initialLearnerId,
}: {
  readonly assessmentMode: AssessmentMode;
  readonly email: string;
  readonly role: string;
  readonly schoolName: string | null;
  readonly canReadAssessments: boolean;
  readonly canManageAssessments: boolean;
  readonly canRecordResults: boolean;
  readonly canReadReport: boolean;
  readonly canExportReport: boolean;
  readonly canApplyPromotions: boolean;
  readonly initialClassId?: string;
  readonly initialTermId?: string;
  readonly initialLearnerId?: string;
}) {
  if (assessmentMode === "ges_standard" || assessmentMode === "custom") {
    return (
      <GesResults
        assessmentMode={assessmentMode}
        schoolName={schoolName}
        canReadAssessments={canReadAssessments}
        canReadReport={canReadReport}
        canExportReport={canExportReport}
        canApplyPromotions={canApplyPromotions}
        initialClassId={initialClassId}
        initialTermId={initialTermId}
        initialLearnerId={initialLearnerId}
      />
    );
  }

  return (
    <ResultsClient
      email={email}
      role={role}
      schoolName={schoolName}
      canReadAssessments={canReadAssessments}
      canManageAssessments={canManageAssessments}
      canRecordResults={canRecordResults}
      canReadReport={canReadReport}
      canExportReport={canExportReport}
    />
  );
}
