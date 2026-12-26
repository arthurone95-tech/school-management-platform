"use client";

import { ActionMenu } from "@/components/ui/action-menu";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { SelectField, TextField } from "@/components/ui/form";
import { gesLevelLabel } from "@/lib/school/subjects";
import { formatDateTime } from "@/lib/domain/display";
import {
  parseClassCreateInput,
  parseClassUpdateInput,
} from "@/lib/enrolment/requests";
import type { ClassSummary, LearnerSummary } from "@/lib/enrolment/types";
import { roleLabel } from "@/lib/staff/roles";

type ListState =
  | { readonly kind: "loading" }
  | { readonly kind: "ready"; readonly classes: ClassSummary[] }
  | { readonly kind: "error"; readonly message: string };

const NETWORK_MESSAGE =
  "Could not reach the server. Check your connection and try again.";

/**
 * Every class, including deactivated ones: this page is where a class is
 * reactivated, so it must show inactive classes too (D-028).
 */
async function fetchClasses(): Promise<ListState> {
  let response: Response;
  try {
    response = await fetch("/api/staff/classes?includeInactive=true", {
      headers: { Accept: "application/json" },
    });
  } catch {
    return { kind: "error", message: NETWORK_MESSAGE };
  }
  const payload = (await response.json().catch(() => ({}))) as {
    readonly ok?: boolean;
    readonly error?: string;
    readonly classes?: ClassSummary[];
  };
  if (!response.ok || payload.ok !== true || !payload.classes) {
    return {
      kind: "error",
      message: payload.error ?? "The classes could not be loaded.",
    };
  }
  return { kind: "ready", classes: payload.classes };
}

/** Keeps a class print bounded even if a school has an unusually large class. */
const MAX_ROSTER_PAGES = 50;

async function fetchClassLearners(classId: string): Promise<{
  readonly learners: LearnerSummary[];
  readonly total: number;
} | null> {
  const learners: LearnerSummary[] = [];
  let page = 1;
  let total = 0;

  while (page <= MAX_ROSTER_PAGES) {
    const params = new URLSearchParams();
    params.set("page", String(page));
    params.set("status", "active");
    params.set("classId", classId);

    let response: Response;
    try {
      response = await fetch(`/api/staff/learners?${params.toString()}`, {
        headers: { Accept: "application/json" },
      });
    } catch {
      return null;
    }

    const payload = (await response.json().catch(() => ({}))) as {
      readonly ok?: boolean;
      readonly learners?: LearnerSummary[];
      readonly total?: number;
    };
    if (!response.ok || payload.ok !== true || !payload.learners) {
      return null;
    }

    learners.push(...payload.learners);
    total = typeof payload.total === "number" ? payload.total : learners.length;
    if (payload.learners.length === 0 || learners.length >= total) {
      break;
    }
    page += 1;
  }

  return { learners, total };
}

