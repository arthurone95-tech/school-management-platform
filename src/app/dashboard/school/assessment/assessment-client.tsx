"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { TextField } from "@/components/ui/form";
import { parseGradeBandCreateInput } from "@/lib/academics/requests";
import type { GradeBandSummary } from "@/lib/academics/types";
import {
  parseSubjectCreateInput,
  parseSubjectUpdateInput,
} from "@/lib/administration/requests";
import type { SubjectSummary } from "@/lib/administration/types";
import {
  parseClassCreateInput,
  parseClassUpdateInput,
} from "@/lib/enrolment/requests";

const NETWORK_MESSAGE =
  "We could not reach the server. Check your connection and try again.";

type PostResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly message: string };

type Mode = "ges_standard" | "custom";

/**
 * The settings API reports `configured: false` until an administrator picks a
 * framework, so this page needs a distinct state instead of treating a missing
 * mode as a load failure.
 */
type FrameworkState = Mode | "unconfigured";

interface ClassOption {
  readonly id: string;
  readonly name: string;
  readonly isActive: boolean;
}

interface ComponentOption {
  readonly id: string;
  readonly name: string;
  readonly defaultWeight: number;
  readonly description: string | null;
}

async function postJson(url: string, body: unknown): Promise<PostResult> {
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
  const payload = (await response.json().catch(() => ({}))) as {
    readonly ok?: boolean;
    readonly error?: string;
  };
  if (!response.ok || payload.ok !== true) {
    return {
      ok: false,
      message: payload.error ?? "The change could not be saved.",
    };
  }
  return { ok: true };
}

async function getJson<T>(
  url: string,
  pick: (payload: Record<string, unknown>) => T | null,
): Promise<{ ok: true; value: T } | { ok: false; message: string }> {
  let response: Response;
  try {
    response = await fetch(url, { headers: { Accept: "application/json" } });
  } catch {
    return { ok: false, message: NETWORK_MESSAGE };
  }
  const payload = (await response.json().catch(() => ({}))) as Record<
    string,
    unknown
  >;
  const value = pick(payload);
  if (!response.ok || payload["ok"] !== true || value === null) {
    const error = payload["error"];
    return {
      ok: false,
      message:
        typeof error === "string" ? error : "The data could not be loaded.",
    };
  }
  return { ok: true, value };
}

