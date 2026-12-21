import type { Metadata } from "next";

import { ContactContent } from "@/components/contact/contact-content";

export const metadata: Metadata = {
  title: "Contact | School Management Platform",
  description: "How a school can ask to be onboarded to the platform.",
};

export default function ContactPage() {
  return (
    <main className="page" id="main">
      <div className="dashboard-shell stack policy">
        <ContactContent />
      </div>
    </main>
  );
}
