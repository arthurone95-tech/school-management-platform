import "server-only";

import type { GesScoreSubmitInput } from "@/lib/academics/ges-requests";
import type {
  GesLearnerResult,
  GesSheet,
  GesSubjectScore,
} from "@/lib/academics/ges-types";
import {
  EMPTY_REPORT_WORKFLOW,
  reportWorkflowFromRow,
  type ReportWorkflowInfo,
} from "@/lib/reports/workflow";
import { gradeForBands, rankScores } from "@/lib/school/custom-calculator";
import type {
  CustomBandConfig,
  CustomComponentConfig,
  CustomFrameworkConfig,
} from "@/lib/school/custom-framework";
import type { createSupabaseServerClient } from "@/lib/supabase/server";

import type { WriteFailure } from "./academics";
import { failureMessage } from "./academics";
import { listGesClasses, listGesTerms, type GesOptions } from "./ges-results";
import {
  reportCardLocksScoreEdits,
  SCORE_LOCK_MESSAGE,
} from "./report-workflow-guard";

type ServerClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;

interface RosterRow {
  readonly learner_id: string;
  readonly registration_number: string;
  readonly full_name: string;
}

interface AssessmentRow {
  readonly id: string;
  readonly name: string;
  readonly component_id: string | null;
  readonly assessment_results:
    | { readonly learner_id: string; readonly score: number | null }[]
    | null;
}

async function activeFramework(
  supabase: ServerClient,
  schoolId: string,
): Promise<{ version: number; config: CustomFrameworkConfig } | null> {
  const { data } = await supabase
    .from("framework_versions")
    .select("version, config")
    .eq("school_id", schoolId)
    .eq("status", "active")
    .order("version", { ascending: false })
    .limit(1)
    .maybeSingle<{ version: number; config: CustomFrameworkConfig }>();
  return data ?? null;
}

function componentHeadings(config: CustomFrameworkConfig): CustomComponentConfig[] {
  return [...config.components].sort((a, b) => a.sortOrder - b.sortOrder);
}

function contribution(
  score: number | null,
  component: CustomComponentConfig,
): number | null {
  if (score === null || component.maxScore <= 0) return null;
  return Math.round((score / component.maxScore) * component.weight * 10) / 10;
}

