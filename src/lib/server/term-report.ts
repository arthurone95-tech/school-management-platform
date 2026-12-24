import "server-only";

import { getGesSheet } from "./ges-results";
import {
  REPORT_SIGNATURE_TTL_SECONDS,
  signedAssetUrl,
} from "@/lib/security/private-storage";
import type { createSupabaseServerClient } from "@/lib/supabase/server";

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
  readonly term: string | null;
  readonly academicYear: string | null;
  readonly nextTermBegins: string | null;
  readonly positionInClass: number | null;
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
  };
  readonly earlyYears: boolean;
}

export async function getTermReport(input: {
  readonly supabase: ServerClient;
  readonly schoolId: string;
  readonly learnerId: string;
  readonly termId: string;
  readonly today?: string;
}): Promise<TermReport | null> {
  const today = input.today ?? new Date().toISOString().slice(0, 10);

  const { data: school } = await input.supabase
    .from("schools")
    .select("name")
    .eq("id", input.schoolId)
    .maybeSingle<{ name: string }>();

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

  const result = await getGesSheet({
    supabase: input.supabase,
    schoolId: input.schoolId,
    classId: placementRow.class_id,
    termId: input.termId,
    mayRecord: false,
    today,
  });

  if (!result || !result.ok) return null;
  const sheet = result.sheet;

  const learner = sheet.learners.find((entry) => entry.learnerId === input.learnerId);
  if (!learner) return null;

  const { data: reportCard } = await input.supabase
    .from("report_cards")
    .select(
      "status, conduct, attitude, interest, teacher_remarks, headmaster_remark, promoted_to, promotion_decision, next_term_begins, attendance_present_override, attendance_total_override, fee_arrears, next_term_fee, total_balance, teacher_signature_url",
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
      ? (learner.subjects.length ? "Promoted" : null)
      : reportCard?.promotion_decision === "repeat"
        ? "Repeat"
        : reportCard?.promotion_decision === "graduate"
          ? "Graduated"
          : (reportCard?.promoted_to ?? null);

  const signedTeacherSignature = await signedAssetUrl(
    input.supabase,
    reportCard?.teacher_signature_url ?? null,
    REPORT_SIGNATURE_TTL_SECONDS,
  );

  return {
    schoolName: school?.name ?? "School",
    learnerName: `${learnerRow.first_name} ${learnerRow.last_name}`.trim(),
    className: sheet.className,
    term: sheet.termName,
    academicYear: sheet.academicYearName,
    nextTermBegins: reportCard?.next_term_begins ?? sheet.nextTermBegins,
    positionInClass: learner.position,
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
    bills: {
      arrears: reportCard?.fee_arrears ?? null,
      nextTermFee: reportCard?.next_term_fee ?? null,
      total: reportCard?.total_balance ?? null,
    },
    earlyYears: sheet.earlyYears,
  };
}