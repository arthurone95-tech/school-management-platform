"use client";

import { useEffect, useState, type FormEvent } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { TextField, SelectField } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { ActionMenu } from "@/components/ui/action-menu";
import {
  parseMemberStatusInput,
  type MemberStatusAction,
} from "@/lib/administration/requests";
import type { StaffMemberSummary } from "@/lib/administration/types";
import type { ClassSummary } from "@/lib/enrolment/types";
import type { SubjectSummary } from "@/lib/administration/types";
import { roleLabel } from "@/lib/staff/roles";
import { STAFF_QUALIFICATIONS } from "@/lib/staff/requests";

const NETWORK_MESSAGE =
  "We could not reach the server. Check your connection and try again.";

const STATUS_LABELS: Record<string, string> = {
  active: "Active",
  invited: "Invitation pending",
  suspended: "Suspended",
  revoked: "Revoked",
};

function statusBadgeVariant(status: string): string {
  if (status === "active") return "active";
  if (status === "invited") return "pending";
  return "inactive";
}

async function getList<T>(
  url: string,
  key: string,
): Promise<{ ok: true; value: T[] } | { ok: false; message: string }> {
  let response: Response;
  try {
    response = await fetch(url, { headers: { Accept: "application/json" } });
  } catch {
    return { ok: false, message: NETWORK_MESSAGE };
  }
  const payload = (await response.json().catch(() => ({}))) as {
    readonly ok?: boolean;
    readonly error?: string;
  } & Record<string, unknown>;
  const value = payload[key];
  if (!response.ok || payload.ok !== true || !Array.isArray(value)) {
    const error = payload["error"];
    return {
      message:
        typeof error === "string" ? error : "The data could not be loaded.",
      ok: false,
    };
  }
  return { ok: true, value: value as T[] };
}

async function postJson(
  url: string,
  body: unknown,
): Promise<{ ok: true; payload?: Record<string, unknown> } | { ok: false; message: string }> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    return { ok: false, message: NETWORK_MESSAGE };
  }
  const payload = (await response.json().catch(() => ({}))) as Record<
    string,
    unknown
  >;
  if (!response.ok || payload.ok !== true) {
    return {
      ok: false,
      message:
        typeof payload.error === "string"
          ? payload.error
          : "The change could not be saved.",
    };
  }
  return { ok: true, payload };
}

const EMPTY_INVITE = {
  firstName: "",
  lastName: "",
  gender: "",
  qualification: "",
  qualificationOther: "",
  phone: "",
  residentialAddress: "",
  email: "",
  classId: "",
  subjectIds: [] as string[],
};

