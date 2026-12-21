import type { Metadata } from "next";

import { ContactContent } from "@/components/contact/contact-content";

export const metadata: Metadata = {
  title: "Contact | School Management Platform",
};

/**
 * Signed-in contact page. It lives under /dashboard so the dashboard shell
 * (sidebar included) stays visible, unlike the public /contact page.
 */
export default function DashboardContactPage() {
  return (
    <main className="page" id="main">
      <div className="dashboard-shell stack policy">
        <ContactContent />
      </div>
    </main>
  );
}
