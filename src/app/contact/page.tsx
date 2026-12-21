import type { Metadata } from "next";
import Link from "next/link";

import { Alert } from "@/components/ui/alert";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { resolveSupportContact } from "@/lib/config/support";

export const metadata: Metadata = {
  title: "Contact | School Management Platform",
  description: "How a school can ask to be onboarded to the platform.",
};

function digits(value: string): string {
  return value.replace(/[^\d+]/g, "");
}

function waLink(value: string): string {
  const d = digits(value).replace(/^\+/, "");
  return d ? `https://wa.me/${d}` : "#";
}

export default function ContactPage() {
  const contact = resolveSupportContact();
  const missing = contact.email === "Contact details not set up yet";

  return (
    <main className="page" id="main">
      <div className="dashboard-shell stack policy">
        <PageHeader
          title="Contact the platform team"
          description="How a school asks to be set up on the platform. There is no public sign-up form."
        />

        {missing ? (
          <Alert variant="warning">
            Contact details are not fully set up yet. Please try again later.
          </Alert>
        ) : null}

        <Card>
          <CardHeader title="Start with a conversation" />
          <CardBody className="stack stack--sm">
            <p>
              Schools are onboarded by the platform team, one school at a time.
              To ask about getting your school set up, contact us by email or
              WhatsApp. We will confirm the right contact person for your school
              before any school workspace is created.
            </p>
            <p>
              <strong>Email:</strong>{" "}
              {contact.email === "Contact details not set up yet" ? (
                <span className="muted">{contact.email}</span>
              ) : (
                <a className="link" href={`mailto:${contact.email}`}>
                  {contact.email}
                </a>
              )}
            </p>
            <p>
              <strong>Telephone:</strong>{" "}
              {contact.phone === "Contact details not set up yet" ? (
                <span className="muted">{contact.phone}</span>
              ) : (
                <a className="link" href={`tel:${digits(contact.phone)}`}>
                  {contact.phone}
                </a>
              )}
            </p>
            <p>
              <strong>WhatsApp:</strong>{" "}
              {contact.whatsapp === "Contact details not set up yet" ? (
                <span className="muted">{contact.whatsapp}</span>
              ) : (
                <a className="link" href={waLink(contact.whatsapp)}>
                  {contact.whatsapp}
                </a>
              )}
            </p>
            <p className="muted">
              Please do not send learner, guardian or staff personal information
              by email or WhatsApp. We will tell you the safe way to share
              details once your school is being onboarded.
            </p>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Already using the platform?" />
          <CardBody className="stack stack--sm">
            <p>
              Staff sign in at <Link className="link" href="/sign-in">/sign-in</Link>.
              Students and parents use the <Link className="link" href="/portal/sign-in">student portal</Link>.
              If you are a school administrator and something is not working,
              use the Help &amp; Support page inside the dashboard after you sign in.
            </p>
          </CardBody>
        </Card>
      </div>
    </main>
  );
}
