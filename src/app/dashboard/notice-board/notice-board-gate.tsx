import "server-only";

import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { Alert } from "@/components/ui/alert";
import { NoticeBoard } from "@/components/notices/notice-board";
import { loadStaffContext } from "@/lib/server/staff-context";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/** Session and permission gate for the staff Notice Board workspace. */
export async function NoticeBoardGate({
  initialCategory,
}: {
  readonly initialCategory?: string;
}) {
  await connection();

  const supabase = await createSupabaseServerClient();
  const context = await loadStaffContext(supabase);
  if (!context) {
    redirect("/sign-in");
  }

  const canManage = await context.hasPermission("notice.manage");
  const canRead = canManage || (await context.hasPermission("notice.read"));

  if (!canRead) {
    return (
      <div className="dashboard-shell stack">
        <Alert variant="info">Your role cannot view the notice board.</Alert>
        <Link href="/dashboard" className="link">
          Back to dashboard
        </Link>
      </div>
    );
  }

  const category =
    initialCategory === "event" || initialCategory === "events"
      ? "event"
      : initialCategory === "announcement" ||
          initialCategory === "announcements"
        ? "announcement"
        : "news";

  return (
    <NoticeBoard
      basePath="/api/staff/notices"
      canManage={canManage}
      heading="Notice Board"
      description="School news, announcements and events in one place."
      initialCategory={category}
    />
  );
}
