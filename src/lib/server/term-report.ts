import "server-only";

import { getGesSheet, type GesOptions, type RosterRow } from "./ges-results";
import {
  REPORT_SIGNATURE_TTL_SECONDS,
  signedAssetUrl,
} from "@/lib/security/private-storage";
import type { createSupabaseServerClient } from "@/lib/supabase/server";
import { nextClassName } from "@/lib/school/subjects";
type ServerClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;

export interface TermReportSubject {
  readonly name: string;
  readonly classScore: number | null;
  readonly examScore: number | null;
  readonly totalScore: number | null;
  readonly grade: string | null;
  readonly remarks: string | null;
  readonly position: number | null;
}

export interface TermReport {
  readonly schoolName: string;
  readonly learnerName: string;
  readonly className: string;
  readonly gesLevel: string | null;
  readonly term: string | null;
  readonly academicYear: string | null;
  readonly nextTermBegins: string | null;
  readonly positionInClass: number | null;
  readonly numberOnRoll: number;
  readonly subjects: readonly TermReportSubject[];
  readonly attendance: number | null;
  readonly totalDays: number | null;
  readonly conduct: string | null;
  readonly attitude: string | null;
  readonly interest: string | null;
  readonly teacherRemarks: string | null;
  readonly headTeacherRemarks: string | null;
  readonly reportStatus: "draft" | "confirmed" | undefined;
  readonly teacherSignatureUrl: string | null;
  readonly promotedTo: string | null;
  readonly bills: {
    readonly arrears: number | null;
    readonly nextTermFee: number | null;
    readonly total: number | null;
    readonly optionalItems: ReadonlyArray<{ readonly label: string; readonly amount: number | null }>;
  };
  readonly earlyYears: boolean;
}

/**
 * Builds the report card data for one learner and term.
 *
 * `trusted: true` is for callers that already authorized the read through a
 * separate check (the portal route uses `portal_my_report` first) and that run
 * with a service-role client where `auth.uid()` is null. In that mode the
 * options and roster are fetched directly instead of through the gated
 * `accessible_classes` and `class_roster` functions, which would otherwise
 * return nothing. The staff routes keep the default path where auth is live.
 */