export function StaffClient({
  canManageMembers,
  canViewClasses,
  canViewSubjects,
}: {
  readonly canManageMembers: boolean;
  readonly canViewClasses: boolean;
  readonly canViewSubjects: boolean;
}) {
  const [members, setMembers] = useState<StaffMemberSummary[] | null>(null);
  const [classes, setClasses] = useState<ClassSummary[]>([]);
  const [subjects, setSubjects] = useState<SubjectSummary[]>([]);
  const [membersError, setMembersError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const [search, setSearch] = useState("");
  const [classFilter, setClassFilter] = useState("");

  const [viewingMember, setViewingMember] = useState<StaffMemberSummary | null>(
    null,
  );
  const [confirming, setConfirming] = useState<{
    member: StaffMemberSummary;
    action: MemberStatusAction;
  } | null>(null);
  const [confirmLoading, setConfirmLoading] = useState(false);

  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteForm, setInviteForm] = useState(EMPTY_INVITE);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [inviting, setInviting] = useState(false);
  const [inviteLink, setInviteLink] = useState<string | null>(null);

  useEffect(() => {
    if (!canManageMembers) return;
    let cancelled = false;
    void (async () => {
      const params = new URLSearchParams();
      if (search.trim()) params.set("search", search.trim());
      if (classFilter) params.set("classId", classFilter);
      const url = `/api/staff/members${params.toString() ? `?${params}` : ""}`;
      const result = await getList<StaffMemberSummary>(url, "members");
      if (cancelled) return;
      if (result.ok) {
        setMembers(result.value);
        setMembersError(null);
      } else {
        setMembers(null);
        setMembersError(result.message);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [canManageMembers, reloadKey, search, classFilter]);

  useEffect(() => {
    if (!canManageMembers) return;
    let cancelled = false;
    void (async () => {
      const [classesResult, subjectsResult] = await Promise.all([
        canViewClasses
          ? getList<ClassSummary>("/api/staff/classes", "classes")
          : Promise.resolve({ ok: true as const, value: [] as ClassSummary[] }),
        canViewSubjects
          ? getList<SubjectSummary>("/api/staff/subjects", "subjects")
          : Promise.resolve({
              ok: true as const,
              value: [] as SubjectSummary[],
            }),
      ]);
      if (cancelled) return;
      if (classesResult.ok) {
        setClasses(classesResult.value.filter((k) => k.isActive));
      }
      if (subjectsResult.ok) {
        setSubjects(subjectsResult.value.filter((s) => s.isActive));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [canManageMembers, canViewClasses, canViewSubjects]);

  function reloadMembers() {
    setMembers(null);
    setReloadKey((k) => k + 1);
  }

  async function applyStatus(
    member: StaffMemberSummary,
    action: MemberStatusAction,
  ) {
    setConfirmLoading(true);
    setActionError(null);
    setNotice(null);
    const parsed = parseMemberStatusInput({
      membershipId: member.membershipId,
      action,
    });
    if (!parsed.ok) {
      setActionError(parsed.message);
      setConfirmLoading(false);
      setConfirming(null);
      return;
    }
    const result = await postJson("/api/staff/members/status", parsed.value);
    setConfirmLoading(false);
    setConfirming(null);
    if (!result.ok) {
      setActionError(result.message);
      return;
    }
    const actionLabel =
      action === "suspend"
        ? "Suspended"
        : action === "restore"
          ? "Restored"
          : "Revoked";
    setNotice(`${actionLabel} ${member.email ?? "teacher"}.`);
    reloadMembers();
  }

  async function handleInviteSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setInviteError(null);
    setInviteLink(null);
    const body = {
      email: inviteForm.email,
      role: "teacher",
      firstName: inviteForm.firstName,
      lastName: inviteForm.lastName,
      gender: inviteForm.gender,
      qualification: inviteForm.qualification,
      qualificationOther: inviteForm.qualificationOther,
      phone: inviteForm.phone,
      residentialAddress: inviteForm.residentialAddress,
      classId: inviteForm.classId || null,
      subjectIds: inviteForm.subjectIds,
    };
    setInviting(true);
    const result = await postJson("/api/staff/invite", body);
    setInviting(false);
    if (!result.ok) {
      setInviteError(result.message);
      return;
    }
    setInviteLink(
      typeof result.payload?.activationLink === "string"
        ? result.payload.activationLink
        : null,
    );
    setNotice("Invitation created.");
    setInviteForm(EMPTY_INVITE);
    reloadMembers();
  }

  const classOptions = classes.map((k) => ({ value: k.id, label: k.name }));
  const subjectOptions = subjects.map((s) => ({
    value: s.id,
    label: s.name,
  }));

  return (
    <>
      <div className="dashboard-shell stack">
        <PageHeader
          title="Staff"
          description="The staff in your school. Suspending or revoking a member removes access immediately and is never a deletion."
          actions={
            canManageMembers ? (
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  setInviteOpen(true);
                  setInviteLink(null);
                  setInviteError(null);
                }}
              >
                Invite Staff
              </Button>
            ) : null
          }
        />

        {!canManageMembers ? (
          <Alert variant="info">
            Your role cannot manage staff. Only a school administrator can
            suspend, restore or revoke a member.
          </Alert>
        ) : (
          <Card>
            <CardHeader
              title="Staff members"
              description={
                members
                  ? `${members.length} member${members.length === 1 ? "" : "s"} in your school.`
                  : "The staff belonging to your school."
              }
            />
            <CardBody className="stack stack--sm">
              {notice ? <Alert variant="success">{notice}</Alert> : null}
              {actionError ? <Alert variant="error">{actionError}</Alert> : null}
              {membersError ? (
                <Alert variant="error">{membersError}</Alert>
              ) : null}

              <div className="cluster">
                <TextField
                  label="Search staff"
                  name="staffSearch"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                <SelectField
                  label="Filter by class"
                  name="classFilter"
                  value={classFilter}
                  onChange={(e) => setClassFilter(e.target.value)}
                  options={[
                    { value: "", label: "All classes" },
                    ...classOptions,
                  ]}
                />
              </div>

              {members === null ? (
                membersError === null ? (
                  <p className="muted" role="status">
                    Loading staff…
                  </p>
                ) : null
              ) : members.length === 0 ? (
                <p className="muted">No staff members yet.</p>
              ) : (
                <ul className="record-list">
                  {members.map((member) => {
                    const menuItems =
                      member.status === "revoked"
                        ? []
                        : member.status === "suspended"
                          ? [
                              {
                                label: "Restore teacher access",
                                onSelect: () =>
                                  setConfirming({
                                    member,
                                    action: "restore" as const,
                                  }),
                              },
                              {
                                label: "Revoke teacher access",
                                tone: "danger" as const,
                                onSelect: () =>
                                  setConfirming({
                                    member,
                                    action: "revoke" as const,
                                  }),
                              },
                            ]
                          : [
                              {
                                label: "Suspend teacher",
                                onSelect: () =>
                                  setConfirming({
                                    member,
                                    action: "suspend" as const,
                                  }),
                              },
                              {
                                label: "Revoke teacher access",
                                tone: "danger" as const,
                                onSelect: () =>
                                  setConfirming({
                                    member,
                                    action: "revoke" as const,
                                  }),
                              },
                            ];

                    return (
                      <li className="record" key={member.membershipId}>
                        <div className="record__main">
                          <p className="record__title">
                            {member.firstName || member.lastName
                              ? `${member.firstName ?? ""} ${member.lastName ?? ""}`.trim()
                              : member.email ?? "Unknown account"}
                          </p>
                          <p className="record__meta">
                            {roleLabel(member.role)} ·{" "}
                            <span
                              className={`badge badge--${statusBadgeVariant(
                                member.status,
                              )}`}
                            >
                              {STATUS_LABELS[member.status] ?? member.status}
                            </span>
                          </p>
                          <p className="record__meta">
                            {member.email ?? "Unknown account"}
                          </p>
                          {member.healthStatus ? (
                            <p className="record__meta">
                              Health status: {member.healthStatus}
                            </p>
                          ) : null}
                        </div>
                        <div className="record__actions">
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => setViewingMember(member)}
                          >
                            View Profile
                          </Button>
                          {menuItems.length > 0 ? (
                            <ActionMenu items={menuItems} />
                          ) : null}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </CardBody>
          </Card>
        )}
      </div>

      <Modal
        open={viewingMember !== null}
        onClose={() => setViewingMember(null)}
        title="Staff profile"
        placement="right"
      >
        {viewingMember ? (
          <div className="stack stack--sm">
            <p className="record__title">
              {viewingMember.firstName || viewingMember.lastName
                ? `${viewingMember.firstName ?? ""} ${viewingMember.lastName ?? ""}`.trim()
                : viewingMember.email ?? "Unknown account"}
            </p>
            <p className="record__meta">
              Email: {viewingMember.email ?? "Unknown"}
            </p>
            <p className="record__meta">Role: {roleLabel(viewingMember.role)}</p>
            <p className="record__meta">
              Status: {STATUS_LABELS[viewingMember.status] ?? viewingMember.status}
            </p>
            {viewingMember.healthStatus ? (
              <p className="record__meta">
                Health status: {viewingMember.healthStatus}
              </p>
            ) : null}
            <p className="record__meta">
              Assignments:{" "}
              {viewingMember.assignments.length === 0
                ? "None"
                : viewingMember.assignments
                    .map((a) =>
                      [a.className, a.subjectName].filter(Boolean).join(" · "),
                    )
                    .join("; ")}
            </p>
          </div>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={confirming !== null}
        title={
          confirming?.action === "suspend"
            ? "Suspend teacher"
            : confirming?.action === "restore"
              ? "Restore teacher access"
              : "Revoke teacher access"
        }
        message={
          confirming
            ? confirming.action === "restore"
              ? `Restore access for ${confirming.member.email ?? "this teacher"}?`
              : `Are you sure you want to ${confirming.action} ${confirming.member.email ?? "this teacher"}?`
            : ""
        }
        confirmLabel={
          confirming?.action === "suspend"
            ? "Suspend"
            : confirming?.action === "restore"
              ? "Restore"
              : "Revoke"
        }
        tone={confirming?.action === "restore" ? "primary" : "danger"}
        loading={confirmLoading}
        onConfirm={() => {
          if (confirming) {
            void applyStatus(confirming.member, confirming.action);
          }
        }}
        onCancel={() => setConfirming(null)}
      />

      <Modal
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        title="Invite Staff"
        size="lg"
      >
        <form className="stack" onSubmit={handleInviteSubmit}>
          {inviteError ? <Alert variant="error">{inviteError}</Alert> : null}
          {inviteLink ? (
            <Alert variant="success">
              Invitation link: {inviteLink}
            </Alert>
          ) : null}
          <TextField
            label="First name"
            name="firstName"
            value={inviteForm.firstName}
            onChange={(e) =>
              setInviteForm({ ...inviteForm, firstName: e.target.value })
            }
            required
          />
          <TextField
            label="Last name"
            name="lastName"
            value={inviteForm.lastName}
            onChange={(e) =>
              setInviteForm({ ...inviteForm, lastName: e.target.value })
            }
            required
          />
          <SelectField
            label="Gender"
            name="gender"
            value={inviteForm.gender}
            onChange={(e) =>
              setInviteForm({ ...inviteForm, gender: e.target.value })
            }
            options={[
              { value: "", label: "Select…" },
              { value: "male", label: "Male" },
              { value: "female", label: "Female" },
              { value: "other", label: "Other" },
            ]}
            required
          />
          <SelectField
            label="Qualification"
            name="qualification"
            value={inviteForm.qualification}
            onChange={(e) =>
              setInviteForm({ ...inviteForm, qualification: e.target.value })
            }
            options={[
              { value: "", label: "Select…" },
              ...STAFF_QUALIFICATIONS.map((q) => ({ value: q, label: q })),
            ]}
            required
          />
          {inviteForm.qualification === "Others" ? (
            <TextField
              label="Qualification (Other)"
              name="qualificationOther"
              value={inviteForm.qualificationOther}
              onChange={(e) =>
                setInviteForm({
                  ...inviteForm,
                  qualificationOther: e.target.value,
                })
              }
              required
            />
          ) : null}
          <TextField
            label="Email address"
            name="email"
            type="email"
            value={inviteForm.email}
            onChange={(e) =>
              setInviteForm({ ...inviteForm, email: e.target.value })
            }
            required
          />
          <TextField
            label="Phone number"
            name="phone"
            value={inviteForm.phone}
            onChange={(e) =>
              setInviteForm({ ...inviteForm, phone: e.target.value })
            }
            required
          />
          <TextField
            label="Residential address"
            name="residentialAddress"
            value={inviteForm.residentialAddress}
            onChange={(e) =>
              setInviteForm({
                ...inviteForm,
                residentialAddress: e.target.value,
              })
            }
            required
          />
          <SelectField
            label="Assigned class"
            name="classId"
            value={inviteForm.classId}
            onChange={(e) =>
              setInviteForm({ ...inviteForm, classId: e.target.value })
            }
            options={[
              { value: "", label: "Select class" },
              ...classOptions,
            ]}
          />
          <div className="stack stack--sm">
            <p className="muted" style={{ margin: 0 }}>
              Assigned subjects
            </p>
            <div className="cluster">
              {subjectOptions.map((option) => (
                <label key={option.value} className="cluster">
                  <input
                    type="checkbox"
                    checked={inviteForm.subjectIds.includes(option.value)}
                    onChange={(event) => {
                      setInviteForm((prev) => ({
                        ...prev,
                        subjectIds: event.target.checked
                          ? [...prev.subjectIds, option.value]
                          : prev.subjectIds.filter((id) => id !== option.value),
                      }));
                    }}
                  />
                  {option.label}
                </label>
              ))}
            </div>
          </div>
          <div className="cluster cluster--end">
            <Button type="submit" loading={inviting}>
              {inviting ? "Creating link..." : "Create invitation link"}
            </Button>
          </div>
        </form>
      </Modal>
    </>
  );
}
