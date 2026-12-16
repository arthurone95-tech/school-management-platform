import "server-only";

import { resolveReportRecipient } from "@/lib/support/contact";

/**
 * Email delivery for technical issue reports (D-048).
 *
 * Delivery goes through Resend's HTTPS API, which keeps production code free of
 * a mail-SMTP dependency. The API key is server-only. When it is absent the
 * report is still stored by the caller and this helper reports that delivery was
 * not configured, so an administrator never loses a report to a mail failure.
 *
 * In Resend's test mode the default sender can deliver only to the account
 * owner's address; once a domain is verified, set `REPORT_FROM_EMAIL` to an
 * address on that domain.
 */

const RESEND_ENDPOINT = "https://api.resend.com/emails";
const DEFAULT_FROM = "School Management Platform <onboarding@resend.dev>";
const REQUEST_TIMEOUT_MS = 10000;

export type SendReportEmailResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: "not_configured" | "provider_error" };

export interface SupportReportEmail {
  readonly schoolName: string;
  readonly schoolId: string;
  readonly reporterEmail: string | null;
  readonly reporterId: string;
  readonly issue: string;
  readonly affectedPage: string;
  readonly submittedAt: string;
}

function subjectFor(affectedPage: string): string {
  const short = affectedPage.length > 120 ? `${affectedPage.slice(0, 117)}...` : affectedPage;
  return `[School Platform] Technical report: ${short}`;
}

function bodyFor(report: SupportReportEmail): string {
  return [
    "A school administrator submitted a technical issue report.",
    "",
    `School: ${report.schoolName} (${report.schoolId})`,
    `Reported by: ${report.reporterEmail ?? "unknown email"} (${report.reporterId})`,
    `Page or screen: ${report.affectedPage}`,
    `Submitted at: ${report.submittedAt}`,
    "",
    "Issue:",
    report.issue,
    "",
    "This message was sent by the school management platform.",
  ].join("\n");
}

export async function sendSupportReportEmail(
  report: SupportReportEmail,
): Promise<SendReportEmailResult> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    return { ok: false, reason: "not_configured" };
  }

  const from = process.env.REPORT_FROM_EMAIL?.trim() || DEFAULT_FROM;
  const to = resolveReportRecipient();

  try {
    const response = await fetch(RESEND_ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [to],
        subject: subjectFor(report.affectedPage),
        text: bodyFor(report),
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    if (!response.ok) {
      // Never log the report body or the provider's response text: it can echo
      // request data. The route reports only that delivery failed.
      return { ok: false, reason: "provider_error" };
    }

    return { ok: true };
  } catch {
    return { ok: false, reason: "provider_error" };
  }
}