function ClassPrintableList({
  className,
  learners,
  total,
  schoolName,
  printedAt,
}: {
  readonly className: string;
  readonly learners: readonly LearnerSummary[];
  readonly total: number;
  readonly schoolName: string | null;
  readonly printedAt: string;
}) {
  return (
    <div className="terminal-report-card">
      <h2>{className} — class list</h2>
      <p className="muted">
        {schoolName ?? "School"} · Generated {formatDateTime(printedAt)}
      </p>
      {total > learners.length ? (
        <p className="muted">
          Showing {learners.length} of {total} learners in this class.
        </p>
      ) : null}
      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Registration number</th>
              <th>Learner</th>
              <th>Gender</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {learners.map((learner) => (
              <tr key={learner.id}>
                <td>{learner.registrationNumber}</td>
                <td>{`${learner.firstName} ${learner.lastName}`.trim()}</td>
                <td>{learner.gender}</td>
                <td>{learner.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function ClassesClient({
  email,
  role,
  schoolName,
  canRead,
  canManage,
  canViewStudents,
}: {
  readonly email: string;
  readonly role: string;
  readonly schoolName: string | null;
  readonly canRead: boolean;
  readonly canManage: boolean;
  readonly canViewStudents: boolean;
}) {
  const router = useRouter();

  const [listState, setListState] = useState<ListState>({ kind: "loading" });
  const [reloadKey, setReloadKey] = useState(0);

  const [newName, setNewName] = useState("");
  const [copyFromClassId, setCopyFromClassId] = useState("");
  const [renameOriginal, setRenameOriginal] = useState(true);
  const [createError, setCreateError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [provisioning, setProvisioning] = useState(false);
  const [provisionError, setProvisionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [rosterBusyId, setRosterBusyId] = useState<string | null>(null);
  const [rosterError, setRosterError] = useState<string | null>(null);
  const [roster, setRoster] = useState<{
    readonly className: string;
    readonly learners: readonly LearnerSummary[];
    readonly total: number;
    readonly printedAt: string;
  } | null>(null);

  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    if (!canRead) {
      return;
    }
    let cancelled = false;
    void (async () => {
      const next = await fetchClasses();
      if (!cancelled) {
        setListState(next);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [canRead, reloadKey]);

  function reloadList() {
    setListState({ kind: "loading" });
    setReloadKey((key) => key + 1);
  }

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreateError(null);
    setNotice(null);

    const parsed = parseClassCreateInput({ name: newName });
    if (!parsed.ok) {
      setCreateError(parsed.message);
      return;
    }

    setCreating(true);
    try {
      const response = await fetch("/api/staff/classes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...parsed.value,
          ...(copyFromClassId ? { copyFromClassId } : {}),
          ...(copyFromClassId && renameOriginal ? { renameOriginal: true } : {}),
        }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        readonly ok?: boolean;
        readonly error?: string;
        readonly klass?: ClassSummary;
      };

      if (!response.ok || payload.ok !== true || !payload.klass) {
        setCreateError(payload.error ?? "The class could not be created.");
        return;
      }

      setNewName("");
      setCopyFromClassId("");
      setRenameOriginal(true);
      setNotice(`Created ${payload.klass.name}.`);
      reloadList();
    } catch {
      setCreateError(NETWORK_MESSAGE);
    } finally {
      setCreating(false);
    }
  }

  async function provisionGesClasses() {
    setProvisioning(true);
    setProvisionError(null);
    try {
      const response = await fetch("/api/staff/school/provision-ges-classes", {
        method: "POST",
      });
      const payload = (await response.json().catch(() => ({}))) as {
        readonly ok?: boolean;
        readonly error?: string;
        readonly inserted?: number;
      };
      if (!response.ok || payload.ok !== true) {
        setProvisionError(payload.error ?? "The GES classes could not be added.");
        return;
      }
      setNotice(`Added ${payload.inserted ?? 0} GES class(es).`);
      reloadList();
    } catch {
      setProvisionError(NETWORK_MESSAGE);
    } finally {
      setProvisioning(false);
    }
  }

  /**
   * Sends one class change. `body` is already validated by the caller, so the
   * request carries exactly the validated value (the wire format cannot drift
   * from what was checked).
   */
  async function sendClassUpdate(body: {
    readonly classId: string;
    readonly name?: string;
    readonly isActive?: boolean;
  }): Promise<boolean> {
    const parsed = parseClassUpdateInput(body);
    if (!parsed.ok) {
      setActionError(parsed.message);
      return false;
    }

    setActionError(null);
    setBusyId(parsed.value.classId);
    try {
      const response = await fetch("/api/staff/classes/update", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.value),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        readonly ok?: boolean;
        readonly error?: string;
      };

      if (!response.ok || payload.ok !== true) {
        setActionError(payload.error ?? "The class could not be updated.");
        return false;
      }

      return true;
    } catch {
      setActionError(NETWORK_MESSAGE);
      return false;
    } finally {
      setBusyId(null);
    }
  }

  async function handleRename(klass: ClassSummary) {
    const parsed = parseClassUpdateInput({
      classId: klass.id,
      name: editName,
    });
    if (!parsed.ok) {
      setActionError(parsed.message);
      return;
    }
    if (parsed.value.name === klass.name) {
      setEditingId(null);
      setActionError(null);
      return;
    }

    if (await sendClassUpdate({ classId: klass.id, name: editName })) {
      setEditingId(null);
      setNotice(`Renamed ${klass.name}.`);
      reloadList();
    }
  }

  async function handleToggleActive(klass: ClassSummary) {
    const next = !klass.isActive;
    if (await sendClassUpdate({ classId: klass.id, isActive: next })) {
      setConfirmingId(null);
      setNotice(
        next ? `Reactivated ${klass.name}.` : `Deactivated ${klass.name}.`,
      );
      reloadList();
    }
  }

  async function printClassList(klass: ClassSummary) {
    setRoster(null);
    setRosterError(null);
    setRosterBusyId(klass.id);

    try {
      const result = await fetchClassLearners(klass.id);
      if (!result) {
        setRosterError("The class list could not be loaded.");
        return;
      }

      setRoster({
        className: klass.name,
        learners: result.learners,
        total: result.total,
        printedAt: new Date().toISOString(),
      });
      window.setTimeout(() => {
        window.print();
        setRoster(null);
      }, 0);
    } catch {
      setRosterError(NETWORK_MESSAGE);
    } finally {
      setRosterBusyId(null);
    }
  }

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await fetch("/api/staff/sign-out", { method: "POST" });
    } catch {
      // Signing out is best-effort; the redirect below still applies.
    }
    router.replace("/sign-in");
    router.refresh();
  }

  const classes = listState.kind === "ready" ? listState.classes : [];

  const copySource =
    listState.kind === "ready"
      ? (listState.classes.find((klass) => klass.id === copyFromClassId) ?? null)
      : null;

  return (
    <>
      <div className="dashboard-shell stack">
        <PageHeader
          title="Classes"
          description="Classes belong to your school. A student is placed in one active class at a time. Deactivating a class hides it from new enrolment but keeps existing placements."
        />

      {!canRead ? (
          <Alert variant="info">Your role cannot view classes yet.</Alert>
        ) : (
          <>
            {!canManage ? (
              <Alert variant="info">
                Your role cannot change classes. Only a school administrator can
                create, rename or deactivate a class.
              </Alert>
            ) : (
              <Card>
                <CardHeader
                  title="Create a class"
                  description="Class names are unique within your school. Only a new enrolment can use an active class."
                />
                <CardBody className="stack stack--sm">
                  {notice ? <Alert variant="success">{notice}</Alert> : null}
                  {createError ? (
                    <Alert variant="error">{createError}</Alert>
                  ) : null}
                  <form
                    className="inline-form"
                    onSubmit={handleCreate}
                    noValidate
                  >
                    <TextField
                      label="Class name"
                      name="className"
                      autoComplete="off"
                      required
                      value={newName}
                      onChange={(event) => setNewName(event.target.value)}
                    />
                    <SelectField
                      label="Copy from (optional)"
                      name="copyFromClassId"
                      value={copyFromClassId}
                      onChange={(event) => {
                        const id = event.target.value;
                        setCopyFromClassId(id);
                        const base =
                          listState.kind === "ready"
                            ? listState.classes.find((klass) => klass.id === id)
                            : undefined;
                        if (base) {
                          setNewName(
                            `${base.name}${/[0-9]$/.test(base.name) ? "" : " "}B`,
                          );
                        }
                      }}
                      hint="Copies the level, order and subjects to a parallel class, e.g. Basic 4B."
                      options={[
                        { value: "", label: "Do not copy" },
                        ...(listState.kind === "ready"
                          ? listState.classes
                              .filter((klass) => klass.isActive)
                              .map((klass) => ({
                                value: klass.id,
                                label: klass.name,
                              }))
                          : []),
                      ]}
                    />
                    {copySource ? (
                      <label className="cluster" style={{ gap: 8 }}>
                        <input
                          type="checkbox"
                          checked={renameOriginal}
                          onChange={(event) =>
                            setRenameOriginal(event.target.checked)
                          }
                        />
                        Also rename the original to{" "}
                        {copySource.name}
                        {/[0-9]$/.test(copySource.name) ? "" : " "}A
                      </label>
                    ) : null}
                    <Button type="submit" loading={creating}>
                      {creating ? "Creating…" : "Create class"}
                    </Button>
                  </form>
                </CardBody>
              </Card>
            )}

            <Card>
              <CardHeader
                title="Your classes"
                description={
                  listState.kind === "ready" && listState.classes.length > 0
                    ? `${listState.classes.length} class${listState.classes.length === 1 ? "" : "es"} in your school.`
                    : "The classes belonging to your school."
                }
                actions={
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={reloadList}
                    loading={listState.kind === "loading"}
                  >
                    Refresh
                  </Button>
                }
              />
              {rosterError ? (
                <CardBody>
                  <Alert variant="error">{rosterError}</Alert>
                </CardBody>
              ) : null}
              {actionError ? (
                <CardBody>
                  <Alert variant="error">{actionError}</Alert>
                </CardBody>
              ) : listState.kind === "error" ? (
                <CardBody>
                  <Alert variant="error">{listState.message}</Alert>
                </CardBody>
              ) : listState.kind === "loading" ? (
                <CardBody>
                  <p className="muted" role="status">
                    Loading classes…
                  </p>
                </CardBody>
              ) : classes.length === 0 ? (
                <CardBody className="stack stack--sm">
                  <p className="muted">
                    No classes yet. A student cannot be placed until a class
                    exists.
                  </p>
                  {provisionError ? (
                    <Alert variant="error">{provisionError}</Alert>
                  ) : null}
                  {canManage ? (
                    <div>
                      <Button
                        variant="secondary"
                        size="sm"
                        loading={provisioning}
                        onClick={() => void provisionGesClasses()}
                      >
                        Add missing GES classes
                      </Button>
                    </div>
                  ) : null}
                </CardBody>
              ) : (
                <ul className="record-list">
                  {classes.map((klass) => (
                    <li
                      data-slim={editingId !== klass.id && confirmingId !== klass.id ? "" : undefined} className="record" key={klass.id}>
                      <div className="record__main">
                        {editingId === klass.id ? (
                          <div className="stack stack--sm">
                            <TextField
                              label="Class name"
                              name={`rename-${klass.id}`}
                              autoComplete="off"
                              value={editName}
                              onChange={(event) =>
                                setEditName(event.target.value)
                              }
                            />
                            <div className="cluster">
                              <Button
                                size="sm"
                                loading={busyId === klass.id}
                                onClick={() => handleRename(klass)}
                              >
                                Save name
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => {
                                  setEditingId(null);
                                  setActionError(null);
                                }}
                              >
                                Cancel
                              </Button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <p className="record__title">
                              {klass.name}
                              {klass.gesLevel &&
                              klass.name.trim().toLowerCase() !==
                                (gesLevelLabel(klass.gesLevel) ?? "").toLowerCase() ? (
                                <span className="muted">
                                  {" "}· {gesLevelLabel(klass.gesLevel)}
                                </span>
                              ) : null}
                            </p>
                            <p className="record__meta">
                              <span
                                className={`badge badge--${klass.isActive ? "active" : "inactive"}`}
                              >
                                {klass.isActive ? "Active" : "Inactive"}
                              </span>
                            </p>
                          </>
                        )}
                      </div>
                      {(canViewStudents || canManage) && editingId !== klass.id && confirmingId !== klass.id ? (
                        <div className="row-menu">
                          <ActionMenu
                            items={[
                              ...(canViewStudents
                                ? [{ label: "Print class list", onSelect: () => void printClassList(klass) }]
                                : []),
                              ...(canManage
                                ? [
                                    {
                                      label: "Rename",
                                      onSelect: () => {
                                        setEditingId(klass.id);
                                        setEditName(klass.name);
                                        setActionError(null);
                                      },
                                    },
                                    {
                                      label: klass.isActive ? "Deactivate" : "Reactivate",
                                      onSelect: () => {
                                        if (klass.isActive) setConfirmingId(klass.id);
                                        else void handleToggleActive(klass);
                                      },
                                    },
                                  ]
                                : []),
                            ]}
                          />
                        </div>
                      ) : null}
                      {canViewStudents && editingId !== klass.id ? (
                        <div className="record__actions">
                          <Button
                            variant="ghost"
                            size="sm"
                            loading={rosterBusyId === klass.id}
                            onClick={() => void printClassList(klass)}
                          >
                            Print class list
                          </Button>
                        </div>
                      ) : null}
                      {canManage && editingId !== klass.id ? (
                        <div className="record__actions">
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => {
                              setEditingId(klass.id);
                              setEditName(klass.name);
                              setConfirmingId(null);
                              setActionError(null);
                            }}
                          >
                            Rename
                          </Button>
                          {klass.isActive ? (
                            confirmingId === klass.id ? (
                              <>
                                <Button
                                  variant="danger"
                                  size="sm"
                                  loading={busyId === klass.id}
                                  onClick={() => handleToggleActive(klass)}
                                >
                                  Confirm deactivate
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => setConfirmingId(null)}
                                >
                                  Cancel
                                </Button>
                              </>
                            ) : (
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => {
                                  setConfirmingId(klass.id);
                                  setActionError(null);
                                }}
                              >
                                Deactivate
                              </Button>
                            )
                          ) : (
                            <Button
                              variant="secondary"
                              size="sm"
                              loading={busyId === klass.id}
                              onClick={() => handleToggleActive(klass)}
                            >
                              Reactivate
                            </Button>
                          )}
                        </div>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </>
        )}
      </div>

      {roster ? (
        <ClassPrintableList
          className={roster.className}
          learners={roster.learners}
          total={roster.total}
          schoolName={schoolName}
          printedAt={roster.printedAt}
        />
      ) : null}
    </>
  );
}