export async function getCustomSheet(input: {
  readonly supabase: ServerClient;
  readonly schoolId: string;
  readonly classId: string;
  readonly termId: string | null;
  readonly mayRecord: boolean;
  readonly options?: GesOptions;
}): Promise<{ readonly ok: true; readonly sheet: GesSheet } | WriteFailure> {
  const { supabase, schoolId, classId } = input;
  const options = input.options ?? {
    classes: await listGesClasses(supabase, schoolId),
    terms: await listGesTerms(supabase, schoolId),
  };
  if (!options.classes || !options.terms) {
    return { ok: false, reason: "other", message: "The custom sheet could not be loaded." };
  }
  const klass = options.classes.find((entry) => entry.id === classId);
  if (!klass) {
    return { ok: false, reason: "not_found", message: failureMessage("not_found", "Class") };
  }
  const term = input.termId
    ? options.terms.find((entry) => entry.id === input.termId)
    : options.terms.find((entry) => entry.isCurrent) ?? options.terms[0];
  if (!term) {
    return {
      ok: false,
      reason: input.termId ? "not_found" : "invalid",
      message: input.termId
        ? failureMessage("not_found", "Term")
        : "No academic term is set up yet.",
    };
  }
  const framework = await activeFramework(supabase, schoolId);
  if (!framework) {
    return {
      ok: false,
      reason: "invalid",
      message: "Activate a custom framework before recording custom results.",
    };
  }

  const components = componentHeadings(framework.config);
  const headings = components.map(
    (component) => `${component.name} ${component.weight}%`,
  );

  const { data: rosterData, error: rosterError } = await supabase.rpc(
    "class_roster",
    { target_school_id: schoolId, target_class_id: classId },
  );
  if (rosterError || !rosterData) {
    return { ok: false, reason: "other", message: "The class roster could not be loaded." };
  }
  const roster = rosterData as RosterRow[];

  const { data: assessmentData, error: assessmentError } = await supabase
    .from("assessments")
    .select("id, name, component_id, assessment_results ( learner_id, score )")
    .eq("school_id", schoolId)
    .eq("class_id", classId)
    .eq("term_id", term.id)
    .eq("framework", "custom")
    .eq("is_active", true);

  if (assessmentError) {
    return { ok: false, reason: "other", message: "The custom marks could not be loaded." };
  }

  const assessmentByComponent = new Map<
    string,
    { readonly id: string; readonly results: Map<string, number | null> }
  >();
  for (const assessment of (assessmentData ?? []) as AssessmentRow[]) {
    if (!assessment.component_id) continue;
    assessmentByComponent.set(assessment.component_id, {
      id: assessment.id,
      results: new Map(
        (assessment.assessment_results ?? []).map((result) => [
          result.learner_id,
          result.score,
        ]),
      ),
    });
  }

  const { data: cardData } = await supabase
    .from("report_cards")
    .select(
      "learner_id, status, submission_count, declined_reason, submitted_at, declined_at, confirmed_at",
    )
    .eq("school_id", schoolId)
    .eq("term_id", term.id);
  const workflowByLearner = new Map<string, ReportWorkflowInfo>();
  for (const row of (cardData ?? []) as Array<
    Record<string, unknown> & { learner_id: string }
  >) {
    workflowByLearner.set(row.learner_id, reportWorkflowFromRow(row));
  }

  const learners: GesLearnerResult[] = roster.map((learner) => {
    const scores = components.map((component): GesSubjectScore => {
      const raw = assessmentByComponent.get(component.id)?.results.get(learner.learner_id) ?? null;
      const total = contribution(raw, component);
      const band = gradeForBands(total, framework.config.bands as CustomBandConfig[]);
      return {
        subjectName: `${component.name} ${component.weight}%`,
        assessmentId: assessmentByComponent.get(component.id)?.id ?? null,
        classScore: raw,
        examScore: null,
        totalScore: total,
        grade: band?.grade as GesSubjectScore["grade"],
        proficiency: null,
        rubric: null,
        position: null,
      };
    });
    const marked = scores.filter((subject) => subject.totalScore !== null);
    const total = marked.length
      ? Math.round(marked.reduce((sum, subject) => sum + (subject.totalScore ?? 0), 0) * 10) / 10
      : null;
    return {
      learnerId: learner.learner_id,
      registrationNumber: learner.registration_number,
      fullName: learner.full_name,
      subjects: scores,
      totalScore: total,
      averageScore: total === null || marked.length === 0 ? null : Math.round((total / marked.length) * 100) / 100,
      markedSubjects: marked.length,
      isComplete: components.length > 0 && marked.length === components.length,
      position: null,
      reportStatus:
        workflowByLearner.get(learner.learner_id) ?? EMPTY_REPORT_WORKFLOW,
    };
  });

  const ranks = rankScores(
    learners.map((learner) => ({ id: learner.learnerId, score: learner.totalScore })),
  );

  const scoreMaxima: Record<string, number> = {};
  for (const component of components) {
    scoreMaxima[`${component.name} ${component.weight}%`] = component.maxScore;
  }

  const nextTerm = [...options.terms].sort((a, b) => a.startsOn.localeCompare(b.startsOn));
  const nextIndex = nextTerm.findIndex((entry) => entry.id === term.id);

  return {
    ok: true,
    sheet: {
      classId,
      className: klass.name,
      gesLevel: null,
      termId: term.id,
      termName: term.name,
      academicYearName: term.academicYearName,
      nextTermBegins: nextTerm[nextIndex + 1]?.startsOn ?? null,
      earlyYears: false,
      subjects: headings,
      learners: learners.map((learner) => ({
        ...learner,
        position: ranks.get(learner.learnerId) ?? null,
      })),
      isEditable: input.mayRecord,
      scoreMaxima,
    },
  };
}

