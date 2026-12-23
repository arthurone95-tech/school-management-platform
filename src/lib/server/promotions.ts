import "server-only";

import { nextGesLevel, gesLevelIndex } from "@/lib/school/levels";
import type { createSupabaseServerClient } from "@/lib/supabase/server";

import { changePlacement } from "./enrolment";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

type ServerClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;

export type PromotionDecision = "promote" | "repeat" | "graduate";
export type PromotionOutcome =
  | "promote"
  | "repeat"
  | "graduate"
  | "needs_choice"
  | "skip";

export interface PromotionRow {
  readonly reportCardId: string;
  readonly learnerId: string;
  readonly learnerName: string;
  readonly learnerStatus: string;
  readonly sourceClassId: string;
  readonly sourceClassName: string;
  readonly sourceLevel: string | null;
  readonly sourceStream: string | null;
  readonly decision: string | null;
  readonly outcome: PromotionOutcome;
  readonly targetClassId: string | null;
  readonly targetClassName: string | null;
  readonly reason: string | null;
  readonly applied: boolean;
}

export interface PromotionGroup {
  readonly sourceClassId: string;
  readonly sourceClassName: string;
  readonly promote: number;
  readonly repeat: number;
  readonly graduate: number;
  readonly needsChoice: number;
  readonly skipped: number;
  readonly targets: ReadonlyArray<{
    readonly targetClassId: string;
    readonly targetClassName: string;
    readonly count: number;
  }>;
}

export interface PromotionChoiceOption {
  readonly sourceClassId: string;
  readonly sourceClassName: string;
  readonly options: ReadonlyArray<{ readonly value: string; readonly label: string }>;
}

export interface PromotionPreview {
  readonly termId: string;
  readonly termName: string;
  readonly isLastTerm: boolean;
  readonly totals: {
    readonly promote: number;
    readonly repeat: number;
    readonly graduate: number;
    readonly needsChoice: number;
    readonly skipped: number;
    readonly alreadyApplied: number;
  };
  readonly groups: readonly PromotionGroup[];
  readonly rows: readonly PromotionRow[];
  readonly choiceOptions: readonly PromotionChoiceOption[];
}

export type PromotionChoices = Readonly<Record<string, string>>;

interface ClassRow {
  readonly id: string;
  readonly name: string;
  readonly ges_level: string | null;
  readonly stream: string | null;
  readonly is_active: boolean;
  readonly sort_order: number | null;
}

interface ReportRow {
  readonly id: string;
  readonly learner_id: string;
  readonly class_id: string | null;
  readonly status: string;
  readonly promotion_decision: string | null;
  readonly promotion_applied_at: string | null;
}

import { choosePromotionTarget } from "@/lib/school/promotion-target";

function lastTermId(
  terms: ReadonlyArray<{ id: string; academic_year_id: string; starts_on: string }>,
  academicYearId: string,
): string | null {
  const inYear = terms
    .filter((term) => term.academic_year_id === academicYearId)
    .sort((a, b) => b.starts_on.localeCompare(a.starts_on));
  return inYear[0]?.id ?? null;
}

/**
 * Computes the stream-aware promotion plan without changing anything.
 *
 * Rules: only the last term of the year, only confirmed report cards with a
 * decision, level order from the shared constant, same stream letter first,
 * then the level's main (unstreamed) class, never a silent guess.
 */
