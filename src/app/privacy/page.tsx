import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";

import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { resolveSupportContact } from "@/lib/config/support";

export const metadata: Metadata = {
  title: "Privacy | School Management Platform",
  description: "How the school management platform handles school data.",
};

function Section({ title, children }: { readonly title: string; readonly children: ReactNode }) {
  return (
    <Card>
      <CardHeader title={title} />
      <CardBody><div className="policy__body">{children}</div></CardBody>
    </Card>
  );
}

export default function PrivacyPage() {
  const contact = resolveSupportContact();
  const emailMissing = contact.email === "Contact details not set up yet";
  const phoneMissing = contact.phone === "Contact details not set up yet";
  return (
    <main className="page" id="main">
      <div className="dashboard-shell stack policy">
        <PageHeader title="Privacy notice" description="Plain-language information about how this platform handles school, staff, learner and guardian information." />
        <Section title="Who is responsible">
          <p>Each school controls the records it keeps in the platform. The school decides what to record, who on its staff may use it, and how long it is kept. The platform operator provides and maintains the software and processes information on the school&apos;s behalf so the school can run its administration.</p>
          <p>Schools share the same service but not their data. One school&apos;s records are visible only to that school&apos;s authorised users. This page is an operational summary, not legal advice. Read it with the school&apos;s own notice and the <Link className="link" href="/terms">Terms of use</Link>.</p>
        </Section>
        <Section title="What information is held">
          <ul className="policy__list">
            <li><strong>School and staff account details:</strong> school name and profile, staff names, email addresses, roles, account status and sign-in history.</li>
            <li><strong>Learner records:</strong> names, registration numbers, dates of birth, gender, residential address, guardian contact details, optional student email, class placements and enrolment status that the school chooses to record.</li>
            <li><strong>Health notes:</strong> an optional health/medical status note a school may record for internal care. This is sensitive information, shown only inside the school to authorised staff, and not printed on report cards.</li>
            <li><strong>Attendance and academic records:</strong> attendance marks, assessments, scores, grading settings, report cards and related comments.</li>
            <li><strong>School communications:</strong> notices and academic calendar entries created by the school.</li>
            <li><strong>Administrative history:</strong> a record of important changes (for example who changed a class, result or account). Audit records store identifiers and changed field names, not copies of personal values.</li>
            <li><strong>Technical issue reports:</strong> an administrator may send a description of a technical problem and the page where it happened. Reports must not contain learner or guardian information.</li>
          </ul>
        </Section>
        <Section title="Why the information is used">
          <p>The information is used to run the school&apos;s own administration: enrolling learners, recording attendance and results, producing report cards, managing staff access and communicating within the school. The platform is not used to advertise to learners or sell learner data.</p>
        </Section>
        <Section title="Who can see the information">
          <p>Access follows the user&apos;s role within one school. A teacher sees the classes and records their role allows; a school administrator or owner sees school-wide records needed to run the school. Staff at one school cannot see another school&apos;s data, and a signed-in account is not by itself permission to read every record. These limits are enforced on the server and in the database, not only by hiding links or buttons. The platform operator does not use the application to read learner, guardian or teacher personal records.</p>
        </Section>
        <Section title="How long records are kept">
          <p>Records are kept for as long as the school needs them for its educational and administrative purposes. Leaving a class or school is recorded as a change of status, not an automatic deletion. When a learner&apos;s personal data is no longer needed, a school owner or administrator can erase the learner&apos;s personal details from the learner profile (for inactive learners). Erasure removes personal details but keeps non-identifying academic records where needed for school administration. The school&apos;s own retention rules and any legal obligations determine when erasure is appropriate.</p>
        </Section>
        <Section title="Rights and requests">
          <p>Learners, parents or guardians, and staff may ask the school office to see the personal information held about them or their child, correct information that is inaccurate or incomplete, and ask about erasure or objection where appropriate. Some records must be kept to meet educational or legal obligations, so a request may not be granted in full. The school office is responsible for handling these requests. The platform provides tools for authorised school users to export a learner&apos;s data and to erase personal data for inactive learners.</p>
        </Section>
        <Section title="How information is protected">
          <p>Access is limited by role and by school, sign-in is authenticated, sensitive changes are recorded, and data in transit is protected by the hosting provider&apos;s transport security. No internet service can promise absolute security. If you believe information has been exposed, tell the school&apos;s leadership and contact the platform team promptly.</p>
        </Section>
        <Section title="Services used to run the platform">
          <p>The platform runs on managed services used to host the application and store data. The current codebase uses Supabase (database, authentication and file storage) and a web hosting provider for the application. Technical issue-report emails, when configured, are sent through the configured email delivery service. The exact providers and locations must be confirmed in the deployment record before a real school is onboarded.</p>
        </Section>
        <Section title="Children&apos;s information">
          <p>Most records in the platform are about children. They are treated as confidential, visible only to school staff who need them for their role, and must not be included in technical issue reports or shared outside the school without authorisation.</p>
        </Section>
        <Section title="Changes and legal review">
          <p>This notice will be updated as the platform changes and when the outstanding legal review is completed. A review of the Ghana Data Protection Act, 2012 (Act 843) and other applicable obligations is still required before production use, so this page must not be read as a statement of legal compliance.</p>
          <p className="muted">Last reviewed: 21 December 2026.</p>
        </Section>
        <Section title="Contact">
          <p><strong>About a school record:</strong> contact the school office that holds the record. The platform team cannot change a school&apos;s records on your behalf.</p>
          <p><strong>About the platform:</strong> <Link className="link" href="/contact">Contact the platform team</Link>.</p>
          <p>Email: {emailMissing ? <span className="muted">{contact.email}</span> : <a className="link" href={`mailto:${contact.email}`}>{contact.email}</a>}</p>
          <p>Telephone: {phoneMissing ? <span className="muted">{contact.phone}</span> : <a className="link" href={`tel:${contact.phone.replace(/[^\d+]/g, "")}`}>{contact.phone}</a>}</p>
        </Section>
      </div>
    </main>
  );
}
