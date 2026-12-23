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

  const [canRead, canCorrect, canPortalManage, canExport, canErase] =
    await Promise.all([
      context.hasPermission("learner.read"),
      context.hasPermission("learner.update"),
      context.hasPermission("learner.portal.manage"),
      context.hasPermission("learner.export"),
      context.hasPermission("learner.erase"),
    ]);

  if (!canRead && !canCorrect && !canPortalManage && !canExport && !canErase) {
    redirect("/dashboard");
  }

  return (
    <ProfileClient
      schoolName={context.schoolName}
      canRead={canRead}
      canCorrect={canCorrect}
      canPortalManage={canPortalManage}
      canExport={canExport}
      canErase={canErase}
    />
  );
}