export async function submitCustomScores(input: {
  readonly supabase: ServerClient;
  readonly schoolId: string;
  readonly userId: string;
  readonly mayRecord: boolean;
  readonly submit: GesScoreSubmitInput;
}): Promise<{ readonly ok: true } | WriteFailure> {
  const { supabase, schoolId, userId, submit } = input;
  if (!input.mayRecord) {
    return { ok: false, reason: "other", message: "You cannot record results." };
  }
  const framework = await activeFramework(supabase, schoolId);
  if (!framework) {
    return { ok: false, reason: "invalid", message: "No active custom framework." };
  }
  const components = componentHeadings(framework.config);
  const byHeading = new Map(
    components.map((component) => [
      `${component.name} ${component.weight}%`.toLowerCase(),
      component,
    ]),
  );

  const { data: rosterData, error: rosterError } = await supabase.rpc(
    "class_roster",
    { target_school_id: schoolId, target_class_id: submit.classId },
  );
  if (rosterError || !rosterData) {
    return { ok: false, reason: "other", message: "The class roster could not be loaded." };
  }
  const rosterIds = new Set((rosterData as RosterRow[]).map((row) => row.learner_id));
  if (!rosterIds.has(submit.learnerId)) {
    return {
      ok: false,
      reason: "invalid",
      message: "That learner is not currently in this class.",
    };
  }
  if (
    await reportCardLocksScoreEdits({
      supabase,
      schoolId,
      learnerId: submit.learnerId,
      termId: submit.termId,
    })
  ) {
    return { ok: false, reason: "invalid", message: SCORE_LOCK_MESSAGE };
  }

  const firstSubject = framework.config.classSubjects.find(
    (entry) => entry.classId === submit.classId,
  )?.subjectId ?? null;

  for (const score of submit.scores) {
    const component = byHeading.get(score.subjectName.trim().toLowerCase());
    if (!component) {
      return { ok: false, reason: "invalid", message: "Unknown score component." };
    }
    if (score.classScore !== null) {
      if (
        !Number.isFinite(score.classScore) ||
        score.classScore < 0 ||
        score.classScore > component.maxScore
      ) {
        return {
          ok: false,
          reason: "invalid",
          message: `${component.name} must be between 0 and ${component.maxScore}.`,
        };
      }
    }

    let { data: assessment } = await supabase
      .from("assessments")
      .select("id")
      .eq("school_id", schoolId)
      .eq("class_id", submit.classId)
      .eq("term_id", submit.termId)
      .eq("framework", "custom")
      .eq("component_id", component.id)
      .maybeSingle<{ id: string }>();

    if (!assessment) {
      const created = await supabase
        .from("assessments")
        .insert({
          school_id: schoolId,
          class_id: submit.classId,
          subject_id: firstSubject,
          term_id: submit.termId,
          framework: "custom",
          component_id: component.id,
          name: `${component.name} ${component.weight}%`,
          max_score: component.maxScore,
          assessed_on: new Date().toISOString().slice(0, 10),
          created_by: userId,
        })
        .select("id")
        .maybeSingle<{ id: string }>();
      if (!created.data) {
        return { ok: false, reason: "other", message: "A component assessment could not be created." };
      }
      assessment = created.data;
    }

    const { error: resultError } = await supabase
      .from("assessment_results")
      .upsert(
        {
          school_id: schoolId,
          assessment_id: assessment.id,
          learner_id: submit.learnerId,
          score: score.classScore,
          class_score: null,
          exam_score: null,
          graded_by: userId,
          graded_at: new Date().toISOString(),
        },
        { onConflict: "assessment_id,learner_id" },
      );
    if (resultError) {
      return { ok: false, reason: "other", message: "The score could not be saved." };
    }
  }

  return { ok: true };
}
