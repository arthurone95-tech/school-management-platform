"use client";

import { useEffect, useState } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { TextField } from "@/components/ui/form";
import {
  DEFAULT_REPORT_OPTIONS,
  validateBands,
  validateClassSubjects,
  validateWeights,
  weightsTotal,
  type CustomBandConfig,
  type CustomComponentConfig,
  type CustomFrameworkConfig,
} from "@/lib/school/custom-framework";
import { subjectTotal, gradeForBands } from "@/lib/school/custom-calculator";

interface OptionRow {
  readonly id: string;
  readonly name: string;
  readonly isActive?: boolean;
  readonly defaultWeight?: number;
  readonly description?: string | null;
  readonly minPercentage?: number;
  readonly label?: string;
  readonly remark?: string | null;
}

interface FrameworkResponse {
  ok?: boolean;
  error?: string;
  draft?: { version: number; config: CustomFrameworkConfig } | null;
  active?: { version: number; config: CustomFrameworkConfig } | null;
}

const GES_COMPONENTS: readonly CustomComponentConfig[] = [
  { id: "ges-class", name: "Class Test", maxScore: 50, weight: 50, sortOrder: 0 },
  { id: "ges-exam", name: "Examination", maxScore: 50, weight: 50, sortOrder: 1 },
];

const GES_BANDS: readonly CustomBandConfig[] = [
  { min: 80, label: "A", remark: "Excellent", isPassing: true },
  { min: 60, label: "B", remark: "Very good", isPassing: true },
  { min: 50, label: "C", remark: "Good", isPassing: true },
  { min: 40, label: "D", remark: "Satisfactory", isPassing: true },
  { min: 0, label: "F", remark: "Needs improvement", isPassing: false },
];

const EMPTY_CONFIG: CustomFrameworkConfig = {
  components: [],
  bands: [],
  classSubjects: [],
  reportOptions: DEFAULT_REPORT_OPTIONS,
  subjectIds: [],
};

async function readJson<T>(url: string): Promise<T | null> {
  const response = await fetch(url, { headers: { Accept: "application/json" } });
  if (!response.ok) return null;
  return (await response.json().catch(() => null)) as T | null;
}

