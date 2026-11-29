import "server-only";

import { redirect } from "next/navigation";
import { connection } from "next/server";

import { loadStaffContext } from "@/lib/server/staff-context";
import { createSupabaseServerClient } from "@/lib/supabase/server";

import { ProfileClient } from "./profile-client";

/**
 * Session-gated half of the student profile page. Same gate as the Students
 * list; it only resolves the three permissions the profile screen needs.
 */
export async function ProfileGate() {
  await connection();

  const supabase = await createSupabaseServerClient();
  const context = await loadStaffContext(supabase);
  if (!context) {
    redirect("/sign-in");
  }

  const [canRead, canCorrect, canPortalManage] = await Promise.all([
    context.hasPermission("learner.read"),
    context.hasPermission("learner.update"),
    context.hasPermission("learner.portal.manage"),
  ]);

  return (
    <ProfileClient
      schoolName={context.schoolName}
      canRead={canRead}
      canCorrect={canCorrect}
      canPortalManage={canPortalManage}
    />
  );
}
