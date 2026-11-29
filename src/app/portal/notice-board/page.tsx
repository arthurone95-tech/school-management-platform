import type { Metadata } from "next";

import { NoticeBoard } from "@/components/notices/notice-board";

export const metadata: Metadata = {
  title: "Notice Board | Student portal",
};

/** Read-only student Notice Board. Audience filtering is enforced by the API and RLS. */
export default function PortalNoticeBoardPage() {
  return (
    <main className="page" id="main">
      <NoticeBoard
        basePath="/api/portal/notices"
        canManage={false}
        heading="Notice Board"
        description="News, announcements and events shared with you by the school."
      />
    </main>
  );
}
