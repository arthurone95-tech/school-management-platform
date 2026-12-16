import type { Metadata } from "next";
import type { ReactNode } from "react";

import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { resolveSupportContact } from "@/lib/support/contact";

export const metadata: Metadata = {
  title: "Privacy and terms | School Management Platform",
  description:
    "How the school management platform collects, uses and protects school data.",
};

/**
 * Plain-language privacy and terms summary for the people who use the platform.
 *
 * It describes what the application actually does today. It is not legal advice
 * and it does not claim regulatory compliance: the Ghana Data Protection Act,
 * 2012 (Act 843) review in docs/SECURITY_AND_PRIVACY.md 5 is still outstanding,
 * and the school remains responsible for confirming its own lawful basis and
 * retention rules.
 */

function PolicySection({
  title,
  children,
}: {
  readonly title: string;
  readonly children: ReactNode;
}) {
  return (
    <Card>
      <CardHeader title={title} />
      <CardBody>
        <div className="policy__body">{children}</div>
      </CardBody>
    </Card>
  );
}

export default function PrivacyPage() {
  const contact = resolveSupportContact();

  return (
    <main className="page" id="main">
      <div className="dashboard-shell stack policy">
        <PageHeader
          title="Privacy and terms"
          description="How this platform handles school, staff and learner information."
        />

        <PolicySection title="Who is responsible">
          <p>
            The platform operator provides and maintains the software. Each
            school controls the records it keeps in the platform: it decides what
            to record, who may see it, and how long it is kept. Schools share the
            service but not their data; one school&apos;s records are visible only
            to that school&apos;s authorised users.
          </p>
          <p>
            This page is a plain-language operational summary, not legal advice.
            Read it alongside your school&apos;s own data-protection policy.
          </p>
        </PolicySection>

        <PolicySection title="What the platform records">
          <ul className="policy__list">
            <li>
              <strong>School and account details:</strong> the school name and
              profile, staff names, email addresses, roles and account status.
            </li>
            <li>
              <strong>Learner records:</strong> names, registration numbers,
              dates of birth, gender, residential address and guardian contact
              details that the school chooses to record, together with class
              placements and enrolment status.
            </li>
            <li>
              <strong>Attendance and academic records:</strong> attendance marks,
              assessments, scores, grading settings and report cards.
            </li>
            <li>
              <strong>School communications:</strong> notices and academic
              calendar entries created by the school.
            </li>
            <li>
              <strong>Administrative history:</strong> a record of important
              changes, such as who changed a class, a result or a staff account,
              so that actions can be reviewed.
            </li>
            <li>
              <strong>Technical issue reports:</strong> a school administrator may
              send the platform team a description of a technical problem and the
              page where it happened. These reports are stored for that
              school&apos;s administrators and are emailed to the platform team
              through a mail-delivery provider. They must not contain learner or
              guardian information.
            </li>
          </ul>
        </PolicySection>

        <PolicySection title="Why the information is used">
          <p>
            The information is used to run the school&apos;s own administration:
            enrolling learners, recording attendance and results, producing
            report cards, managing staff access and communicating with the
            school community. The school decides what it records and for how
            long; the platform provides the tool.
          </p>
          <p>
            The platform does not currently send learner data to advertising or
            analytics services. Technical information is used to operate, secure
            and improve the service.
          </p>
        </PolicySection>

        <PolicySection title="Who can see the information">
          <p>
            Access follows the user&apos;s role within one school. A teacher sees
            the classes and records their role allows; a school administrator
            sees the school-wide records needed to run the school. Staff at one
            school cannot see another school&apos;s data, and a signed-in account
            is not by itself permission to read every record.
          </p>
          <p>
            These limits are enforced on the server and in the database, not only
            by hiding links or buttons.
          </p>
        </PolicySection>

        <PolicySection title="How long records are kept">
          <p>
            Records are kept for as long as the school needs them for its
            educational and administrative purposes. Leaving a class or a school
            is recorded as a change of status rather than an automatic deletion,
            because attendance, assessment and financial records may need to be
            retained.
          </p>
          <p>
            Your school&apos;s retention rules and any legal retention
            obligations determine when a record may be deleted. No retention
            period is invented by the platform.
          </p>
        </PolicySection>

        <PolicySection title="Rights of learners, guardians and staff">
          <p>
            This section is for learners, parents or guardians, and staff asking
            about their own information.
          </p>
          <ul className="policy__list">
            <li>
              <strong>Access:</strong> ask the school office for a copy of the
              personal information the school holds about you or your child.
            </li>
            <li>
              <strong>Correction:</strong> ask the school office to correct
              information that is inaccurate or incomplete.
            </li>
            <li>
              <strong>Objection and deletion:</strong> ask the school office about
              objecting to certain uses or deleting information. Some records
              must be kept to meet educational or legal obligations, so a request
              may not always be granted in full.
            </li>
          </ul>
          <p>
            The school office is responsible for the records and decides what can
            be changed or removed. School administrators who receive such a
            request should follow their school&apos;s own data-protection
            procedure.
          </p>
        </PolicySection>

        <PolicySection title="How information is protected">
          <p>
            Access is limited by role and by school, sessions are authenticated,
            and sensitive changes are recorded. Data in transit is protected by
            the hosting provider&apos;s transport security.
          </p>
          <p>
            No internet service can promise absolute security. If you believe
            information has been exposed, tell the school&apos;s leadership and
            the platform team promptly so the incident can be investigated.
          </p>
        </PolicySection>

        <PolicySection title="Children&apos;s information">
          <p>
            Most of the information in the platform is about children. It is
            treated as confidential, is visible only to the school staff who need
            it for their role, and must not be included in technical issue
            reports or shared outside the school without authorisation.
          </p>
        </PolicySection>

        <PolicySection title="Changes to this notice">
          <p>
            This notice will be updated as the platform changes and when the
            outstanding legal review is completed. The date below shows when it
            was last reviewed.
          </p>
          <p className="muted">Last reviewed: 11 December 2026.</p>
        </PolicySection>

        <PolicySection title="Contact">
          <p>
            <strong>About a school record:</strong> contact the school office
            that holds the record. The platform team cannot change a school&apos;s
            records on your behalf.
          </p>
          <p>
            <strong>About the platform:</strong> school administrators can use
            the <a className="link" href="/dashboard/report-issue">Help &amp; Support</a>{" "}
            page, or contact the platform team directly:
          </p>
          <p>
            Email:{" "}
            <a className="link" href={`mailto:${contact.email}`}>
              {contact.email}
            </a>
          </p>
          <p>
            Telephone:{" "}
            <a className="link" href={`tel:${contact.phone}`}>
              {contact.phone}
            </a>
          </p>
        </PolicySection>

        <PolicySection title="Legal review">
          <p>
            The project&apos;s security and privacy requirements call for a
            review of the Ghana Data Protection Act, 2012 (Act 843) and any other
            applicable obligations before production use. That review is
            outstanding, so this page must not be read as a statement of legal
            compliance.
          </p>
        </PolicySection>
      </div>
    </main>
  );
}
