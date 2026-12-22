import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";

import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { resolveSupportContact } from "@/lib/config/support";

export const metadata: Metadata = {
  title: "Privacy and terms | School Management Platform",
  description: "How the school management platform collects, uses and protects school data.",
};

function PolicySection({ title, children }: { readonly title: string; readonly children: ReactNode }) {
  return (
    <Card><CardHeader title={title} /><CardBody><div className="policy__body">{children}</div></CardBody></Card>
  );
}

export default function PrivacyPage() {
  const contact = resolveSupportContact();
  const emailMissing = contact.email === "Contact details not set up yet";
  const phoneMissing = contact.phone === "Contact details not set up yet";
  return (
    <main className="page" id="main">
      <div className="dashboard-shell stack policy">
        <PageHeader title="Privacy and terms" description="How this platform handles school, staff and learner information." />
        <PolicySection title="Summary">
          <p>This is a short in-app summary. The full public notices are on the <Link className="link" href="/privacy" target="_blank" rel="noreferrer">Privacy notice</Link> and <Link className="link" href="/terms" target="_blank" rel="noreferrer">Terms of use</Link> pages (they open in a new tab so this page stays open).</p>
          <p>Each school controls the records it keeps. The platform processes data for the school and enforces school-by-school access on the server and in the database. Learner and guardian information is confidential and must not be included in technical support reports.</p>
        </PolicySection>
        <PolicySection title="Data and privacy tools">
          <p>School owners and administrators can export a learner&apos;s data and, for inactive learners, erase personal data from the learner profile. Erasure removes personal details and portal access but keeps non-identifying records needed for school administration.</p>
        </PolicySection>
        <PolicySection title="Contact">
          <p><strong>About a school record:</strong> contact the school office that holds the record.</p>
          <p><strong>About the platform:</strong> use <Link className="link" href="/dashboard/report-issue">Help &amp; Support</Link> or <Link className="link" href="/contact">contact the platform team</Link>.</p>
          <p>Email: {emailMissing ? <span className="muted">{contact.email}</span> : <a className="link" href={`mailto:${contact.email}`}>{contact.email}</a>}</p>
          <p>Telephone: {phoneMissing ? <span className="muted">{contact.phone}</span> : <a className="link" href={`tel:${contact.phone.replace(/[^\d+]/g, "")}`}>{contact.phone}</a>}</p>
        </PolicySection>
      </div>
    </main>
  );
}