export async function getTermReport(input: {
  readonly supabase: ServerClient;
  readonly schoolId: string;
  readonly learnerId: string;
  readonly termId: string;
  readonly today?: string;
  readonly trusted?: boolean;
}): Promise<TermReport | null> {
  const today = input.today ?? new Date().toISOString().slice(0, 10);
  const trusted = input.trusted ?? false;

  const { data: school } = await input.supabase
    .from("schools")
    .select("name, logo_url, headmaster_signature_url, bill_optional_items")
    .eq("id", input.schoolId)
    .maybeSingle<{ name: string; logo_url: string | null; headmaster_signature_url: string | null; bill_optional_items: unknown }>();

  // The class lives in learner_class_placements (open row), not on learners.
  const [{ data: learnerRow }, { data: placementRow }] = await Promise.all([
    input.supabase
      .from("learners")
      .select("id, first_name, last_name")
      .eq("id", input.learnerId)
      .eq("school_id", input.schoolId)
      .maybeSingle<{ id: string; first_name: string; last_name: string }>(),
    input.supabase
      .from("learner_class_placements")
      .select("class_id")
      .eq("school_id", input.schoolId)
      .eq("learner_id", input.learnerId)
      .is("ended_at", null)
      .maybeSingle<{ class_id: string }>(),
  ]);

  if (!learnerRow || !placementRow?.class_id) return null;
  const classId = placementRow.class_id;

  let options: GesOptions | undefined;
  let roster: RosterRow[] | undefined;

  if (trusted) {
    // Fetch the class, the school's terms and the class roster directly. The
    // admin client bypasses RLS, so this works even though auth.uid() is null.
    const [classResult, termsResult, placementResult] = await Promise.all([
      input.supabase
        .from("classes")
        .select("id, name, is_active, ges_level")
        .eq("id", classId)
        .eq("school_id", input.schoolId)
        .maybeSingle<{
          id: string;
          name: string;
          is_active: boolean;
          ges_level: string | null;
        }>(),
      input.supabase
        .from("terms")
        .select(
          "id, name, starts_on, ends_on, academic_year_id, is_current, academic_years ( name, is_current )",
        )
        .eq("school_id", input.schoolId),
      input.supabase
        .from("learner_class_placements")
        .select(
          "learner_id, learners ( registration_number, first_name, last_name, status )",
        )
        .eq("school_id", input.schoolId)
        .eq("class_id", classId)
        .is("ended_at", null),
    ]);

    if (!classResult.data || !termsResult.data) return null;

    const termRows = termsResult.data as unknown as Array<{
      id: string;
      name: string;
      starts_on: string;
      ends_on: string;
      academic_year_id: string;
      is_current: boolean;
      academic_years: { name: string; is_current: boolean } | null;
    }>;

    options = {
      classes: [
        {
          id: classResult.data.id,
          name: classResult.data.name,
          isActive: classResult.data.is_active,
          gesLevel: classResult.data.ges_level,
        },
      ],
      terms: termRows.map((row) => ({
        id: row.id,
        name: row.name,
        startsOn: row.starts_on,
        endsOn: row.ends_on,
        academicYearId: row.academic_year_id,
        academicYearName: row.academic_years?.name ?? "",
        isCurrent: row.academic_years?.is_current ?? false,
      })),
    };

    type PlacementRow = {
      learner_id: string;
      learners: {
        registration_number: string;
        first_name: string;
        last_name: string;
        status: string;
      } | null;
    };

    roster = ((placementResult.data ?? []) as unknown as PlacementRow[])
      .filter((row) => row.learners && row.learners.status === "active")
      .map((row) => ({
        learner_id: row.learner_id,
        registration_number: row.learners!.registration_number,
        full_name: `${row.learners!.first_name} ${row.learners!.last_name}`.trim(),
      }));
  }

  const result = await getGesSheet({
    supabase: input.supabase,
    schoolId: input.schoolId,
    classId,
    termId: input.termId,
    mayRecord: false,
    today,
    options,
    roster,
  });

  if (!result || !result.ok) return null;
  const sheet = result.sheet;

  const learner = sheet.learners.find((entry) => entry.learnerId === input.learnerId);
  if (!learner) return null;

  const { data: reportCard } = await input.supabase
    .from("report_cards")
    .select(
      "status, conduct, attitude, interest, teacher_remarks, headmaster_remark, promoted_to, promotion_decision, next_term_begins, attendance_present_override, attendance_total_override, fee_arrears, next_term_fee, total_balance, bill_item_1_amount, bill_item_2_amount, bill_item_3_amount, bill_item_4_amount, teacher_signature_url",
    )
    .eq("school_id", input.schoolId)
    .eq("learner_id", input.learnerId)
    .eq("term_id", input.termId)
    .maybeSingle<{
      status: string;
      conduct: string | null;
      attitude: string | null;
      interest: string | null;
      teacher_remarks: string | null;
      headmaster_remark: string | null;
      promoted_to: string | null;
      promotion_decision: string | null;
      next_term_begins: string | null;
      attendance_present_override: number | null;
      attendance_total_override: number | null;
      fee_arrears: number | null;
      next_term_fee: number | null;
      total_balance: number | null;
      bill_item_1_amount: number | null;
      bill_item_2_amount: number | null;
      bill_item_3_amount: number | null;
      bill_item_4_amount: number | null;
      teacher_signature_url: string | null;
    }>();

  const { data: attendance } = await input.supabase.rpc("term_attendance", {
    target_school_id: input.schoolId,
    target_learner_id: input.learnerId,
    target_term_id: input.termId,
  });

  const attendanceRow = Array.isArray(attendance) ? attendance[0] : attendance;
  const computedPresent = attendanceRow?.present ?? null;
  const computedTotal = attendanceRow?.total ?? null;

  const promotedText =
    reportCard?.promotion_decision === "promote"
      ? nextClassName(sheet.className)
      : reportCard?.promotion_decision === "repeat"
        ? sheet.className
        : reportCard?.promotion_decision === "pending"
          ? "-"
          : null;

  const signedTeacherSignature = await signedAssetUrl(
    input.supabase,
    reportCard?.teacher_signature_url ?? null,
    REPORT_SIGNATURE_TTL_SECONDS,
  );

  return {
    schoolName: school?.name ?? "School",
    learnerName: `${learnerRow.first_name} ${learnerRow.last_name}`.trim(),
    className: sheet.className,
    gesLevel: sheet.gesLevel ?? null,
    term: sheet.termName,
    academicYear: sheet.academicYearName,
    nextTermBegins: reportCard?.next_term_begins ?? sheet.nextTermBegins,
    positionInClass: learner.position,
    numberOnRoll: sheet.learners.length,
    subjects: learner.subjects.map((subject) => ({
      name: subject.subjectName,
      classScore: subject.classScore,
      examScore: subject.examScore,
      totalScore: subject.totalScore,
      grade: subject.grade ?? null,
      remarks: subject.proficiency ?? null,
      position: subject.position,
    })),
    attendance:
      reportCard?.attendance_present_override ?? computedPresent,
    totalDays: reportCard?.attendance_total_override ?? computedTotal,
    conduct: reportCard?.conduct ?? null,
    attitude: reportCard?.attitude ?? null,
    interest: reportCard?.interest ?? null,
    teacherRemarks: reportCard?.teacher_remarks ?? null,
    headTeacherRemarks: reportCard?.headmaster_remark ?? null,
    reportStatus:
      reportCard?.status === "confirmed" ? "confirmed" : "draft",
    teacherSignatureUrl: signedTeacherSignature,
    promotedTo: promotedText,
    bills: (() => {
      const defaults = ["School Fees", "Motivational Fees", "Maintenance Fees", "First Aid"];
      const raw = school?.bill_optional_items;
      const labels = Array.isArray(raw)
        ? raw.filter((v): v is string => typeof v === "string").map((v) => v.trim()).filter((v) => v.length > 0).slice(0, 4)
        : defaults;
      const amounts = [
        reportCard?.bill_item_1_amount ?? null,
        reportCard?.bill_item_2_amount ?? null,
        reportCard?.bill_item_3_amount ?? null,
        reportCard?.bill_item_4_amount ?? null,
      ];
      // Only configured slots are active. Amounts for removed slots are ignored.
      const optionalItems = [0, 1, 2, 3].map((i) => ({
        label: labels[i] ?? "",
        amount: labels[i] ? (amounts[i] ?? null) : null,
      }));
      const arrears = reportCard?.fee_arrears ?? null;
      const nextTermFee = reportCard?.next_term_fee ?? null;
      const hasAny = [arrears, nextTermFee, ...optionalItems.map((x) => x.amount)].some((v) => typeof v === "number");
      const total = hasAny
        ? Math.abs(arrears ?? 0) + (nextTermFee ?? 0) + optionalItems.reduce((sum, x) => sum + (typeof x.amount === "number" ? x.amount : 0), 0)
        : null;
      return { arrears, nextTermFee, total, optionalItems };
    })(),
    earlyYears: sheet.earlyYears,
  };
}