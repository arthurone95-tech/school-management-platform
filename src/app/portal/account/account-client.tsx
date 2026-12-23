"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

import { Alert } from "@/components/ui/alert";
import { ChangePasswordCard } from "@/components/account/change-password-card";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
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

export function PortalAccountClient() {
  const [learner, setLearner] = useState<LearnerDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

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
        <p className="muted" role="status">Loading your account…</p>
      </div>
    );
  }

  if (error || !learner) {
    return (
      <div className="dashboard-shell stack">
        <Alert variant="error">{error ?? "Your account could not be loaded."}</Alert>
        <p className="muted">
          <Link href="/portal/sign-in" className="link">
            Go to student sign-in
          </Link>
        </p>
      </div>
    );
  }

  const active = learner.status === "active";

  return (
    <div className="dashboard-shell stack">
      <Card>
        <div className="profile-hero">
          <div className="profile-hero__avatar" aria-hidden="true">
            {learner.firstName.charAt(0)}
            {learner.lastName.charAt(0)}
          </div>
          <div className="profile-hero__main">
            <h1 className="profile-hero__name">{fullName(learner)}</h1>
            <p className="profile-hero__meta">
              <span className={`badge badge--${active ? "active" : "inactive"}`}>
                {active ? "Enrolled" : "Inactive"}
              </span>
              <span>
                {learner.className
                  ? classDisplayName(learner.className, learner.classGesLevel)
                  : "No class yet"}
              </span>
              <span>Reg. no. {learner.registrationNumber}</span>
            </p>
          </div>
        </div>
      </Card>

      <div className="profile-grid">
        <Card>
          <CardHeader title="Personal details" />
          <CardBody>
            <dl className="profile-fields">
              <div className="profile-field">
                <dt className="profile-field__label">Gender</dt>
                <dd className="profile-field__value">{learner.gender}</dd>
              </div>
              <div className="profile-field">
                <dt className="profile-field__label">Date of birth</dt>
                <dd className="profile-field__value">
                  {formatCalendarDate(learner.dateOfBirth)}
                </dd>
              </div>
              <div className="profile-field">
                <dt className="profile-field__label">Residential address</dt>
                <dd className="profile-field__value">
                  {learner.residentialAddress}
                </dd>
              </div>
              <div className="profile-field">
                <dt className="profile-field__label">Student email</dt>
                <dd className="profile-field__value">
                  {learner.studentEmail ?? "Not recorded"}
                </dd>
              </div>
              <div className="profile-field">
                <dt className="profile-field__label">Health / medical status</dt>
                <dd className="profile-field__value">
                  {learner.healthStatus ?? "Not recorded"}
                </dd>
              </div>
            </dl>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Guardian" />
          <CardBody>
            <dl className="profile-fields">
              <div className="profile-field">
                <dt className="profile-field__label">Guardian phone</dt>
                <dd className="profile-field__value">{learner.guardianPhone}</dd>
              </div>
              <div className="profile-field">
                <dt className="profile-field__label">Guardian email</dt>
                <dd className="profile-field__value">
                  {learner.guardianEmail ?? "Not recorded"}
                </dd>
              </div>
            </dl>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Enrolment" />
          <CardBody>
            <dl className="profile-fields">
              <div className="profile-field">
                <dt className="profile-field__label">Current class</dt>
                <dd className="profile-field__value">
                  {learner.className
                    ? classDisplayName(learner.className, learner.classGesLevel)
                    : "None"}
                </dd>
              </div>
              <div className="profile-field">
                <dt className="profile-field__label">Registration number</dt>
                <dd className="profile-field__value">
                  {learner.registrationNumber}
                </dd>
              </div>
              <div className="profile-field">
                <dt className="profile-field__label">Username</dt>
                <dd className="profile-field__value">{learner.username}</dd>
              </div>
              <div className="profile-field">
                <dt className="profile-field__label">Registered</dt>
                <dd className="profile-field__value">
                  {formatDateTime(learner.createdAt)}
                </dd>
              </div>
            </dl>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Portal access" />
          <CardBody>
            <dl className="profile-fields">
              <div className="profile-field">
                <dt className="profile-field__label">Last sign-in</dt>
                <dd className="profile-field__value">
                  {formatDateTime(learner.lastSignInAt)}
                </dd>
              </div>
            </dl>
          </CardBody>
        </Card>

        <ChangePasswordCard
          endpoint="/api/portal/account/password"
          audience="learner"
        />
      </div>
    </div>
  );
}