export function AssessmentClient({
  canReadSubjects,
  canManageSubjects,
  canReadGrading,
  canManageGrading,
  canReadClasses,
  canManageClasses,
}: {
  readonly canReadSubjects: boolean;
  readonly canManageSubjects: boolean;
  readonly canReadGrading: boolean;
  readonly canManageGrading: boolean;
  readonly canReadClasses: boolean;
  readonly canManageClasses: boolean;
  readonly canManageSchool: boolean;
}) {
  const [mode, setMode] = useState<FrameworkState | null>(null);
  const [modeError, setModeError] = useState<string | null>(null);

  const [subjects, setSubjects] = useState<SubjectSummary[] | null>(null);
  const [subjectError, setSubjectError] = useState<string | null>(null);
  const [subjectNotice, setSubjectNotice] = useState<string | null>(null);
  const [subjectKey, setSubjectKey] = useState(0);
  const [subjectName, setSubjectName] = useState("");
  const [subjectCode, setSubjectCode] = useState("");
  const [subjectCompulsory, setSubjectCompulsory] = useState(true);
  const [editSubjectCompulsory, setEditSubjectCompulsory] = useState(true);
  const [creatingSubject, setCreatingSubject] = useState(false);
  const [editingSubjectId, setEditingSubjectId] = useState<string | null>(null);
  const [editSubjectName, setEditSubjectName] = useState("");
  const [editSubjectCode, setEditSubjectCode] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const [classes, setClasses] = useState<ClassOption[] | null>(null);
  const [classError, setClassError] = useState<string | null>(null);
  const [classNotice, setClassNotice] = useState<string | null>(null);
  const [classKey, setClassKey] = useState(0);
  const [className, setClassName] = useState("");
  const [creatingClass, setCreatingClass] = useState(false);
  const [editingClassId, setEditingClassId] = useState<string | null>(null);
  const [editClassName, setEditClassName] = useState("");

  const [components, setComponents] = useState<ComponentOption[] | null>(null);
  const [componentError, setComponentError] = useState<string | null>(null);
  const [componentKey, setComponentKey] = useState(0);

  const [bands, setBands] = useState<GradeBandSummary[] | null>(null);
  const [bandError, setBandError] = useState<string | null>(null);
  const [bandNotice, setBandNotice] = useState<string | null>(null);
  const [bandKey, setBandKey] = useState(0);
  const [bandMin, setBandMin] = useState("");
  const [bandLabel, setBandLabel] = useState("");
  const [bandRemark, setBandRemark] = useState("");
  const [bandPassing, setBandPassing] = useState(true);
  const [creatingBand, setCreatingBand] = useState(false);
  const [busyBandId, setBusyBandId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const result = await getJson(
        "/api/staff/school/assessment-mode",
        (payload) => {
          if (payload["configured"] === false) {
            return "unconfigured" as const;
          }
          const value = payload["mode"];
          return value === "ges_standard" || value === "custom" ? value : null;
        },
      );
      if (cancelled) {
        return;
      }
      if (result.ok) {
        setMode(result.value);
      } else {
        setModeError(result.message);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (mode !== "custom" || !canReadSubjects) {
      return;
    }
    let cancelled = false;
    void (async () => {
      const result = await getJson(
        "/api/staff/subjects",
        (payload) =>
          (payload["subjects"] as SubjectSummary[] | undefined) ?? null,
      );
      if (cancelled) {
        return;
      }
      if (result.ok) {
        setSubjects(result.value);
        setSubjectError(null);
      } else {
        setSubjectError(result.message);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [canReadSubjects, mode, subjectKey]);

  useEffect(() => {
    if (mode !== "custom" || !canReadClasses) {
      return;
    }
    let cancelled = false;
    void (async () => {
      const result = await getJson(
        "/api/staff/classes?includeInactive=true",
        (payload) =>
          (payload["classes"] as ClassOption[] | undefined) ?? null,
      );
      if (cancelled) return;
      if (result.ok) {
        setClasses(result.value);
        setClassError(null);
      } else {
        setClassError(result.message);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [canReadClasses, classKey, mode]);

  useEffect(() => {
    if (mode !== "custom" || !canReadGrading) {
      return;
    }
    let cancelled = false;
    void (async () => {
      const result = await getJson(
        "/api/staff/assessment-components",
        (payload) =>
          (payload["components"] as ComponentOption[] | undefined) ?? null,
      );
      if (cancelled) return;
      if (result.ok) {
        setComponents(result.value);
        setComponentError(null);
      } else {
        setComponentError(result.message);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [canReadGrading, componentKey, mode]);

  useEffect(() => {
    if (mode !== "custom" || !canReadGrading) {
      return;
    }
    let cancelled = false;
    void (async () => {
      const result = await getJson(
        "/api/staff/grade-bands",
        (payload) => (payload["bands"] as GradeBandSummary[] | undefined) ?? null,
      );
      if (cancelled) {
        return;
      }
      if (result.ok) {
        setBands(result.value);
        setBandError(null);
      } else {
        setBandError(result.message);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [bandKey, canReadGrading, mode]);

  function reloadSubjects() {
    setSubjects(null);
    setSubjectKey((key) => key + 1);
  }

  async function handleCreateSubject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubjectError(null);
    setSubjectNotice(null);

    const parsed = parseSubjectCreateInput({
      name: subjectName,
      code: subjectCode,
      is_compulsory: subjectCompulsory,
    });
    if (!parsed.ok) {
      setSubjectError(parsed.message);
      return;
    }

    setCreatingSubject(true);
    const result = await postJson("/api/staff/subjects", parsed.value);
    setCreatingSubject(false);
    if (!result.ok) {
      setSubjectError(result.message);
      return;
    }
    setSubjectName("");
    setSubjectCode("");
    setSubjectCompulsory(true);
    setSubjectNotice(`Added ${parsed.value.name}.`);
    reloadSubjects();
  }

  async function sendSubjectUpdate(body: {
    readonly subjectId: string;
    readonly name?: string;
    readonly code?: string | null;
    readonly isActive?: boolean;
    readonly is_compulsory?: boolean;
  }): Promise<boolean> {
    setSubjectError(null);
    setSubjectNotice(null);

    const parsed = parseSubjectUpdateInput(body);
    if (!parsed.ok) {
      setSubjectError(parsed.message);
      return false;
    }

    setBusyId(parsed.value.subjectId);
    const result = await postJson("/api/staff/subjects/update", parsed.value);
    setBusyId(null);
    if (!result.ok) {
      setSubjectError(result.message);
      return false;
    }
    return true;
  }

  async function handleToggleSubject(subject: SubjectSummary) {
    const next = !subject.isActive;
    if (await sendSubjectUpdate({ subjectId: subject.id, isActive: next })) {
      setSubjectNotice(
        next ? `Reactivated ${subject.name}.` : `Deactivated ${subject.name}.`,
      );
      reloadSubjects();
    }
  }

  async function handleSaveSubject(subject: SubjectSummary) {
    if (
      await sendSubjectUpdate({
        subjectId: subject.id,
        name: editSubjectName,
        code: editSubjectCode,
        is_compulsory: editSubjectCompulsory,
      })
    ) {
      setEditingSubjectId(null);
      setSubjectNotice(`Saved ${editSubjectName}.`);
      reloadSubjects();
    }
  }

  function reloadClasses() {
    setClasses(null);
    setClassKey((key) => key + 1);
  }

  async function handleCreateClass(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setClassError(null);
    setClassNotice(null);
    const parsed = parseClassCreateInput({ name: className });
    if (!parsed.ok) {
      setClassError(parsed.message);
      return;
    }
    setCreatingClass(true);
    const result = await postJson("/api/staff/classes", parsed.value);
    setCreatingClass(false);
    if (!result.ok) {
      setClassError(result.message);
      return;
    }
    setClassName("");
    setClassNotice(`Added class ${parsed.value.name}.`);
    reloadClasses();
  }

  async function handleSaveClass(classId: string) {
    setClassError(null);
    setClassNotice(null);
    const parsed = parseClassUpdateInput({ classId, name: editClassName });
    if (!parsed.ok) {
      setClassError(parsed.message);
      return;
    }
    setBusyId(classId);
    const result = await postJson("/api/staff/classes/update", parsed.value);
    setBusyId(null);
    if (!result.ok) {
      setClassError(result.message);
      return;
    }
    setEditingClassId(null);
    setClassNotice(`Saved class ${editClassName}.`);
    reloadClasses();
  }

  async function handleToggleClass(item: ClassOption) {
    setClassError(null);
    setClassNotice(null);
    const parsed = parseClassUpdateInput({
      classId: item.id,
      isActive: !item.isActive,
    });
    if (!parsed.ok) {
      setClassError(parsed.message);
      return;
    }
    setBusyId(item.id);
    const result = await postJson("/api/staff/classes/update", parsed.value);
    setBusyId(null);
    if (!result.ok) {
      setClassError(result.message);
      return;
    }
    setClassNotice(item.isActive ? `Deactivated ${item.name}.` : `Reactivated ${item.name}.`);
    reloadClasses();
  }

  async function handleCreateBand(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBandError(null);
    setBandNotice(null);

    const parsed = parseGradeBandCreateInput({
      minPercentage: Number(bandMin),
      label: bandLabel,
      remark: bandRemark,
      isPassing: bandPassing,
    });
    if (!parsed.ok) {
      setBandError(parsed.message);
      return;
    }

    setCreatingBand(true);
    const created = await postJson("/api/staff/grade-bands", parsed.value);
    setCreatingBand(false);

    if (!created.ok) {
      setBandError(created.message);
      return;
    }
    setBandMin("");
    setBandLabel("");
    setBandRemark("");
    setBandNotice("Grade band added.");
    setBands(null);
    setBandKey((key) => key + 1);
  }

  async function handleToggleBandPassing(band: GradeBandSummary) {
    setBandError(null);
    setBandNotice(null);
    setBusyBandId(band.id);
    const done = await postJson("/api/staff/grade-bands/update", {
      bandId: band.id,
      isPassing: !band.isPassing,
    });
    setBusyBandId(null);
    if (!done.ok) {
      setBandError(done.message);
      return;
    }
    setBands(null);
    setBandKey((key) => key + 1);
  }

  async function handleDeleteBand(band: GradeBandSummary) {
    setBandError(null);
    setBandNotice(null);
    setBusyBandId(band.id);
    const done = await postJson("/api/staff/grade-bands/update", {
      bandId: band.id,
      action: "delete",
    });
    setBusyBandId(null);
    if (!done.ok) {
      setBandError(done.message);
      return;
    }
    setBandNotice(
      "Grade band removed. Marks already recorded keep their score and percentage.",
    );
    setBands(null);
    setBandKey((key) => key + 1);
  }

  return (
    <div className="dashboard-shell stack">
      <PageHeader
        title="Custom assessment framework"
        description="Configure the subjects and grade boundaries your school uses. These settings apply only to this school and only while custom assessment is the active mode."
        actions={
          <Link className="btn btn--ghost btn--sm" href="/dashboard/school">
            <span aria-hidden="true">←</span> Back to school settings
          </Link>
        }
      />

      {modeError ? <Alert variant="error">{modeError}</Alert> : null}

      {mode === null ? (
        modeError === null ? (
          <p className="muted" role="status">
            Loading the assessment framework…
          </p>
        ) : null
      ) : mode === "unconfigured" ? (
        <Card>
          <CardHeader
            title="No framework has been selected yet"
            description="The GES framework is applied by default until an administrator chooses one in school settings. Custom subjects and grade boundaries only take effect once custom assessment is active."
          />
          <CardBody className="stack stack--sm">
            <div className="cluster cluster--end">
              <Link
                className="btn btn--primary"
                href="/dashboard/school#assessment-grading"
              >
                Choose a framework
              </Link>
            </div>
          </CardBody>
        </Card>
      ) : mode === "ges_standard" ? (
        <Card>
          <CardHeader
            title="The GES / NaCCA standard is active"
            description="Your school uses the read-only GES preset. Custom subjects and grade bands are not applied while that preset is active."
          />
          <CardBody className="stack stack--sm">
            <Alert variant="info">
              Switch to <strong>custom assessment</strong> in school settings before
              configuring your own subjects and grading scale.
            </Alert>
            <div className="cluster cluster--end">
              <Link className="btn btn--primary" href="/dashboard/school">
                Go to school settings
              </Link>
            </div>
          </CardBody>
        </Card>
      ) : (
        <>
          {!canReadSubjects && !canReadGrading ? (
            <Alert variant="info">
              Your role cannot view the custom framework configuration.
            </Alert>
          ) : null}

          {canReadSubjects ? (
            <Card>
              <CardHeader
                title="Subjects"
                description="Subjects taught by your school. Deactivating a subject removes it from new assignments but keeps past records interpretable."
                actions={
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={reloadSubjects}
                    loading={subjects === null && subjectError === null}
                  >
                    Refresh
                  </Button>
                }
              />
              <CardBody className="stack stack--sm">
                {subjectNotice ? (
                  <Alert variant="success">{subjectNotice}</Alert>
                ) : null}
                {subjectError ? (
                  <Alert variant="error">{subjectError}</Alert>
                ) : null}

                {canManageSubjects ? (
                  <form
                    className="inline-form"
                    onSubmit={handleCreateSubject}
                    noValidate
                  >
                    <TextField
                      label="Subject name"
                      name="subjectName"
                      autoComplete="off"
                      required
                      value={subjectName}
                      onChange={(event) => setSubjectName(event.target.value)}
                    />
                    <TextField
                      label="Code (optional)"
                      name="subjectCode"
                      autoComplete="off"
                      value={subjectCode}
                      onChange={(event) => setSubjectCode(event.target.value)}
                    />
                    <span className="cluster">
                      <input
                        id="subject-compulsory"
                        type="checkbox"
                        checked={subjectCompulsory}
                        onChange={(event) =>
                          setSubjectCompulsory(event.target.checked)
                        }
                      />
                      <label htmlFor="subject-compulsory">Compulsory</label>
                    </span>
                    <Button type="submit" loading={creatingSubject}>
                      {creatingSubject ? "Adding…" : "Add subject"}
                    </Button>
                  </form>
                ) : (
                  <Alert variant="info">Your role cannot change subjects.</Alert>
                )}

                {subjects === null ? (
                  subjectError === null ? (
                    <p className="muted" role="status">
                      Loading subjects…
                    </p>
                  ) : null
                ) : subjects.length === 0 ? (
                  <p className="muted">No subjects yet.</p>
                ) : (
                  <ul className="record-list">
                    {subjects.map((subject) => (
                      <li className="record" key={subject.id}>
                        <div className="record__main">
                          {editingSubjectId === subject.id ? (
                            <form
                              className="inline-form"
                              onSubmit={(event) => {
                                event.preventDefault();
                                void handleSaveSubject(subject);
                              }}
                              noValidate
                            >
                              <TextField
                                label="Subject name"
                                name={`subject-name-${subject.id}`}
                                autoComplete="off"
                                value={editSubjectName}
                                onChange={(event) =>
                                  setEditSubjectName(event.target.value)
                                }
                              />
                              <TextField
                                label="Code (optional)"
                                name={`subject-code-${subject.id}`}
                                autoComplete="off"
                                value={editSubjectCode}
                                onChange={(event) =>
                                  setEditSubjectCode(event.target.value)
                                }
                              />
                              <span className="cluster">
                                <input
                                  id={`subject-compulsory-${subject.id}`}
                                  type="checkbox"
                                  checked={editSubjectCompulsory}
                                  onChange={(event) =>
                                    setEditSubjectCompulsory(event.target.checked)
                                  }
                                />
                                <label htmlFor={`subject-compulsory-${subject.id}`}>
                                  Compulsory
                                </label>
                              </span>
                              <Button
                                type="submit"
                                size="sm"
                                loading={busyId === subject.id}
                              >
                                Save subject
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => setEditingSubjectId(null)}
                              >
                                Cancel
                              </Button>
                            </form>
                          ) : (
                            <>
                              <p className="record__title">
                                {subject.name}
                                {subject.code ? (
                                  <span className="muted">
                                    {" "}
                                    ({subject.code})
                                  </span>
                                ) : null}
                              </p>
                              <p className="record__meta">
                                <span
                                  className={`badge badge--${subject.isActive ? "active" : "inactive"}`}
                                >
                                  {subject.isActive ? "Active" : "Inactive"}
                                </span>
                                <span className="badge">
                                  {subject.is_compulsory ? "Compulsory" : "Optional"}
                                </span>
                              </p>
                            </>
                          )}
                        </div>
                        {canManageSubjects &&
                        editingSubjectId !== subject.id ? (
                          <div className="record__actions">
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => {
                                setEditingSubjectId(subject.id);
                                setEditSubjectName(subject.name);
                                setEditSubjectCode(subject.code ?? "");
                                setEditSubjectCompulsory(subject.is_compulsory);
                              }}
                            >
                              Edit
                            </Button>
                            <Button
                              variant={subject.isActive ? "danger" : "secondary"}
                              size="sm"
                              loading={busyId === subject.id}
                              onClick={() => void handleToggleSubject(subject)}
                            >
                              {subject.isActive ? "Deactivate" : "Reactivate"}
                            </Button>
                          </div>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                )}
              </CardBody>
            </Card>
          ) : null}

          {canReadClasses ? (
            <Card>
              <CardHeader
                title="Classes"
                description="Create and maintain the class names used by the custom framework. Past placements stay intact; retire a class instead of deleting it."
                actions={
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={reloadClasses}
                    loading={classes === null && classError === null}
                  >
                    Refresh
                  </Button>
                }
              />
              <CardBody className="stack stack--sm">
                {classNotice ? <Alert variant="success">{classNotice}</Alert> : null}
                {classError ? <Alert variant="error">{classError}</Alert> : null}

                {canManageClasses ? (
                  <form className="inline-form" onSubmit={handleCreateClass} noValidate>
                    <TextField
                      label="Class name"
                      name="className"
                      autoComplete="off"
                      required
                      value={className}
                      onChange={(event) => setClassName(event.target.value)}
                    />
                    <Button type="submit" loading={creatingClass}>
                      {creatingClass ? "Adding…" : "Add class"}
                    </Button>
                  </form>
                ) : (
                  <Alert variant="info">Your role cannot change classes.</Alert>
                )}

                {classes === null ? (
                  classError === null ? (
                    <p className="muted" role="status">Loading classes…</p>
                  ) : null
                ) : classes.length === 0 ? (
                  <p className="muted">No classes yet.</p>
                ) : (
                  <ul className="record-list">
                    {classes.map((item) => (
                      <li className="record" key={item.id}>
                        <div className="record__main">
                          {editingClassId === item.id ? (
                            <form
                              className="inline-form"
                              onSubmit={(event) => {
                                event.preventDefault();
                                void handleSaveClass(item.id);
                              }}
                              noValidate
                            >
                              <TextField
                                label="Class name"
                                name={`class-name-${item.id}`}
                                autoComplete="off"
                                value={editClassName}
                                onChange={(event) =>
                                  setEditClassName(event.target.value)
                                }
                              />
                              <Button
                                type="submit"
                                size="sm"
                                loading={busyId === item.id}
                              >
                                Save
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => setEditingClassId(null)}
                              >
                                Cancel
                              </Button>
                            </form>
                          ) : (
                            <>
                              <p className="record__title">{item.name}</p>
                              <p className="record__meta">
                                <span className="badge">
                                  {item.isActive ? "Active" : "Inactive"}
                                </span>
                              </p>
                            </>
                          )}
                        </div>
                        {canManageClasses && editingClassId !== item.id ? (
                          <div className="record__actions">
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => {
                                setEditingClassId(item.id);
                                setEditClassName(item.name);
                              }}
                            >
                              Rename
                            </Button>
                            <Button
                              variant={item.isActive ? "danger" : "secondary"}
                              size="sm"
                              loading={busyId === item.id}
                              onClick={() => void handleToggleClass(item)}
                            >
                              {item.isActive ? "Deactivate" : "Reactivate"}
                            </Button>
                          </div>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                )}
              </CardBody>
            </Card>
          ) : null}

          {canReadGrading ? (
            <Card>
              <CardHeader
                title="Assessment components"
                description="Components configured for the school. Edit weights in the guided draft and activate a version to make them effective."
                actions={
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setComponents(null);
                      setComponentKey((key) => key + 1);
                    }}
                    loading={components === null && componentError === null}
                  >
                    Refresh
                  </Button>
                }
              />
              <CardBody className="stack stack--sm">
                {componentError ? <Alert variant="info">{componentError}</Alert> : null}
                {components === null ? (
                  componentError === null ? (
                    <p className="muted" role="status">Loading components…</p>
                  ) : null
                ) : components.length === 0 ? (
                  <p className="muted">No assessment components configured.</p>
                ) : (
                  <ul className="record-list">
                    {components.map((component) => (
                      <li className="record" key={component.id}>
                        <div className="record__main">
                          <p className="record__title">{component.name}</p>
                          <p className="record__meta">
                            <span>Default weight: {component.defaultWeight}%</span>
                            {component.description ? (
                              <span>{component.description}</span>
                            ) : null}
                          </p>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </CardBody>
            </Card>
          ) : null}

          {canReadGrading ? (
            <Card>
              <CardHeader
                title="Grading bands"
                description="Your school’s own grading scale. Without bands, marks are still recorded and reported as percentages."
                actions={
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setBands(null);
                      setBandKey((key) => key + 1);
                    }}
                    loading={bands === null && bandError === null}
                  >
                    Refresh
                  </Button>
                }
              />
              <CardBody className="stack stack--sm">
                {bandNotice ? (
                  <Alert variant="success">{bandNotice}</Alert>
                ) : null}
                {bandError ? <Alert variant="error">{bandError}</Alert> : null}

                <Alert variant="info">
                  A band covers everything from its minimum up to the next band.
                  Add bands from the lowest upwards: a new band that falls inside
                  an existing one is refused, because it would quietly change
                  what last term&rsquo;s grades mean.
                </Alert>

                {canManageGrading ? (
                  <form
                    className="inline-form"
                    onSubmit={handleCreateBand}
                    noValidate
                  >
                    <TextField
                      label="Minimum %"
                      name="bandMin"
                      type="number"
                      min={0}
                      max={100}
                      step="any"
                      required
                      value={bandMin}
                      onChange={(event) => setBandMin(event.target.value)}
                    />
                    <TextField
                      label="Label"
                      name="bandLabel"
                      autoComplete="off"
                      required
                      value={bandLabel}
                      onChange={(event) => setBandLabel(event.target.value)}
                    />
                    <TextField
                      label="Remark (optional)"
                      name="bandRemark"
                      autoComplete="off"
                      value={bandRemark}
                      onChange={(event) => setBandRemark(event.target.value)}
                    />
                    <span className="cluster">
                      <input
                        id="band-passing"
                        type="checkbox"
                        checked={bandPassing}
                        onChange={(event) =>
                          setBandPassing(event.target.checked)
                        }
                      />
                      <label htmlFor="band-passing">Counts as passing</label>
                    </span>
                    <Button type="submit" loading={creatingBand}>
                      {creatingBand ? "Adding…" : "Add band"}
                    </Button>
                  </form>
                ) : (
                  <Alert variant="info">
                    Your role can see the grading scale but not change it.
                  </Alert>
                )}

                {bands === null ? (
                  bandError === null ? (
                    <p className="muted" role="status">
                      Loading grading bands…
                    </p>
                  ) : null
                ) : bands.length === 0 ? (
                  <Alert variant="info">
                    No grading bands configured. Marks will be recorded and
                    reported as percentages only.
                  </Alert>
                ) : (
                  <ul className="record-list">
                    {bands.map((band) => (
                      <li key={band.id} className="record">
                        <div className="record__main">
                          <p className="record__title">{band.label}</p>
                          <p className="record__meta">
                            {band.minPercentage}% and above
                            {band.remark ? ` · ${band.remark}` : ""}
                            {band.isPassing
                              ? ""
                              : " · does not count as passing"}
                          </p>
                        </div>
                        {canManageGrading ? (
                          <div className="record__actions">
                            <Button
                              variant="secondary"
                              size="sm"
                              loading={busyBandId === band.id}
                              onClick={() => void handleToggleBandPassing(band)}
                            >
                              {band.isPassing ? "Not passing" : "Passing"}
                            </Button>
                            <Button
                              variant="danger"
                              size="sm"
                              loading={busyBandId === band.id}
                              onClick={() => void handleDeleteBand(band)}
                            >
                              Remove
                            </Button>
                          </div>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                )}
              </CardBody>
            </Card>
          ) : null}
        </>
      )}
    </div>
  );
}
