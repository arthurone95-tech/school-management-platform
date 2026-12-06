"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { SelectField } from "@/components/ui/form";
import { formatDateTime } from "@/lib/domain/display";
import { getAssessableSubjectsForLevel } from "@/lib/school/subjects";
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
  canManageAssignments,
}: {
  readonly schoolName: string | null;
  readonly canManageMembers: boolean;
  readonly canManageAssignments: boolean;
}) {
  const membershipId = useSyncExternalStore(subscribeToHash, readHash, () => "");
  const [loaded, setLoaded] = useState<{
    readonly forId: string;
    readonly result: DetailResult;
  } | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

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
  }, [canManageMembers, membershipId, reloadKey]);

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

      <AssignmentsCard
        member={member}
        canManage={canManageAssignments}
        onChanged={() => setReloadKey((key) => key + 1)}
      />
    </div>
  );
}

interface PickerOption {
  readonly id: string;
  readonly name: string;
  readonly gesLevel?: string | null;
}

async function loadOptions(
  url: string,
  key: string,
): Promise<PickerOption[]> {
  try {
    const response = await fetch(url, {
      headers: { Accept: "application/json" },
    });
    const payload = (await response.json().catch(() => ({}))) as Record<
      string,
      unknown
    >;
    const list = payload[key];
    if (!response.ok || payload.ok !== true || !Array.isArray(list)) {
      return [];
    }
    return (
      list as Array<{
        id: string;
        name: string;
        isActive?: boolean;
        gesLevel?: string | null;
      }>
    )
      .filter((item) => item.isActive !== false)
      .map((item) => ({
        id: item.id,
        name: item.name,
        gesLevel: item.gesLevel ?? null,
      }));
  } catch {
    return [];
  }
}

/**
 * Lets an administrator give an existing staff member a class and, optionally,
 * a subject, and remove assignments again. Before this card existed an
 * assignment could only be set at the moment of the invitation.
 */
function AssignmentsCard({
  member,
  canManage,
  onChanged,
}: {
  readonly member: StaffMemberSummary;
  readonly canManage: boolean;
  readonly onChanged: () => void;
}) {
  const [classes, setClasses] = useState<PickerOption[]>([]);
  const [subjects, setSubjects] = useState<PickerOption[]>([]);
  const [classId, setClassId] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!canManage) return;
    let cancelled = false;
    void (async () => {
      const [classList, subjectList] = await Promise.all([
        loadOptions("/api/staff/classes", "classes"),
        loadOptions("/api/staff/subjects", "subjects"),
      ]);
      if (cancelled) return;
      setClasses(classList);
      setSubjects(subjectList);
    })();
    return () => {
      cancelled = true;
    };
  }, [canManage]);

  async function send(url: string, body: Record<string, unknown>) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        readonly ok?: boolean;
        readonly error?: string;
      };
      if (!response.ok || payload.ok !== true) {
        setError(payload.error ?? "The assignment could not be saved.");
        return false;
      }
      return true;
    } catch {
      setError(NETWORK_MESSAGE);
      return false;
    } finally {
      setBusy(false);
    }
  }

  // GES subjects are not rows in the school's subject list: when the class has
  // a GES level, the subject choices are that level's official subjects and the
  // assignment stores the subject by name. Otherwise the school's own subjects
  // are used.
  const selectedClass = classes.find((item) => item.id === classId) ?? null;
  const gesSubjects = selectedClass?.gesLevel
    ? Array.from(
        new Set(
          getAssessableSubjectsForLevel(selectedClass.gesLevel).map((name) =>
            name.trim(),
          ),
        ),
      )
    : null;

  async function add() {
    if (!classId && !subjectId) {
      setError("Choose a class, a subject, or both.");
      return;
    }
    const usesGesName = gesSubjects !== null && subjectId !== "";
    const ok = await send("/api/staff/assignments", {
      membershipId: member.membershipId,
      classId: classId || null,
      subjectId: usesGesName ? null : subjectId || null,
      subjectName: usesGesName ? subjectId : null,
    });
    if (ok) {
      setClassId("");
      setSubjectId("");
      setNotice("Assignment added.");
      onChanged();
    }
  }

  async function remove(assignmentId: string) {
    const ok = await send("/api/staff/assignments/delete", { assignmentId });
    if (ok) {
      setNotice("Assignment removed.");
      onChanged();
    }
  }

  return (
    <Card>
      <CardHeader
        title="Class and subject assignments"
        description="A teacher can only see and work with the classes assigned here."
      />
      <CardBody className="stack stack--sm">
        {member.assignments.length === 0 ? (
          <p className="muted">No assignments recorded.</p>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Class</th>
                  <th>Subject</th>
                  {canManage ? <th>Action</th> : null}
                </tr>
              </thead>
              <tbody>
                {member.assignments.map((assignment) => (
                  <tr key={assignment.id}>
                    <td>{assignment.className ?? "All classes"}</td>
                    <td>{assignment.subjectName ?? "All subjects"}</td>
                    {canManage ? (
                      <td>
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={busy}
                          onClick={() => void remove(assignment.id)}
                        >
                          Remove
                        </Button>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {canManage ? (
          <div className="stack stack--sm">
            <div className="form-grid">
              <SelectField
                label="Class"
                name="assignClass"
                value={classId}
                onChange={(event) => {
                  setClassId(event.target.value);
                  setSubjectId("");
                }}
                options={[
                  { value: "", label: "Choose a class" },
                  ...classes.map((item) => ({
                    value: item.id,
                    label: item.name,
                  })),
                ]}
              />
              <SelectField
                label="Subject taught (record only)"
                name="assignSubject"
                value={subjectId}
                onChange={(event) => setSubjectId(event.target.value)}
                hint={
                  !classId
                    ? "Choose a class first."
                    : "Leave empty to make this teacher the class teacher for this class."
                }
                options={[
                  {
                    value: "",
                    label: "Class teacher (no subject)",
                  },
                  ...(gesSubjects !== null
                    ? gesSubjects.map((name) => ({ value: name, label: name }))
                    : subjects.map((item) => ({
                        value: item.id,
                        label: item.name,
                      }))),
                ]}
              />
            </div>
            <p className="muted">
              <strong>Class teacher:</strong> choose a class and no subject.
              They enter every subject for that class and compile its report
              cards. <strong>Subject taught:</strong> records which subject this
              teacher teaches in a class. It gives no access to that class; the
              class&apos;s own class teacher enters the marks the subject
              teacher hands over.
            </p>
            {error ? <Alert variant="error">{error}</Alert> : null}
            {notice ? <Alert variant="success">{notice}</Alert> : null}
            <div className="cluster">
              <Button size="sm" loading={busy} onClick={() => void add()}>
                Add assignment
              </Button>
            </div>
          </div>
        ) : null}
      </CardBody>
    </Card>
  );
}
