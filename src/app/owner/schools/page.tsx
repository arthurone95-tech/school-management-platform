"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { SelectField, TextField } from "@/components/ui/form";
import { licenceTone, subscriptionStatusLabel } from "@/lib/school/plans";

import { fetchOwnerSchools, type OwnerSchool } from "../owner-api";

type FilterValue =
  | "all"
  | "read_only"
  | "expiring"
  | "grace"
  | "at_limit"
  | "blocked";

const FILTER_OPTIONS = [
  { value: "all", label: "All schools" },
  { value: "read_only", label: "Read-only" },
  { value: "expiring", label: "Expiring within 60 days" },
  { value: "grace", label: "In grace period" },
  { value: "at_limit", label: "At learner limit" },
  { value: "blocked", label: "Expired, suspended or cancelled" },
];

/** YYYY-MM-DD cutoff for "expiring soon" (includes dates already passed). */
function expiringCutoff(): string {
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() + 60);
  return cutoff.toISOString().slice(0, 10);
}

export default function OwnerSchoolsPage() {
  const [schools, setSchools] = useState<OwnerSchool[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<FilterValue>("all");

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

  const cutoff = expiringCutoff();
  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return (schools ?? []).filter((school) => {
      if (
        needle &&
        !school.name.toLowerCase().includes(needle) &&
        !school.code.toLowerCase().includes(needle)
      ) {
        return false;
      }
      switch (filter) {
        case "read_only":
          return school.readOnly;
        case "expiring":
          return (
            school.licenceExpiresOn !== null && school.licenceExpiresOn <= cutoff
          );
        case "grace":
          return school.subscriptionStatus === "grace";
        case "at_limit":
          return (
            school.learnerLimit !== null &&
            school.activeLearnerCount >= school.learnerLimit
          );
        case "blocked":
          return ["expired", "suspended", "cancelled"].includes(
            school.subscriptionStatus,
          );
        default:
          return true;
      }
    });
  }, [schools, query, filter, cutoff]);

  const filtering = query.trim() !== "" || filter !== "all";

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

        <div className="owner-form-grid">
          <TextField
            label="Search schools"
            name="search"
            type="search"
            placeholder="Type a school name or code"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <SelectField
            label="Filter"
            name="filter"
            options={FILTER_OPTIONS}
            value={filter}
            onChange={(event) => setFilter(event.target.value as FilterValue)}
          />
        </div>

        {schools ? (
          <p className="owner-note">
            Showing {visible.length} of {schools.length} school
            {schools.length === 1 ? "" : "s"}.
          </p>
        ) : null}

        {!schools && !error ? (
          <p className="muted" role="status">
            Loading schools…
          </p>
        ) : null}

        {schools && schools.length === 0 ? (
          <div className="owner-empty">No schools yet. Create the first one.</div>
        ) : null}

        {schools && schools.length > 0 && visible.length === 0 ? (
          <div className="owner-empty stack stack--sm">
            <span>No school matches your search or filter.</span>
            <span>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  setQuery("");
                  setFilter("all");
                }}
              >
                Clear search and filter
              </Button>
            </span>
          </div>
        ) : null}

        <div className="owner-school-list">
          {visible.map((school) => (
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

        {filtering && visible.length > 0 ? (
          <p className="owner-note">Filter is on: showing matching schools only.</p>
        ) : null}
      </div>
    </main>
  );
}
