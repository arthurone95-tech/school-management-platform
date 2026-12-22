"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";

import { Alert } from "@/components/ui/alert";
import { PageHeader } from "@/components/ui/page-header";
import { licenceTone, subscriptionStatusLabel } from "@/lib/school/plans";

import { fetchOwnerSchools, type OwnerSchool } from "../owner-api";

export default function OwnerSchoolsPage() {
  const [schools, setSchools] = useState<OwnerSchool[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void fetchOwnerSchools().then((result) => {
      if (cancelled) return;
      if (result.ok) setSchools(result.schools);
      else setError(result.error);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <main className="page" id="main">
      <div className="dashboard-shell stack">
        <PageHeader
          title="Schools"
          description="Open a school to see and change its plan, learner limit and licence state."
          actions={
            <Link className="btn btn--primary btn--sm" href="/owner/schools/new">
              Create school
            </Link>
          }
        />

        {error ? <Alert variant="error">{error}</Alert> : null}
        {!schools && !error ? (
          <p className="muted" role="status">
            Loading schools…
          </p>
        ) : null}
        {schools && schools.length === 0 ? (
          <div className="owner-empty">No schools yet. Create the first one.</div>
        ) : null}

        <div className="owner-school-list">
          {(schools ?? []).map((school) => (
            <Link
              key={school.id}
              href={`/owner/schools/${school.id}`}
              className="owner-school-row"
            >
              <div className="owner-school-row__main">
                <span className="owner-school-row__name">{school.name}</span>
                <span className="owner-school-row__meta">
                  {school.code} · {school.activeLearnerCount}
                  {school.learnerLimit !== null ? ` / ${school.learnerLimit}` : ""}{" "}
                  learners · {school.totalLearnerCount} record
                  {school.totalLearnerCount === 1 ? "" : "s"}
                </span>
              </div>
              <span
                className={`owner-pill owner-pill--${licenceTone(
                  school.subscriptionStatus,
                  school.readOnly,
                )}`}
              >
                {school.readOnly
                  ? "Read-only"
                  : subscriptionStatusLabel(school.subscriptionStatus)}
              </span>
              <ChevronRight className="owner-school-row__chevron" aria-hidden="true" />
            </Link>
          ))}
        </div>
      </div>
    </main>
  );
}
