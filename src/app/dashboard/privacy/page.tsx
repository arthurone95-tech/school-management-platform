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

        {/* ------------------------------ Privacy ------------------------------ */}
        <PolicySection title="Privacy - summary">
          <p>This is a short in-app summary. The full public notices are on the <Link className="link" href="/privacy" target="_blank" rel="noreferrer">Privacy notice</Link> and <Link className="link" href="/terms" target="_blank" rel="noreferrer">Terms of use</Link> pages (they open in a new tab so this page stays open).</p>
          <p>Each school controls the records it keeps. The platform processes data for the school and enforces school-by-school access on the server and in the database. Learner and guardian information is confidential and must not be included in technical support reports.</p>
        </PolicySection>
        <PolicySection title="Privacy - data and privacy tools">
          <p>School owners and administrators can export a learner&apos;s data and, for inactive learners, erase personal data from the learner profile. Erasure removes personal details and portal access but keeps non-identifying records needed for school administration.</p>
        </PolicySection>
        <PolicySection title="Privacy - contact">
          <p><strong>About a school record:</strong> contact the school office that holds the record.</p>
          <p><strong>About the platform:</strong> use <Link className="link" href="/dashboard/report-issue">Help &amp; Support</Link> or <Link className="link" href="/dashboard/contact">contact the platform team</Link>.</p>
          <p>Email: {emailMissing ? <span className="muted">{contact.email}</span> : <a className="link" href={`mailto:${contact.email}`}>{contact.email}</a>}</p>
          <p>Telephone: {phoneMissing ? <span className="muted">{contact.phone}</span> : <a className="link" href={`tel:${contact.phone.replace(/[^\d+]/g, "")}`}>{contact.phone}</a>}</p>
        </PolicySection>

        {/* ------------------------------- Terms ------------------------------- */}
        <h2 className="policy__heading">Terms of use</h2>
        <p className="policy__intro">Plain-language terms for schools using this platform. These are operational terms, not legal advice.</p>

        <PolicySection title="Terms - about the service">
          <p>The platform is a school administration tool provided to schools by the platform operator. It helps a school manage enrolment, classes, attendance, assessments, report cards and school communication. The service is provided for authorised school use only.</p>
        </PolicySection>

        <PolicySection title="Terms - school responsibility">
          <p>The school is responsible for the records it enters and keeps, for deciding which staff may have access, and for using the platform lawfully. The school must only register learners and staff when it has the authority to do so and, where required, the consent or other lawful basis needed for the information it records (including children&apos;s information and guardian contact details).</p>
          <p>The school must keep sign-in details private, remove access when a staff member should no longer have it, and tell the platform team promptly if it suspects unauthorised access.</p>
        </PolicySection>

        <PolicySection title="Terms - acceptable use">
          <ul className="policy__list">
            <li>Use the platform only for legitimate school administration.</li>
            <li>Do not try to access another school&apos;s data or bypass access controls.</li>
            <li>Do not enter information you are not authorised to record.</li>
            <li>Do not upload harmful files or misuse the service.</li>
            <li>Do not include learner or guardian personal information in technical support reports.</li>
          </ul>
        </PolicySection>

        <PolicySection title="Terms - data and privacy">
          <p>The school controls its school records; the platform operator processes them to provide the service. The <Link className="link" href="/privacy" target="_blank" rel="noreferrer">Privacy notice</Link> explains what information is held and how it is handled. A separate school agreement/data-processing acknowledgement may be required before a school uses the service.</p>
        </PolicySection>

        <PolicySection title="Terms - availability and changes">
          <p>The platform may change over time. Reasonable effort is made to keep it available and secure, but uninterrupted availability is not guaranteed. Important changes to these terms or the privacy notice will be shown in the service.</p>
        </PolicySection>

        <PolicySection title="Terms - suspension and ending access">
          <p>Access may be limited or suspended where needed to protect the service, other schools, or personal data, or where the school&apos;s agreement or payment terms are not met. A school may ask to stop using the service; export and erasure of personal data should be handled before offboarding as described in the operational documents.</p>
        </PolicySection>

        <PolicySection title="Terms - legal review">
          <p>These terms are a plain starting point and require review by a qualified Ghanaian lawyer before use with real schools. They do not constitute legal advice.</p>
          <p className="muted">Last reviewed: 21 December 2026.</p>
        </PolicySection>

        <PolicySection title="Terms - contact">
          <p>Questions about these terms: <Link className="link" href="/dashboard/contact">contact the platform team</Link>{emailMissing ? "." : (<> or email <a className="link" href={`mailto:${contact.email}`}>{contact.email}</a>.</>)}</p>
        </PolicySection>
      </div>
    </main>
  );
}
