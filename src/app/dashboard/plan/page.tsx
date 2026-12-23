import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { loadStaffContext } from "@/lib/server/staff-context";
import { createSupabaseServerClient } from "@/lib/supabase/server";

import PlanClient from "./plan-client";

export const metadata: Metadata = {
  title: "Plan & usage | School Management Platform",
};

/**
 * Plan and usage is school administration, not a teacher page.
 *
 * `report.read` is the read-side permission owners and administrators hold; it
 * is allowed while a school is read-only, unlike `school.manage`. The licence
 * API applies the same permission, so the gate is not the only check.
 */
export default function PlanPage() {
  return (
    <Suspense
      fallback={
        <p className="muted" role="status">
          Loading plan…
        </p>
      }
    >
      <PlanGate />
    </Suspense>
  );
}

async function PlanGate() {
  await connection();

  const supabase = await createSupabaseServerClient();
  const context = await loadStaffContext(supabase);
  if (!context) {
    redirect("/sign-in");
  }
  if (!context.hasPermission("report.read")) {
    redirect("/dashboard");
  }

  return <PlanClient />;
}
