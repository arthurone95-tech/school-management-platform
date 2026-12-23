"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { SelectField } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { formatDateTime } from "@/lib/domain/display";
import {
  getAssessableSubjectsForLevel,
  isEarlyYearsClass,
  isEarlyYearsLevel,
  classDisplayName,
} from "@/lib/school/subjects";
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
 * Class and subject assignments for one staff member.
 *
 * The class row is the source of truth for "class teacher": a teacher assigned
 * to a class can enter every subject for it. Switching a class can add a second
 * teacher or swap the two, never silently. Subjects taught are a checklist per
 * class; early-years teachers cover every subject and have no checklist.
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
  const [schoolSubjects, setSchoolSubjects] = useState<PickerOption[]>([]);
  const [busy, setBusy] = useState(false);
  const [savingSubjects, setSavingSubjects] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [switchFrom, setSwitchFrom] = useState<{
    classId: string;
    className: string;
  } | null>(null);
  const [switchTo, setSwitchTo] = useState("");
  const [switchConflict, setSwitchConflict] = useState(false);
  const [switchConflictName, setSwitchConflictName] = useState<string | null>(
    null,
  );
  const [switchSubjectMode, setSwitchSubjectMode] = useState<"all" | "some">(
    "all",
  );
  const [switchSubjectKeys, setSwitchSubjectKeys] = useState<string[]>([]);
  const [swapSubjectMode, setSwapSubjectMode] = useState<"all" | "some">("all");
  const [swapSubjectKeys, setSwapSubjectKeys] = useState<string[]>([]);

  const [subjectClassId, setSubjectClassId] = useState<string | null>(null);
  const [checkedSubjects, setCheckedSubjects] = useState<string[]>([]);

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
      setSchoolSubjects(subjectList);
    })();
    return () => {
      cancelled = true;
    };
  }, [canManage]);

  async function post(url: string, body: Record<string, unknown>) {
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        readonly ok?: boolean;
        readonly error?: string;
        readonly swapped?: number;
        readonly saved?: number;
        readonly conflict?: {
          readonly targetTeachers: readonly {
            readonly membershipId: string;
            readonly name: string;
            readonly subjects: readonly {
              readonly subjectId: string | null;
              readonly subjectName: string | null;
            }[];
          }[];
        };
      };
      return {
        ok: response.ok && payload.ok === true,
        error: payload.error,
        saved: payload.saved,
        conflict: payload.conflict,
      };
    } catch {
      return {
        ok: false,
        error: NETWORK_MESSAGE,
        saved: undefined,
        conflict: undefined,
      };
    }
  }

  const classRows = member.assignments.filter(
    (assignment) =>
      assignment.classId && !assignment.subjectId && !assignment.subjectName,
  );
  const subjectsFor = (classId: string) =>
    member.assignments.filter(
      (assignment) =>
        assignment.classId === classId &&
        (assignment.subjectId || assignment.subjectName),
    );
  const levelFor = (classId: string) =>
    classes.find((item) => item.id === classId)?.gesLevel ?? null;

  async function preflightSwitch() {
    if (!switchFrom) return;
    if (!switchTo) {
      setError("Choose a class to move to.");
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    const result = await post("/api/staff/assignments/switch-class", {
      membershipId: member.membershipId,
      fromClassId: switchFrom.classId,
      toClassId: switchTo,
      checkOnly: true,
    });
    setBusy(false);
    if (!result.ok) {
      setError(result.error ?? "The teacher could not be moved.");
      return;
    }
    const target = result.conflict?.targetTeachers[0];
    if (target) {
      setSwitchConflict(true);
      setSwitchConflictName(target.name);
      setSwapSubjectMode("all");
      setSwapSubjectKeys([]);
      return;
    }
    await applySwitch(false);
  }

  async function applySwitch(swap: boolean) {
    if (!switchFrom) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    const subjectsForSwitch =
      switchEarly || switchSubjectMode === "all"
        ? []
        : switchSubjectOptions
            .filter((option) => switchSubjectKeys.includes(option.key))
            .map((option) => ({
              subjectId: option.subjectId,
              subjectName: option.subjectName,
            }));
    const subjectsForOther =
      !swap || sourceEarly || swapSubjectMode === "all"
        ? []
        : sourceSubjectOptions
            .filter((option) => swapSubjectKeys.includes(option.key))
            .map((option) => ({
              subjectId: option.subjectId,
              subjectName: option.subjectName,
            }));
    const result = await post("/api/staff/assignments/switch-class", {
      membershipId: member.membershipId,
      fromClassId: switchFrom.classId,
      toClassId: switchTo,
      swap,
      subjects: subjectsForSwitch,
      ...(swap ? { swapSubjects: subjectsForOther } : {}),
    });
    setBusy(false);
    if (!result.ok) {
      setError(result.error ?? "The teacher could not be moved.");
      return;
    }
    setNotice(swap ? "Teachers swapped." : "The teacher was moved to the new class.");
    setSwitchFrom(null);
    setSwitchTo("");
    setSwitchConflict(false);
    setSwitchConflictName(null);
    onChanged();
  }

  function openSubjects(classId: string) {
    if (subjectClassId === classId) {
      setSubjectClassId(null);
      return;
    }
    setSubjectClassId(classId);
    setCheckedSubjects(
      subjectsFor(classId).map((assignment) =>
        assignment.subjectName
          ? `name:${assignment.subjectName}`
          : `id:${assignment.subjectId}`,
      ),
    );
    setError(null);
    setNotice(null);
  }

  const subjectOptions =
    subjectClassId === null
      ? []
      : levelFor(subjectClassId)
        ? getAssessableSubjectsForLevel(levelFor(subjectClassId) as string).map(
            (name) => ({
              key: `name:${name}`,
              label: name,
              subjectId: null as string | null,
              subjectName: name as string | null,
            }),
          )
        : schoolSubjects.map((subject) => ({
            key: `id:${subject.id}`,
            label: subject.name,
            subjectId: subject.id as string | null,
            subjectName: null as string | null,
          }));

  const subjectClassEarly =
    subjectClassId !== null &&
    (levelFor(subjectClassId)
      ? isEarlyYearsLevel(levelFor(subjectClassId) as string)
      : isEarlyYearsClass(
          classes.find((item) => item.id === subjectClassId)?.name ?? "",
        ));

  const switchLevel = switchTo ? levelFor(switchTo) : null;
  const switchEarly = switchTo
    ? switchLevel
      ? isEarlyYearsLevel(switchLevel)
      : isEarlyYearsClass(classes.find((item) => item.id === switchTo)?.name ?? "")
    : false;
  const switchSubjectOptions = switchTo
    ? switchLevel
      ? getAssessableSubjectsForLevel(switchLevel).map((name) => ({
          key: `name:${name}`,
          label: name,
          subjectId: null as string | null,
          subjectName: name as string | null,
        }))
      : schoolSubjects.map((subject) => ({
          key: `id:${subject.id}`,
          label: subject.name,
          subjectId: subject.id as string | null,
          subjectName: null as string | null,
        }))
    : [];

  const sourceLevel = switchFrom ? levelFor(switchFrom.classId) : null;
  const sourceEarly = switchFrom
    ? sourceLevel
      ? isEarlyYearsLevel(sourceLevel)
      : isEarlyYearsClass(
          classes.find((item) => item.id === switchFrom.classId)?.name ?? "",
        )
    : false;
  const sourceSubjectOptions = switchFrom
    ? sourceLevel
      ? getAssessableSubjectsForLevel(sourceLevel).map((name) => ({
          key: `name:${name}`,
          label: name,
          subjectId: null as string | null,
          subjectName: name as string | null,
        }))
      : schoolSubjects.map((subject) => ({
          key: `id:${subject.id}`,
          label: subject.name,
          subjectId: subject.id as string | null,
          subjectName: null as string | null,
        }))
    : [];

  async function saveSubjects() {
    if (!subjectClassId) return;
    setSavingSubjects(true);
    setError(null);
    setNotice(null);
    const chosen = subjectOptions
      .filter((option) => checkedSubjects.includes(option.key))
      .map((option) => ({
        subjectId: option.subjectId,
        subjectName: option.subjectName,
      }));
    const result = await post("/api/staff/assignments/subjects", {
      membershipId: member.membershipId,
      classId: subjectClassId,
      subjects: chosen,
    });
    setSavingSubjects(false);
    if (!result.ok) {
      setError(result.error ?? "The subjects could not be saved.");
      return;
    }
    setNotice(`Saved ${result.saved ?? 0} subject${result.saved === 1 ? "" : "s"}.`);
    onChanged();
  }

  return (
    <>
      <Card>
        <CardHeader
          title="Class and subject assignments"
          description="A teacher assigned to a class is its class teacher and can enter every subject for that class. Subjects taught only describe what they teach."
        />
        <CardBody className="stack stack--sm">
          {member.assignments.length === 0 ? (
            <p className="muted">No assignments recorded.</p>
          ) : null}
          {classRows.length === 0 && member.assignments.length > 0 ? (
            <p className="muted">No class assignment yet.</p>
          ) : null}

          <ul className="record-list list--spaced">
            {classRows.map((row) => {
              const classId = row.classId as string;
              const taught = subjectsFor(classId);
              const early = levelFor(classId)
                ? isEarlyYearsLevel(levelFor(classId) as string)
                : isEarlyYearsClass(row.className ?? "");
              return (
                <li className="record" key={row.id}>
                  <div className="record__main">
                    <p className="record__title">
                      {classDisplayName(row.className ?? "Class", levelFor(classId))}
                    </p>
                    <p className="record__meta">
                      {early
                        ? "Early years - all subjects"
                        : taught.length === 0
                          ? "No subjects recorded - enters all subjects as class teacher"
                          : `Teaches: ${taught
                              .map((assignment) => assignment.subjectName ?? "Subject")
                              .join(", ")}`}
                    </p>

                    {subjectClassId === classId ? (
                      <div className="stack stack--sm" style={{ marginTop: "0.5rem" }}>
                        {subjectClassEarly ? (
                          <Alert variant="info">
                            Early-years class: this teacher covers all learning
                            areas. There is nothing to choose.
                          </Alert>
                        ) : (
                          <>
                            <div className="cluster" style={{ flexWrap: "wrap" }}>
                              {subjectOptions.map((option) => (
                                <label
                                  key={option.key}
                                  className="cluster"
                                  style={{ gap: 6 }}
                                >
                                  <input
                                    type="checkbox"
                                    checked={checkedSubjects.includes(option.key)}
                                    onChange={(event) =>
                                      setCheckedSubjects((current) =>
                                        event.target.checked
                                          ? [...current, option.key]
                                          : current.filter(
                                              (key) => key !== option.key,
                                            ),
                                      )
                                    }
                                  />
                                  {option.label}
                                </label>
                              ))}
                            </div>
                            <div className="cluster">
                              <Button
                                size="sm"
                                loading={savingSubjects}
                                onClick={() => void saveSubjects()}
                              >
                                Save subjects
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() =>
                                  setCheckedSubjects(
                                    subjectOptions.map((option) => option.key),
                                  )
                                }
                              >
                                Select all
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => setCheckedSubjects([])}
                              >
                                Clear
                              </Button>
                            </div>
                          </>
                        )}
                      </div>
                    ) : null}
                  </div>
                  {canManage ? (
                    <div className="record__actions">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          setSwitchFrom({
                            classId,
                            className: row.className ?? "Class",
                          });
                          setSwitchTo("");
                          setSwitchConflict(false);
                          setError(null);
                          setNotice(null);
                        }}
                      >
                        Switch class
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => openSubjects(classId)}
                      >
                        {subjectClassId === classId
                          ? "Hide subjects"
                          : "Subjects taught"}
                      </Button>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>

          {error ? <Alert variant="error">{error}</Alert> : null}
          {notice ? <Alert variant="success">{notice}</Alert> : null}

        </CardBody>
      </Card>

      <Modal
        open={switchFrom !== null}
        onClose={() => {
          setSwitchFrom(null);
          setSwitchConflict(false);
        }}
        title="Switch class"
        description={
          switchFrom
            ? `Move this teacher from ${switchFrom.className} to another class.`
            : undefined
        }
        size="sm"
      >
        <div className="stack stack--sm">
          <SelectField
            label="Move to class"
            value={switchTo}
            onChange={(event) => {
              setSwitchTo(event.target.value);
              setSwitchConflict(false);
              setSwitchSubjectMode("all");
              setSwitchSubjectKeys([]);
            }}
            options={[
              { value: "", label: "Choose a class" },
              ...classes
                .filter((item) => item.id !== switchFrom?.classId)
                .map((item) => ({ value: item.id, label: item.name })),
            ]}
          />

          {switchTo ? (
            switchEarly ? (
              <p className="muted" style={{ margin: 0 }}>
                Early years: this teacher covers all subjects.
              </p>
            ) : (
              <div className="stack stack--sm">
                <p className="field__label" style={{ margin: 0 }}>
                  Subjects for this teacher in{" "}
                  {classes.find((item) => item.id === switchTo)?.name ??
                    "the new class"}
                </p>
                <label className="cluster" style={{ gap: 6 }}>
                  <input
                    type="radio"
                    name="switchSubjectsMode"
                    checked={switchSubjectMode === "all"}
                    onChange={() => setSwitchSubjectMode("all")}
                  />
                  All subjects
                </label>
                <label className="cluster" style={{ gap: 6 }}>
                  <input
                    type="radio"
                    name="switchSubjectsMode"
                    checked={switchSubjectMode === "some"}
                    onChange={() => setSwitchSubjectMode("some")}
                  />
                  Choose subjects
                </label>
                {switchSubjectMode === "some" ? (
                  <div className="cluster" style={{ flexWrap: "wrap" }}>
                    {switchSubjectOptions.map((option) => (
                      <label key={option.key} className="cluster" style={{ gap: 6 }}>
                        <input
                          type="checkbox"
                          checked={switchSubjectKeys.includes(option.key)}
                          onChange={(event) =>
                            setSwitchSubjectKeys((current) =>
                              event.target.checked
                                ? [...current, option.key]
                                : current.filter((key) => key !== option.key),
                            )
                          }
                        />
                        {option.label}
                      </label>
                    ))}
                  </div>
                ) : null}
              </div>
            )
          ) : null}

          {switchConflict ? (
            <div className="stack stack--sm">
              <Alert variant="warning">
                {switchConflictName ?? "That class's teacher"} is already the
                class teacher of{" "}
                {classes.find((item) => item.id === switchTo)?.name ??
                  "that class"}
                . Swapping moves them to {switchFrom?.className ?? "this class"}.
              </Alert>

              {sourceEarly ? (
                <p className="muted" style={{ margin: 0 }}>
                  Early years: the other teacher will cover all subjects in{" "}
                  {switchFrom?.className}.
                </p>
              ) : (
                <div className="stack stack--sm">
                  <p className="field__label" style={{ margin: 0 }}>
                    Subjects for {switchConflictName ?? "the other teacher"} in{" "}
                    {switchFrom?.className}
                  </p>
                  <label className="cluster" style={{ gap: 6 }}>
                    <input
                      type="radio"
                      name="swapSubjectsMode"
                      checked={swapSubjectMode === "all"}
                      onChange={() => setSwapSubjectMode("all")}
                    />
                    All subjects
                  </label>
                  <label className="cluster" style={{ gap: 6 }}>
                    <input
                      type="radio"
                      name="swapSubjectsMode"
                      checked={swapSubjectMode === "some"}
                      onChange={() => setSwapSubjectMode("some")}
                    />
                    Choose subjects
                  </label>
                  {swapSubjectMode === "some" ? (
                    <div className="cluster" style={{ flexWrap: "wrap" }}>
                      {sourceSubjectOptions.map((option) => (
                        <label key={option.key} className="cluster" style={{ gap: 6 }}>
                          <input
                            type="checkbox"
                            checked={swapSubjectKeys.includes(option.key)}
                            onChange={(event) =>
                              setSwapSubjectKeys((current) =>
                                event.target.checked
                                  ? [...current, option.key]
                                  : current.filter((key) => key !== option.key),
                              )
                            }
                          />
                          {option.label}
                        </label>
                      ))}
                    </div>
                  ) : null}
                </div>
              )}

              <div className="cluster">
                <Button size="sm" loading={busy} onClick={() => void applySwitch(true)}>
                  Swap teachers
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setSwitchConflict(false);
                    setSwitchConflictName(null);
                  }}
                >
                  Cancel
                </Button>
              </div>
            </div>
          ) : (
            <div className="cluster">
              <Button size="sm" loading={busy} onClick={() => void preflightSwitch()}>
                Continue
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setSwitchFrom(null)}>
                Cancel
              </Button>
            </div>
          )}
        </div>
      </Modal>
    </>
  );
}