export async function buildPromotionPreview(input: {
  readonly supabase: ServerClient;
  readonly schoolId: string;
  readonly termId: string;
  readonly choices?: PromotionChoices;
}): Promise<{ ok: true; preview: PromotionPreview } | { ok: false; message: string }> {
  const { supabase, schoolId, termId, choices = {} } = input;

  const { data: term, error: termError } = await supabase
    .from("terms")
    .select("id, name, academic_year_id, starts_on, school_id")
    .eq("id", termId)
    .eq("school_id", schoolId)
    .maybeSingle<{
      id: string;
      name: string;
      academic_year_id: string;
      starts_on: string;
      school_id: string;
    }>();
  if (termError || !term) {
    return { ok: false, message: "That term does not exist in your school." };
  }

  const { data: terms, error: termsError } = await supabase
    .from("terms")
    .select("id, academic_year_id, starts_on")
    .eq("school_id", schoolId)
    .eq("academic_year_id", term.academic_year_id);
  if (termsError) {
    return { ok: false, message: "The term calendar could not be loaded." };
  }
  const isLastTerm =
    lastTermId(
      (terms ?? []) as { id: string; academic_year_id: string; starts_on: string }[],
      term.academic_year_id,
    ) === term.id;

  const { data: classesData, error: classesError } = await supabase
    .from("classes")
    .select("id, name, ges_level, stream, is_active, sort_order")
    .eq("school_id", schoolId);
  if (classesError) {
    return { ok: false, message: "The classes could not be loaded." };
  }
  const classes = (classesData ?? []) as ClassRow[];
  const classById = new Map(classes.map((klass) => [klass.id, klass]));

  const { data: reportsData, error: reportsError } = await supabase
    .from("report_cards")
    .select(
      "id, learner_id, class_id, status, promotion_decision, promotion_applied_at",
    )
    .eq("school_id", schoolId)
    .eq("term_id", termId);
  if (reportsError) {
    return { ok: false, message: "The report cards could not be loaded." };
  }
  const reports = (reportsData ?? []) as ReportRow[];

  const learnerIds = [...new Set(reports.map((report) => report.learner_id))];
  const learnerById = new Map<
    string,
    { name: string; status: string }
  >();
  if (learnerIds.length > 0) {
    const { data: learners, error: learnersError } = await supabase
      .from("learners")
      .select("id, first_name, last_name, status")
      .eq("school_id", schoolId)
      .in("id", learnerIds);
    if (learnersError) {
      return { ok: false, message: "The learners could not be loaded." };
    }
    for (const learner of learners ?? []) {
      learnerById.set(learner.id as string, {
        name: `${learner.first_name ?? ""} ${learner.last_name ?? ""}`.trim(),
        status: (learner.status as string) ?? "unknown",
      });
    }
  }

  const rows: PromotionRow[] = [];
  const choiceTargets = new Map<
    string,
    { sourceClassName: string; options: { value: string; label: string }[] }
  >();

  for (const report of reports) {
    const source = report.class_id ? classById.get(report.class_id) : undefined;
    const learner = learnerById.get(report.learner_id);
    const base = {
      reportCardId: report.id,
      learnerId: report.learner_id,
      learnerName: learner?.name ?? "Unknown learner",
      learnerStatus: learner?.status ?? "unknown",
      sourceClassId: report.class_id ?? "",
      sourceClassName: source?.name ?? "Unknown class",
      sourceLevel: source?.ges_level ?? null,
      sourceStream: source?.stream ?? null,
      decision: report.promotion_decision,
      applied: report.promotion_applied_at !== null,
    };

    if (report.promotion_applied_at) {
      rows.push({
        ...base,
        outcome: "skip",
        targetClassId: null,
        targetClassName: null,
        reason: "Already applied",
      });
      continue;
    }
    if (!isLastTerm) {
      rows.push({
        ...base,
        outcome: "skip",
        targetClassId: null,
        targetClassName: null,
        reason: "Only the last term of the academic year can be used",
      });
      continue;
    }
    if (report.status !== "confirmed") {
      rows.push({
        ...base,
        outcome: "skip",
        targetClassId: null,
        targetClassName: null,
        reason: "Report card is not confirmed",
      });
      continue;
    }
    if (
      report.promotion_decision !== "promote" &&
      report.promotion_decision !== "repeat" &&
      report.promotion_decision !== "graduate"
    ) {
      rows.push({
        ...base,
        outcome: "skip",
        targetClassId: null,
        targetClassName: null,
        reason: "No promotion decision recorded",
      });
      continue;
    }
    if (!learner) {
      rows.push({
        ...base,
        outcome: "skip",
        targetClassId: null,
        targetClassName: null,
        reason: "Learner not found in this school",
      });
      continue;
    }
    if (learner.status !== "active") {
      rows.push({
        ...base,
        outcome: "skip",
        targetClassId: null,
        targetClassName: null,
        reason: "Learner is not active",
      });
      continue;
    }

    const decision = report.promotion_decision as PromotionDecision;

    if (decision === "repeat") {
      rows.push({
        ...base,
        outcome: "repeat",
        targetClassId: report.class_id,
        targetClassName: source?.name ?? null,
        reason: null,
      });
      continue;
    }

    if (decision === "graduate") {
      const isTop = gesLevelIndex(source?.ges_level) === 13;
      rows.push({
        ...base,
        outcome: isTop ? "graduate" : "skip",
        targetClassId: null,
        targetClassName: null,
        reason: isTop ? null : "Graduation is only allowed from Basic 9",
      });
      continue;
    }

    // promote
    const sourceIndex = gesLevelIndex(source?.ges_level);
    if (sourceIndex < 0) {
      rows.push({
        ...base,
        outcome: "skip",
        targetClassId: null,
        targetClassName: null,
        reason: "The class has no GES level",
      });
      continue;
    }
    const targetLevel = nextGesLevel(source?.ges_level);
    if (!targetLevel) {
      rows.push({
        ...base,
        outcome: "skip",
        targetClassId: null,
        targetClassName: null,
        reason: "Basic 9: only graduation is allowed",
      });
      continue;
    }

    const candidates = classes.filter(
      (klass) => klass.is_active && klass.ges_level === targetLevel,
    );
    const choice = choosePromotionTarget(
      source?.stream ?? null,
      candidates,
      choices[base.sourceClassId] ?? null,
    );

    if (choice.kind === "none") {
      rows.push({
        ...base,
        outcome: "skip",
        targetClassId: null,
        targetClassName: null,
        reason: choices[base.sourceClassId]
          ? "The chosen target class is not valid for this level"
          : "No active class exists at the next level",
      });
      continue;
    }

    if (choice.kind === "needs_choice") {
      const existing = choiceTargets.get(base.sourceClassId);
      if (!existing) {
        choiceTargets.set(base.sourceClassId, {
          sourceClassName: base.sourceClassName,
          options: candidates.map((klass) => ({
            value: klass.id,
            label: klass.stream ? `${klass.name} (${klass.stream})` : klass.name,
          })),
        });
      }
      rows.push({
        ...base,
        outcome: "needs_choice",
        targetClassId: null,
        targetClassName: null,
        reason: "Several classes at the next level; choose one",
      });
      continue;
    }

    rows.push({
      ...base,
      outcome: "promote",
      targetClassId: choice.candidate.id,
      targetClassName: choice.candidate.name,
      reason: null,
    });
  }

  const groups: PromotionGroup[] = [];
  const rowsByClass = new Map<string, PromotionRow[]>();
  for (const row of rows) {
    const list = rowsByClass.get(row.sourceClassId) ?? [];
    list.push(row);
    rowsByClass.set(row.sourceClassId, list);
  }
  for (const [sourceClassId, groupRows] of rowsByClass) {
    const targets = new Map<string, { name: string; count: number }>();
    for (const row of groupRows) {
      if (row.outcome === "promote" && row.targetClassId) {
        const entry = targets.get(row.targetClassId) ?? {
          name: row.targetClassName ?? "",
          count: 0,
        };
        entry.count += 1;
        targets.set(row.targetClassId, entry);
      }
    }
    groups.push({
      sourceClassId,
      sourceClassName: groupRows[0]?.sourceClassName ?? "Unknown class",
      promote: groupRows.filter((row) => row.outcome === "promote").length,
      repeat: groupRows.filter((row) => row.outcome === "repeat").length,
      graduate: groupRows.filter((row) => row.outcome === "graduate").length,
      needsChoice: groupRows.filter((row) => row.outcome === "needs_choice").length,
      skipped: groupRows.filter((row) => row.outcome === "skip").length,
      targets: [...targets].map(([targetClassId, entry]) => ({
        targetClassId,
        targetClassName: entry.name,
        count: entry.count,
      })),
    });
  }

  const totals = {
    promote: rows.filter((row) => row.outcome === "promote").length,
    repeat: rows.filter((row) => row.outcome === "repeat").length,
    graduate: rows.filter((row) => row.outcome === "graduate").length,
    needsChoice: rows.filter((row) => row.outcome === "needs_choice").length,
    skipped: rows.filter((row) => row.outcome === "skip" && !row.applied).length,
    alreadyApplied: rows.filter((row) => row.applied).length,
  };

  return {
    ok: true,
    preview: {
      termId: term.id,
      termName: term.name,
      isLastTerm,
      totals,
      groups,
      rows,
      choiceOptions: [...choiceTargets].map(([sourceClassId, entry]) => ({
        sourceClassId,
        sourceClassName: entry.sourceClassName,
        options: entry.options,
      })),
    },
  };
}

