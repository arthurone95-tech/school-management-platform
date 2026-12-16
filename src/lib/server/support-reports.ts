import "server-only";

import type { createSupabaseServerClient } from "@/lib/supabase/server";

type ServerClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;

/**
 * Technical issue reports (D-048).
 *
 * The school and the submitting user are always resolved from the verified
 * session by the API route and passed in here. Nothing in this module reads a
 * school id or user id from the request body, so a caller cannot file a report
 * into another school or on another administrator's behalf.
 */

export interface SupportReportInput {
  readonly issue: string;
  readonly affectedPage: string;
}

export type ParsedSupportReport =
  | { readonly ok: true; readonly value: SupportReportInput }
  | { readonly ok: false; readonly message: string };

const MIN_ISSUE_LENGTH = 10;
const MAX_ISSUE_LENGTH = 5000;
const MAX_PAGE_LENGTH = 200;

/** Validates the report body. Lengths mirror the database constraints. */
export function parseSupportReportInput(body: unknown): ParsedSupportReport {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return { ok: false, message: "Invalid request body." };
  }

  const record = body as Record<string, unknown>;
  const issue = typeof record.issue === "string" ? record.issue.trim() : "";
  const affectedPage =
    typeof record.affectedPage === "string" ? record.affectedPage.trim() : "";

  if (issue.length < MIN_ISSUE_LENGTH) {
    return {
      ok: false,
      message: `Describe the issue in at least ${MIN_ISSUE_LENGTH} characters.`,
    };
  }
  if (issue.length > MAX_ISSUE_LENGTH) {
    return {
      ok: false,
      message: `The issue description must be ${MAX_ISSUE_LENGTH} characters or fewer.`,
    };
  }
  if (affectedPage.length === 0) {
    return { ok: false, message: "Name the page or screen where it happened." };
  }
  if (affectedPage.length > MAX_PAGE_LENGTH) {
    return {
      ok: false,
      message: `The page name must be ${MAX_PAGE_LENGTH} characters or fewer.`,
    };
  }

  return { ok: true, value: { issue, affectedPage } };
}

export type CreateSupportReportResult =
  | { readonly ok: true; readonly id: string }
  | { readonly ok: false; readonly message: string };

export async function createSupportReport(input: {
  readonly supabase: ServerClient;
  readonly schoolId: string;
  readonly createdBy: string;
  readonly report: SupportReportInput;
}): Promise<CreateSupportReportResult> {
  const { data, error } = await input.supabase
    .from("support_reports")
    .insert({
      school_id: input.schoolId,
      created_by: input.createdBy,
      issue: input.report.issue,
      affected_page: input.report.affectedPage,
    })
    .select("id")
    .maybeSingle<{ id: string }>();

  if (error || !data) {
    return {
      ok: false,
      message: "The report could not be saved. Please try again.",
    };
  }

  return { ok: true, id: data.id };
}
