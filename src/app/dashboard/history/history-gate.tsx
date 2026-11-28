import "server-only";

import { redirect } from "next/navigation";
import { connection } from "next/server";

import { loadStaffContext } from "@/lib/server/staff-context";
import { createSupabaseServerClient } from "@/lib/supabase/server";

import { HistoryClient } from "./history-client";

export async function HistoryGate() {
  await connection();

  const supabase = await createSupabaseServerClient();
  const context = await loadStaffContext(supabase);
  if (!context) {
    redirect("/sign-in");
  }

  const canReadAudit = await context.hasPermission("audit.read");
  if (!canReadAudit) {
    redirect("/dashboard");
  }

  return <HistoryClient />;
}
