import "server-only";

import { redirect } from "next/navigation";
import { connection } from "next/server";

import { loadStaffContext } from "@/lib/server/staff-context";
import { createSupabaseServerClient } from "@/lib/supabase/server";

import { ProfileClient } from "./profile-client";

/**
 * Session-gated half of the staff profile page. Same gate as the Staff list;
 * the page itself only views a record whose read endpoint repeats the
 * `member.manage` check on the caller's own school.
 */
export async function ProfileGate() {
  await connection();

  const supabase = await createSupabaseServerClient();
  const context = await loadStaffContext(supabase);
  if (!context) {
    redirect("/sign-in");
  }

  const [canManageMembers, canManageAssignments] = await Promise.all([
    context.hasPermission("member.manage"),
    context.hasPermission("assignment.manage"),
  ]);

  if (!canManageMembers && !canManageAssignments) {
    redirect("/dashboard");
  }

  return (
    <ProfileClient
      schoolName={context.schoolName}
      canManageMembers={canManageMembers}
      canManageAssignments={canManageAssignments}
    />
  );
}
