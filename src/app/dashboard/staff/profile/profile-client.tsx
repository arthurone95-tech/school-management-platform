"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { formatDateTime } from "@/lib/domain/display";
import type { StaffMemberSummary } from "@/lib/administration/types";
import { roleLabel } from "@/lib/staff/roles";

const NETWORK_MESSAGE =
  "We could not reach the server. Check your connection and try again.";

const STATUS_LABELS: Record<string, string> = {
  active: "Active",
  invited: "Invitation pending",
  suspended: "Suspended",
  revoked: "Revoked",
};

function subscribeToHash(onChange: () => void) {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}

function readHash(): string {
  try {
    return decodeURIComponent(window.location.hash.slice(1));
  } catch {
    return "";
  }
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

function displayName(member: StaffMemberSummary): string {
  const name = [member.firstName, member.lastName]
    .filter(Boolean)
    .join(" ")
    .trim();
  return name || member.email || "Unknown staff member";
}

function initials(member: StaffMemberSummary): string {
  const first = member.firstName?.charAt(0) ?? "";
  const last = member.lastName?.charAt(0) ?? "";
  if (first || last) {
    return `${first}${last}`.toUpperCase();
  }
  return (member.email ?? "?").charAt(0).toUpperCase();
}

type DetailResult =
  | { readonly ok: true; readonly member: StaffMemberSummary }
  | { readonly ok: false; readonly message: string };

export function ProfileClient({
  schoolName,
  canManageMembers,
}: {
  readonly schoolName: string | null;
  readonly canManageMembers: boolean;
}) {
  const membershipId = useSyncExternalStore(subscribeToHash, readHash, () => "");
  const [loaded, setLoaded] = useState<{
    readonly forId: string;
    readonly result: DetailResult;
  } | null>(null);

  useEffect(() => {
    if (!canManageMembers || !membershipId) return;
    let cancelled = false;

    void (async () => {
      let result: DetailResult;
      try {
        const response = await fetch("/api/staff/members/detail", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ membershipId }),
        });
        const body = (await response.json().catch(() => ({}))) as {
          readonly ok?: boolean;
          readonly error?: string;
          readonly member?: StaffMemberSummary;
        };
        result =
          response.ok && body.ok === true && body.member
            ? { ok: true, member: body.member }
            : {
                ok: false,
                message:
                  body.error ?? "The staff member could not be loaded.",
              };
      } catch {
        result = { ok: false, message: NETWORK_MESSAGE };
      }
      if (!cancelled) setLoaded({ forId: membershipId, result });
    })();

    return () => {
      cancelled = true;
    };
  }, [canManageMembers, membershipId]);

  const backLink = (
    <Link href="/dashboard/staff" className="btn btn--ghost btn--sm profile-back">
      ← Back to staff
    </Link>
  );

  if (!canManageMembers) {
    return (
      <div className="dashboard-shell stack">
        {backLink}
        <Alert variant="info">Your role cannot view staff profiles.</Alert>
      </div>
    );
  }

  if (!membershipId) {
    return (
      <div className="dashboard-shell stack">
        {backLink}
        <Alert variant="info">
          No staff member selected. Open a teacher from the Staff list.
        </Alert>
      </div>
    );
  }

  if (!loaded || loaded.forId !== membershipId) {
    return (
      <div className="dashboard-shell stack" aria-busy="true">
        {backLink}
        <p className="muted" role="status">
          Loading staff member…
        </p>
      </div>
    );
  }

  if (!loaded.result.ok) {
    return (
      <div className="dashboard-shell stack">
        {backLink}
        <Alert variant="error">{loaded.result.message}</Alert>
      </div>
    );
  }

  const member = loaded.result.member;
  const active = member.status === "active";

  return (
    <div className="dashboard-shell stack">
      {backLink}

      <Card>
        <div className="profile-hero">
          <div className="profile-hero__avatar" aria-hidden="true">
            {initials(member)}
          </div>
          <div className="profile-hero__main">
            <h1 className="profile-hero__name">{displayName(member)}</h1>
            <p className="profile-hero__meta">
              <span
                className={`badge badge--${active ? "active" : "inactive"}`}
              >
                {STATUS_LABELS[member.status] ?? member.status}
              </span>
              <span>{roleLabel(member.role)}</span>
              <span>{member.email ?? "No email recorded"}</span>
              <span>{schoolName ?? "School"}</span>
            </p>
          </div>
          <div className="cluster">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => window.print()}
            >
              Print profile
            </Button>
          </div>
        </div>
      </Card>

      <div className="profile-grid">
        <Card>
          <CardHeader title="Personal details" />
          <CardBody>
            <dl className="profile-fields">
              <ProfileField label="First name">
                {member.firstName ?? "Not recorded"}
              </ProfileField>
              <ProfileField label="Last name">
                {member.lastName ?? "Not recorded"}
              </ProfileField>
              <ProfileField label="Gender">
                {member.gender ?? "Not recorded"}
              </ProfileField>
              <ProfileField label="Phone">
                {member.phone ?? "Not recorded"}
              </ProfileField>
              <ProfileField label="Residential address">
                {member.residentialAddress ?? "Not recorded"}
              </ProfileField>
              <ProfileField label="Health status">
                {member.healthStatus ?? "Not recorded"}
              </ProfileField>
            </dl>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Qualification" />
          <CardBody>
            <dl className="profile-fields">
              <ProfileField label="Qualification">
                {member.qualification ?? "Not recorded"}
              </ProfileField>
              <ProfileField label="Details">
                {member.qualificationOther ?? "Not recorded"}
              </ProfileField>
            </dl>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Staff record" />
          <CardBody>
            <dl className="profile-fields">
              <ProfileField label="Email">
                {member.email ?? "Not recorded"}
              </ProfileField>
              <ProfileField label="Role">{roleLabel(member.role)}</ProfileField>
              <ProfileField label="Status">
                {STATUS_LABELS[member.status] ?? member.status}
              </ProfileField>
              <ProfileField label="Joined">
                {formatDateTime(member.joinedAt)}
              </ProfileField>
              <ProfileField label="Last sign-in">
                {formatDateTime(member.lastSignInAt)}
              </ProfileField>
              <ProfileField label="Membership ID">
                <span className="mono">{member.membershipId}</span>
              </ProfileField>
            </dl>
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader title="Class and subject assignments" />
        <CardBody>
          {member.assignments.length === 0 ? (
            <p className="muted">No assignments recorded.</p>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Class</th>
                    <th>Subject</th>
                  </tr>
                </thead>
                <tbody>
                  {member.assignments.map((assignment) => (
                    <tr key={assignment.id}>
                      <td>{assignment.className ?? "—"}</td>
                      <td>{assignment.subjectName ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
