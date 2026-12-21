"use client";

import { useState, type FormEvent } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { TextField, TextareaField } from "@/components/ui/form";
import { PageHeader } from "@/components/ui/page-header";

const MIN_ISSUE_LENGTH = 10;
const MAX_ISSUE_LENGTH = 5000;
const MAX_PAGE_LENGTH = 200;

interface FieldErrors {
  issue?: string;
  affectedPage?: string;
}

export interface ReportIssueClientProps {
  readonly supportEmail: string;
  readonly supportPhone: string;
  readonly supportWhatsapp: string;
}

/**
 * Administrator help and support page (D-048).
 *
 * Contact details come first, so an administrator who cannot use the form can
 * still reach the platform team. The form stays on screen after a failure so the
 * report can be retried, and a successful submission shows a static
 * confirmation rather than redirecting or animating the page away.
 */
export function ReportIssueClient({
  supportEmail,
  supportPhone,
  supportWhatsapp,
}: ReportIssueClientProps) {
  const emailMissing = supportEmail === "Contact details not set up yet";
  const phoneMissing = supportPhone === "Contact details not set up yet";
  const whatsappMissing = supportWhatsapp === "Contact details not set up yet";
  const whatsappDigits = supportWhatsapp.replace(/[^\d]/g, "");
  const [issue, setIssue] = useState("");
  const [affectedPage, setAffectedPage] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [notified, setNotified] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    const nextErrors: FieldErrors = {};
    if (issue.trim().length < MIN_ISSUE_LENGTH) {
      nextErrors.issue = `Describe the issue in at least ${MIN_ISSUE_LENGTH} characters.`;
    }
    if (affectedPage.trim().length === 0) {
      nextErrors.affectedPage = "Name the page or screen where it happened.";
    }
    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      setError("Check the highlighted fields and try again.");
      setSubmitted(false);
      return;
    }

    setFieldErrors({});
    setError(null);
    setSubmitted(false);
    setSubmitting(true);

    try {
      const response = await fetch("/api/admin/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          issue: issue.trim(),
          affectedPage: affectedPage.trim(),
        }),
      });

      let data: { ok?: boolean; error?: string; notified?: boolean } = {};
      try {
        data = (await response.json()) as {
          ok?: boolean;
          error?: string;
          notified?: boolean;
        };
      } catch {
        // A non-JSON response is handled by the generic message below.
      }

      if (!response.ok || data.ok !== true) {
        setError(
          data.error ?? "The report could not be submitted. Please try again.",
        );
        return;
      }

      setNotified(data.notified === true);
      setSubmitted(true);
      setIssue("");
      setAffectedPage("");
    } catch {
      setError("Network error. Check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="dashboard-shell stack">
      <PageHeader
        title="Help & Support"
        description="Contact the platform team, or report a technical problem with the school management system."
      />

      {error ? <Alert variant="error">{error}</Alert> : null}
      {submitted && notified ? (
        <Alert variant="success">
          Report submitted and emailed to the platform team. You can submit
          another report below if needed.
        </Alert>
      ) : null}
      {submitted && !notified ? (
        <Alert variant="warning">
          Report saved for your school, but the email notification could not be
          sent. Please also contact the platform team using the details above.
        </Alert>
      ) : null}

      <Card>
        <CardHeader
          title="Contact support"
          description="Use these details if you need help or cannot use the report form."
        />
        <CardBody className="stack stack--sm">
          <p>
            Telephone:{" "}
            {phoneMissing ? (
              <span className="muted">{supportPhone}</span>
            ) : (
              <a className="link" href={`tel:${supportPhone.replace(/[^\d+]/g, "")}`}>
                {supportPhone}
              </a>
            )}
          </p>
          <p>
            Email:{" "}
            {emailMissing ? (
              <span className="muted">{supportEmail}</span>
            ) : (
              <a className="link" href={`mailto:${supportEmail}`}>
                {supportEmail}
              </a>
            )}
          </p>
          <p>
            WhatsApp:{" "}
            {whatsappMissing ? (
              <span className="muted">{supportWhatsapp}</span>
            ) : (
              <a
                className="link"
                href={`https://wa.me/${whatsappDigits}`}
                target="_blank"
                rel="noreferrer"
              >
                {supportWhatsapp}
              </a>
            )}
          </p>
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Report a technical issue"
          description="Describe what you saw and what you were doing. Do not include personal student information."
        />
        <CardBody>
          <form className="stack" onSubmit={handleSubmit} noValidate>
            <TextareaField
              label="Issue description"
              required
              rows={6}
              maxLength={MAX_ISSUE_LENGTH}
              value={issue}
              onChange={(event) => setIssue(event.target.value)}
              hint={`Include the exact steps or message you saw. At least ${MIN_ISSUE_LENGTH} characters.`}
              error={fieldErrors.issue ?? null}
            />

            <TextField
              label="Page or screen"
              required
              maxLength={MAX_PAGE_LENGTH}
              value={affectedPage}
              onChange={(event) => setAffectedPage(event.target.value)}
              hint="For example: Academics → Examinations."
              error={fieldErrors.affectedPage ?? null}
            />

            <div className="cluster cluster--end">
              <Button type="submit" loading={submitting}>
                {submitting ? "Submitting…" : "Submit report"}
              </Button>
            </div>
          </form>
        </CardBody>
      </Card>
    </div>
  );
}