export interface PromotionApplyResult {
  readonly promoted: number;
  readonly repeated: number;
  readonly graduated: number;
  readonly failed: number;
  readonly failures: ReadonlyArray<{ readonly learnerId: string; readonly reason: string }>;
}

/**
 * Applies the preview. Recomputes it server-side, requires confirmation, and
 * handles each learner independently. A report card is marked applied only
 * after its action succeeded, which makes a second run a no-op.
 */
export async function applyPromotions(input: {
  readonly supabase: ServerClient;
  readonly schoolId: string;
  readonly userId: string;
  readonly termId: string;
  readonly choices?: PromotionChoices;
  readonly confirm: string;
}): Promise<
  { ok: true; result: PromotionApplyResult } | { ok: false; message: string }
> {
  const { supabase, schoolId, userId, termId, choices = {}, confirm } = input;

  if (confirm !== "PROMOTE") {
    return { ok: false, message: 'Type "PROMOTE" to confirm.' };
  }

  const preview = await buildPromotionPreview({
    supabase,
    schoolId,
    termId,
    choices,
  });
  if (!preview.ok) return preview;
  if (!preview.preview.isLastTerm) {
    return {
      ok: false,
      message: "Promotions can only be applied in the last term of the academic year.",
    };
  }

  const admin = createSupabaseAdminClient();
  let promoted = 0;
  let repeated = 0;
  let graduated = 0;
  const failures: { learnerId: string; reason: string }[] = [];

  for (const row of preview.preview.rows) {
    if (row.outcome !== "promote" && row.outcome !== "repeat" && row.outcome !== "graduate") {
      continue;
    }
    try {
      if (row.outcome === "promote") {
        if (!row.targetClassId) {
          failures.push({ learnerId: row.learnerId, reason: "No target class" });
          continue;
        }
        const moved = await changePlacement({
          supabase,
          schoolId,
          userId,
          learnerId: row.learnerId,
          classId: row.targetClassId,
        });
        if (!moved.ok) {
          failures.push({ learnerId: row.learnerId, reason: moved.message });
          continue;
        }
        promoted += 1;
      } else if (row.outcome === "repeat") {
        repeated += 1;
      } else {
        const { error } = await supabase
          .from("learners")
          .update({ status: "inactive" })
          .eq("id", row.learnerId)
          .eq("school_id", schoolId);
        if (error) {
          failures.push({ learnerId: row.learnerId, reason: "Could not mark the learner inactive" });
          continue;
        }
        graduated += 1;
      }

      const { error: markError } = await admin
        .from("report_cards")
        .update({
          promotion_applied_at: new Date().toISOString(),
          promotion_applied_class_id:
            row.outcome === "graduate" ? null : row.targetClassId,
        })
        .eq("id", row.reportCardId)
        .eq("school_id", schoolId)
        .is("promotion_applied_at", null);
      if (markError) {
        failures.push({
          learnerId: row.learnerId,
          reason: "The action ran but the report card could not be marked applied",
        });
      }
    } catch {
      failures.push({ learnerId: row.learnerId, reason: "Unexpected error" });
    }
  }

  await admin.from("audit_events").insert({
    school_id: schoolId,
    actor_user_id: userId,
    action: "promotions_applied",
    target_table: "report_cards",
    target_id: null,
    details: {
      termId,
      promoted,
      repeated,
      graduated,
      failed: failures.length,
      failedLearnerIds: failures.map((failure) => failure.learnerId),
    },
  });

  return {
    ok: true,
    result: { promoted, repeated, graduated, failed: failures.length, failures },
  };
}
