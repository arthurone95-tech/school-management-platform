import type {
  GesClassOption,
  GesLearnerResult,
  GesSheet,
  GesTermOption,
} from "@/lib/academics/ges-types";
import { utcToday } from "@/lib/dates";

export const NETWORK_MESSAGE =
  "We could not reach the server. Check your connection and try again.";

export interface ApiFailure {
  readonly ok: false;
  readonly error: string;
}

export type OptionsPayload = {
  readonly ok: true;
  readonly classes: readonly GesClassOption[];
  readonly terms: readonly GesTermOption[];
  readonly sheet: GesSheet | null;
};

export type SavePayload = {
  readonly ok: true;
  readonly sheet: GesSheet;
};

export type ScoreDraft = Record<
  string,
  { readonly classScore: string; readonly examScore: string }
>;

export function defaultTermId(terms: readonly GesTermOption[]): string {
  const today = utcToday();
  const current = terms.find(
    (term) =>
      term.isCurrent && term.startsOn <= today && term.endsOn >= today,
  );
  return current?.id ?? terms.find((term) => term.isCurrent)?.id ?? terms[0]?.id ?? "";
}

export async function readResponse<T>(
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

export async function loadOptions(
  mode: "ges_standard" | "custom",
  classId: string,
  termId: string,
): Promise<OptionsPayload | ApiFailure> {
  const params = new URLSearchParams();
  if (classId) params.set("classId", classId);
  if (termId) params.set("termId", termId);
  const endpoint =
    mode === "custom" ? "/api/staff/results/custom" : "/api/staff/results/ges";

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

export async function saveScores(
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
      },
    );
  } catch {
    return { ok: false, error: NETWORK_MESSAGE };
  }
  return readResponse<SavePayload>(response);
}

export function readComponent(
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
export function clampComponent(raw: string, max: number): string {
  if (raw.trim().length === 0) return "";
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return "";
  if (parsed < 0) return "0";
  if (parsed > max) return String(max);
  return raw;
}

export function draftFor(learner: GesLearnerResult): ScoreDraft {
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

export async function saveReportDetails(
  body: unknown,
): Promise<{ ok: true } | ApiFailure> {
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

export type SubmitResult =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly error: string;
      readonly missingFields?: readonly string[];
    };

export async function submitReportCard(body: unknown): Promise<SubmitResult> {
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
