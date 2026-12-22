/** Shared client-side shapes for the owner console. */

export interface OwnerSchool {
  readonly id: string;
  readonly name: string;
  readonly code: string;
  readonly planName: string;
  readonly learnerLimit: number | null;
  readonly subscriptionStatus: string;
  readonly licenceExpiresOn: string | null;
  readonly readOnly: boolean;
  readonly activeLearnerCount: number;
  readonly totalLearnerCount: number;
  readonly primaryPhone: string | null;
  readonly physicalAddress: string | null;
}

export type OwnerSchoolsResult =
  | { readonly ok: true; readonly schools: OwnerSchool[] }
  | { readonly ok: false; readonly error: string };

export async function fetchOwnerSchools(): Promise<OwnerSchoolsResult> {
  try {
    const response = await fetch("/api/owner/schools", { cache: "no-store" });
    const data = (await response.json().catch(() => ({}))) as {
      readonly ok?: boolean;
      readonly error?: string;
      readonly schools?: OwnerSchool[];
    };
    if (!response.ok || data.ok !== true) {
      return { ok: false, error: data.error ?? "Could not load schools." };
    }
    return { ok: true, schools: data.schools ?? [] };
  } catch {
    return { ok: false, error: "Could not load schools." };
  }
}
