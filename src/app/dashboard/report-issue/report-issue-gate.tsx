import "server-only";

import { redirect } from "next/navigation";
import { connection } from "next/server";

import { loadStaffContext } from "@/lib/server/staff-context";
import { resolveSupportContact } from "@/lib/support/contact";
import { createSupabaseServerClient } from "@/lib/supabase/server";

import { ReportIssueClient } from "./report-issue-client";

/**
 * Session-gated half of the Help & Support page.
 *
 * Reporting is administrator-only (D-048): every other role is sent back to the
 * dashboard. This is a user-experience gate only; `POST /api/admin/reports`
 * repeats the identity, school and role checks, and Row Level Security is the
 * real boundary.
 *
 * Support contact details come from `resolveSupportContact`, which uses the
 * confirmed defaults in configuration. They are display values, never secrets.
 */
export async function ReportIssueGate() {
  await connection();

  const supabase = await createSupabaseServerClient();
  const context = await loadStaffContext(supabase);
  if (!context) {
    redirect("/sign-in");
  }
  if (context.role !== "school_administrator") {
    redirect("/dashboard");
  }

  const contact = resolveSupportContact();

  return (
    <ReportIssueClient
      supportEmail={contact.email}
      supportPhone={contact.phone}
    />
  );
}
