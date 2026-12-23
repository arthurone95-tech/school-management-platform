"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ChangePasswordCard } from "@/components/account/change-password-card";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Modal } from "@/components/ui/modal";
import {
  formatCalendarDate,
  formatDateTime,
} from "@/lib/domain/display";
import { classDisplayName } from "@/lib/school/subjects";
import type { LearnerDetail } from "@/lib/enrolment/types";

const NETWORK_MESSAGE =
  "We could not reach the server. Check your connection and try again.";

function fullName(learner: LearnerDetail): string {
  return `${learner.firstName} ${learner.lastName}`.trim();
}

function ProfileField({
  label,
  children,
}: {
  readonly label: string;
  readonly children: ReactNode;
}) {
  return (
    <div className="profile-field">
      <dt className="profile-field__label">{label}</dt>
      <dd className="profile-field__value">{children}</dd>
    </div>
  );
}

export function PortalAccountClient() {
  const [learner, setLearner] = useState<LearnerDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch("/api/portal/account", {
          headers: { Accept: "application/json" },
        });
        const body = (await response.json().catch(() => ({}))) as {
          readonly ok?: boolean;
          readonly error?: string;
          readonly learner?: LearnerDetail;
        };
        if (!cancelled) {
          if (response.ok && body.ok === true && body.learner) {
            setLearner(body.learner);
          } else {
            setError(body.error ?? "Your account could not be loaded.");
          }
        }
      } catch {
        if (!cancelled) setError(NETWORK_MESSAGE);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (loading) {
    return (
      <div className="dashboard-shell stack" aria-busy="true">
        <p className="muted" role="status">
          Loading your account…
        </p>
      </div>
    );
  }

  if (error || !learner) {
    return (
      <div className="dashboard-shell stack">
        <Alert variant="error">
          {error ?? "Your account could not be loaded."}
        </Alert>
        <p className="muted">
          <Link href="/portal/sign-in" className="link">
            Go to student sign-in
          </Link>
        </p>
      </div>
    );
  }

  const active = learner.status === "active";
  const currentClass = learner.className
    ? classDisplayName(learner.className, learner.classGesLevel)
    : null;

  return (
    <div className="dashboard-shell stack stack--md">
      <Card>
        <div className="profile-hero">
          <div className="profile-hero__avatar" aria-hidden="true">
            {learner.firstName.charAt(0)}
            {learner.lastName.charAt(0)}
          </div>
          <div className="profile-hero__main">
            <div className="cluster" style={{ gap: "0.5rem" }}>
              <h1 className="profile-hero__name">{fullName(learner)}</h1>
              <span
                className={`badge badge--${active ? "active" : "inactive"}`}
              >
                {active ? "Enrolled" : "Inactive"}
              </span>
            </div>
            <p className="profile-hero__meta">
              <span>{currentClass ?? "No class yet"}</span>
              <span>Reg. no. {learner.registrationNumber}</span>
            </p>
          </div>
        </div>
      </Card>

      {/* Main 2-column workspace: balanced records left, side rail right */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "minmax(0, 2fr) minmax(300px, 1fr)",
          gap: "1rem",
          alignItems: "start",
        }}
      >
        <div className="stack stack--md">
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
              gap: "1rem",
              alignItems: "stretch",
            }}
          >
            <Card>
              <CardHeader title="Personal details" />
              <CardBody>
                <dl className="profile-fields profile-fields--compact">
                  <ProfileField label="Gender">{learner.gender}</ProfileField>
                  <ProfileField label="Date of birth">
                    {formatCalendarDate(learner.dateOfBirth)}
                  </ProfileField>
                  <ProfileField label="Residential address">
                    {learner.residentialAddress}
                  </ProfileField>
                  <ProfileField label="Health / medical status">
                    {learner.healthStatus ?? "Not recorded"}
                  </ProfileField>
                </dl>
              </CardBody>
            </Card>

            <Card>
              <CardHeader title="Enrolment" />
              <CardBody>
                <dl className="profile-fields profile-fields--compact">
                  <ProfileField label="Current class">
                    {currentClass ?? "None"}
                  </ProfileField>
                  <ProfileField label="Registration number">
                    {learner.registrationNumber}
                  </ProfileField>
                  <ProfileField label="Username">
                    {learner.username}
                  </ProfileField>
                  <ProfileField label="Registered">
                    {formatDateTime(learner.createdAt)}
                  </ProfileField>
                </dl>
              </CardBody>
            </Card>
          </div>
        </div>

        {/* Sticky right rail: Guardian + Portal access */}
        <aside
          className="stack stack--md"
          style={{ position: "sticky", top: "1rem" }}
        >
          <Card>
            <CardHeader title="Guardian" />
            <CardBody>
              <dl className="profile-fields profile-fields--compact">
                <ProfileField label="Guardian phone">
                  {learner.guardianPhone}
                </ProfileField>
                <ProfileField label="Guardian email">
                  {learner.guardianEmail ?? "Not recorded"}
                </ProfileField>
              </dl>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Portal access" />
            <CardBody className="stack stack--sm">
              <dl className="profile-fields profile-fields--compact">
                <ProfileField label="Last sign-in">
                  {formatDateTime(learner.lastSignInAt)}
                </ProfileField>
              </dl>
              <div>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setPasswordModalOpen(true)}
                >
                  Change password
                </Button>
              </div>
            </CardBody>
          </Card>
        </aside>
      </div>

      {/* Change password modal */}
      <Modal
        open={passwordModalOpen}
        onClose={() => setPasswordModalOpen(false)}
        title="Change password"
        size="md"
      >
        <div className="stack stack--sm">
          <ChangePasswordCard
            endpoint="/api/portal/account/password"
            audience="learner"
          />
          <div className="cluster" style={{ justifyContent: "flex-end" }}>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setPasswordModalOpen(false)}
            >
              Close
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