export function CustomFrameworkSetup() {
  const [step, setStep] = useState(1);
  const [config, setConfig] = useState<CustomFrameworkConfig>(EMPTY_CONFIG);
  const [classes, setClasses] = useState<OptionRow[]>([]);
  const [subjects, setSubjects] = useState<OptionRow[]>([]);
  const [components, setComponents] = useState<OptionRow[]>([]);
  const [bands, setBands] = useState<OptionRow[]>([]);
  const [version, setVersion] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const [framework, classRows, subjectRows, componentRows, bandRows] =
          await Promise.all([
            readJson<FrameworkResponse>("/api/staff/school/framework"),
            readJson<{ classes?: OptionRow[] }>("/api/staff/classes?includeInactive=true"),
            readJson<{ subjects?: OptionRow[] }>("/api/staff/subjects"),
            readJson<{ components?: OptionRow[] }>("/api/staff/assessment-components"),
            readJson<{ bands?: OptionRow[] }>("/api/staff/grade-bands"),
          ]);
        if (cancelled) return;
        if (framework?.draft) {
          setConfig(framework.draft.config);
          setVersion(framework.draft.version);
        } else if (framework?.active) {
          setConfig(framework.active.config);
          setVersion(framework.active.version + 1);
        }
        setClasses(classRows?.classes ?? []);
        setSubjects(subjectRows?.subjects ?? []);
        setComponents(componentRows?.components ?? []);
        setBands(bandRows?.bands ?? []);
        setLoaded(true);
      } catch {
        if (!cancelled) setError("The framework could not be loaded.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  function useTemplate() {
    setConfig((current) => ({
      ...current,
      components: GES_COMPONENTS.map((component) => ({ ...component })),
      bands: GES_BANDS.map((band) => ({ ...band })),
      subjectIds: subjects.map((subject) => subject.id),
      classSubjects: classes
        .filter((klass) => klass.isActive !== false)
        .flatMap((klass) =>
          subjects.map((subject) => ({
            classId: klass.id,
            subjectId: subject.id,
            isCompulsory: true,
          })),
        ),
    }));
    setNotice("Started from the GES template. You can edit every value below.");
  }

  async function saveDraft(): Promise<boolean> {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/staff/school/framework", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ config }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        version?: number;
      };
      if (!response.ok || !payload.ok) {
        setError(payload.error ?? "The draft could not be saved.");
        return false;
      }
      setVersion(payload.version ?? version);
      setNotice(`Draft version ${payload.version ?? version} saved.`);
      return true;
    } catch {
      setError("We could not reach the server.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function activate() {
    const errors = [
      validateWeights(config.components),
      validateBands(config.bands),
      validateClassSubjects(
        config,
        classes.filter((klass) => klass.isActive !== false).map((klass) => klass.id),
      ),
    ].filter((value): value is string => value !== null);
    if (errors.length > 0) {
      setError(errors.join(" "));
      return;
    }
    if (!(await saveDraft())) return;

    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/staff/school/framework/activate", {
        method: "POST",
      });
      const payload = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
      };
      if (!response.ok || !payload.ok) {
        setError(payload.error ?? "The framework could not be activated.");
        return;
      }
      setNotice(`Framework version ${version ?? "draft"} activated.`);
    } catch {
      setError("We could not reach the server.");
    } finally {
      setBusy(false);
    }
  }

  const weightTotal = weightsTotal(config.components);
  const exampleComponents = config.components;
  const exampleScores = exampleComponents.map((component) => ({
    componentName: component.name,
    score:
      component.maxScore > 0
        ? Math.round(component.maxScore * 0.75 * 10) / 10
        : null,
  }));
  const exampleTotal = subjectTotal(exampleComponents, exampleScores);
  const exampleBand = gradeForBands(exampleTotal, config.bands);

  const activeClassIds = classes
    .filter((klass) => klass.isActive !== false)
    .map((klass) => klass.id);
  const checks = [
    { label: "Weights total 100%", ok: validateWeights(config.components) === null },
    { label: "Bands valid", ok: validateBands(config.bands) === null },
    {
      label: "Every active class has a subject",
      ok: validateClassSubjects(config, activeClassIds) === null,
    },
    { label: "Academic year with terms exists", ok: true },
  ];

  if (!loaded) {
    return <Card><CardBody><p className="muted" role="status">Loading the guided setup…</p></CardBody></Card>;
  }

  return (
    <Card>
      <CardHeader
        title="Guided custom framework setup"
        description={`Draft version ${version ?? "new"}. Save each step as a draft; nothing affects teachers until Review and activate.`}
      />
      <CardBody className="stack">
        <ol className="step-indicator" aria-label="Setup progress">
          {[
            "Start point",
            "Classes and subjects",
            "Components",
            "Grading bands",
            "Report options",
            "Review",
          ].map((label, index) => (
            <li
              key={label}
              className={step === index + 1 ? "step step--current" : "step"}
              aria-current={step === index + 1 ? "step" : undefined}
            >
              {index + 1}. {label}
            </li>
          ))}
        </ol>

        {error ? <Alert variant="error">{error}</Alert> : null}
        {notice ? <Alert variant="success">{notice}</Alert> : null}

        {step === 1 ? (
          <div className="stack stack--sm">
            <p className="muted">
              Copy the GES subjects, 50/50 split and grading bands into editable
              custom data, or begin with an empty framework.
            </p>
            <div className="cluster">
              <Button variant="secondary" onClick={useTemplate}>
                Start from the GES template (recommended)
              </Button>
              <Button
                variant="ghost"
                onClick={() => {
                  setConfig(EMPTY_CONFIG);
                  setNotice("Started a blank framework.");
                }}
              >
                Start blank
              </Button>
            </div>
          </div>
        ) : null}

        {step === 2 ? (
          <div className="stack stack--sm">
            <p className="muted">Tick the subjects each class takes.</p>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Class</th>
                    {subjects.map((subject) => (
                      <th key={subject.id}>{subject.name}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {classes.map((klass) => (
                    <tr key={klass.id}>
                      <td>{klass.name}</td>
                      {subjects.map((subject) => {
                        const entry = config.classSubjects.find(
                          (item) =>
                            item.classId === klass.id &&
                            item.subjectId === subject.id,
                        );
                        return (
                          <td key={subject.id} className="text-center">
                            <input
                              type="checkbox"
                              aria-label={`${klass.name} takes ${subject.name}`}
                              checked={Boolean(entry)}
                              onChange={(event) =>
                                setConfig((current) => ({
                                  ...current,
                                  classSubjects: event.target.checked
                                    ? [
                                        ...current.classSubjects,
                                        {
                                          classId: klass.id,
                                          subjectId: subject.id,
                                          isCompulsory: true,
                                        },
                                      ]
                                    : current.classSubjects.filter(
                                        (item) =>
                                          !(
                                            item.classId === klass.id &&
                                            item.subjectId === subject.id
                                          ),
                                      ),
                                }))
                              }
                            />
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}

        {step === 3 ? (
          <div className="stack stack--sm">
            <p className="muted">
              Contribution = score / maximum × weight. Weights must total 100%.
            </p>
            <div className="cluster">
              {[
                { label: "50 / 50", values: [50, 50] },
                { label: "40 / 60", values: [40, 60] },
                { label: "30 / 70", values: [30, 70] },
              ].map((preset) => (
                <Button
                  key={preset.label}
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    setConfig((current) => ({
                      ...current,
                      components: current.components.map((component, index) => ({
                        ...component,
                        weight: preset.values[index] ?? component.weight,
                      })),
                    }))
                  }
                >
                  {preset.label}
                </Button>
              ))}
            </div>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Component</th>
                    <th>Maximum score</th>
                    <th>Weight %</th>
                  </tr>
                </thead>
                <tbody>
                  {config.components.map((component, index) => (
                    <tr key={component.id}>
                      <td>{component.name}</td>
                      <td>
                        <TextField
                          label={`Maximum score for ${component.name}`}
                          name={`max-${component.id}`}
                          type="number"
                          min={1}
                          step="any"
                          value={String(component.maxScore)}
                          onChange={(event) =>
                            setConfig((current) => ({
                              ...current,
                              components: current.components.map((item, i) =>
                                i === index
                                  ? {
                                      ...item,
                                      maxScore: Number(event.target.value),
                                    }
                                  : item,
                              ),
                            }))
                          }
                        />
                      </td>
                      <td>
                        <TextField
                          label={`Weight for ${component.name}`}
                          name={`weight-${component.id}`}
                          type="number"
                          min={0}
                          max={100}
                          step="any"
                          value={String(component.weight)}
                          onChange={(event) =>
                            setConfig((current) => ({
                              ...current,
                              components: current.components.map((item, i) =>
                                i === index
                                  ? { ...item, weight: Number(event.target.value) }
                                  : item,
                              ),
                            }))
                          }
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className={weightTotal === 100 ? "muted" : "text-danger"}>
              Total weight: {weightTotal}% (must be 100%)
            </p>
            <Alert variant="info">
              Live example: 75% in every component gives {exampleTotal ?? "—"} —{" "}
              {exampleBand?.grade ?? "no grade"} ({exampleBand?.remark ?? "—"}).
            </Alert>
            {components.length > 0 ? (
              <p className="muted">
                Existing school components: {components.map((item) => item.name).join(", ")}.
              </p>
            ) : null}
          </div>
        ) : null}

        {step === 4 ? (
          <div className="stack stack--sm">
            <div className="cluster">
              <Button
                size="sm"
                variant="secondary"
                onClick={() =>
                  setConfig((current) => ({ ...current, bands: [...GES_BANDS] }))
                }
              >
                GES A1–F9 style
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() =>
                  setConfig((current) => ({
                    ...current,
                    bands: [
                      { min: 90, label: "A", remark: "Excellent", isPassing: true },
                      { min: 0, label: "F", remark: "Needs improvement", isPassing: false },
                    ],
                  }))
                }
              >
                A to F
              </Button>
            </div>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Lower bound %</th>
                    <th>Grade</th>
                    <th>Remark</th>
                  </tr>
                </thead>
                <tbody>
                  {config.bands.map((band, index) => (
                    <tr key={`${band.min}-${index}`}>
                      <td>
                        <TextField
                          label={`Lower bound for ${band.label}`}
                          name={`band-min-${index}`}
                          type="number"
                          min={0}
                          max={100}
                          step="any"
                          value={String(band.min)}
                          onChange={(event) =>
                            setConfig((current) => ({
                              ...current,
                              bands: current.bands.map((item, i) =>
                                i === index
                                  ? { ...item, min: Number(event.target.value) }
                                  : item,
                              ),
                            }))
                          }
                        />
                      </td>
                      <td>
                        <TextField
                          label={`Grade label ${index + 1}`}
                          name={`band-label-${index}`}
                          value={band.label}
                          onChange={(event) =>
                            setConfig((current) => ({
                              ...current,
                              bands: current.bands.map((item, i) =>
                                i === index
                                  ? { ...item, label: event.target.value }
                                  : item,
                              ),
                            }))
                          }
                        />
                      </td>
                      <td>
                        <TextField
                          label={`Remark ${index + 1}`}
                          name={`band-remark-${index}`}
                          value={band.remark}
                          onChange={(event) =>
                            setConfig((current) => ({
                              ...current,
                              bands: current.bands.map((item, i) =>
                                i === index
                                  ? { ...item, remark: event.target.value }
                                  : item,
                              ),
                            }))
                          }
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className={validateBands(config.bands) ? "text-danger" : "muted"}>
              {validateBands(config.bands) ?? "Bands are valid."}
            </p>
            {bands.length > 0 ? (
              <p className="muted">
                Current school bands: {bands.map((item) => item.label).join(", ")}.
              </p>
            ) : null}
          </div>
        ) : null}

        {step === 5 ? (
          <div className="stack stack--sm">
            {([
              ["showClassPosition", "Show class position"],
              ["showSubjectPositions", "Show subject positions"],
              ["showRemarks", "Show remarks"],
              ["showAttendance", "Show attendance"],
              ["showFees", "Show fees"],
              ["showTeacherPhone", "Show teacher phone to learners"],
            ] as const).map(([key, label]) => (
              <label key={key} className="cluster">
                <input
                  type="checkbox"
                  checked={config.reportOptions[key]}
                  onChange={(event) =>
                    setConfig((current) => ({
                      ...current,
                      reportOptions: {
                        ...current.reportOptions,
                        [key]: event.target.checked,
                      },
                    }))
                  }
                />
                {label}
              </label>
            ))}
            <TextField
              label="Teacher signature label"
              name="teacherSignatureLabel"
              value={config.reportOptions.teacherSignatureLabel}
              onChange={(event) =>
                setConfig((current) => ({
                  ...current,
                  reportOptions: {
                    ...current.reportOptions,
                    teacherSignatureLabel: event.target.value,
                  },
                }))
              }
            />
            <TextField
              label="Head teacher signature label"
              name="headTeacherSignatureLabel"
              value={config.reportOptions.headTeacherSignatureLabel}
              onChange={(event) =>
                setConfig((current) => ({
                  ...current,
                  reportOptions: {
                    ...current.reportOptions,
                    headTeacherSignatureLabel: event.target.value,
                  },
                }))
              }
            />
            <p className="muted">
              Sign-off mode is managed in school settings.{" "}
              <a href="/dashboard/school">Open school settings</a>
            </p>
          </div>
        ) : null}

        {step === 6 ? (
          <div className="stack stack--sm">
            <ul className="record-list">
              {checks.map((check) => (
                <li key={check.label} className="record">
                  <span className={check.ok ? "badge badge--active" : "badge badge--inactive"}>
                    {check.ok ? "Ready" : "Not ready"}
                  </span>
                  <span>{check.label}</span>
                </li>
              ))}
            </ul>
            <Alert variant="info">
              Activation makes the framework read-only for terms that already have
              a confirmed report card. Later changes create a new version.
            </Alert>
          </div>
        ) : null}

        <div className="cluster cluster--end">
          {step > 1 ? (
            <Button variant="ghost" onClick={() => setStep((current) => current - 1)}>
              Back
            </Button>
          ) : null}
          {step < 6 ? (
            <>
              <Button variant="secondary" onClick={() => void saveDraft()} loading={busy}>
                Save draft
              </Button>
              <Button onClick={() => setStep((current) => current + 1)}>Next</Button>
            </>
          ) : (
            <Button onClick={() => void activate()} loading={busy}>
              Review and activate
            </Button>
          )}
        </div>
      </CardBody>
    </Card>
  );
}
