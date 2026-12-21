import "server-only";

import type { createSupabaseServerClient } from "@/lib/supabase/server";

export const CURRENT_TERMS_VERSION = "2026-12-21";
export const CURRENT_DATA_PROCESSING_VERSION = "2026-12-21";

export interface AgreementStatus {
  readonly termsAccepted: boolean;
  readonly dataProcessingAccepted: boolean;
  readonly needsAcceptance: boolean;
}

type Db = Awaited<ReturnType<typeof createSupabaseServerClient>>;

export async function getAgreementStatus(
  db: Db,
  schoolId: string,
): Promise<AgreementStatus> {
  const { data, error } = await db
    .from("school_agreements")
    .select("agreement_key, version")
    .eq("school_id", schoolId)
    .in("agreement_key", ["terms", "data_processing"]);

  if (error || !data) {
    // Fail closed for the gate: if we cannot confirm acceptance, ask again.
    return { termsAccepted: false, dataProcessingAccepted: false, needsAcceptance: true };
  }

  const termsAccepted = data.some(
    (r) => r.agreement_key === "terms" && r.version === CURRENT_TERMS_VERSION,
  );
  const dataProcessingAccepted = data.some(
    (r) =>
      r.agreement_key === "data_processing" &&
      r.version === CURRENT_DATA_PROCESSING_VERSION,
  );
  return {
    termsAccepted,
    dataProcessingAccepted,
    needsAcceptance: !(termsAccepted && dataProcessingAccepted),
  };
}
