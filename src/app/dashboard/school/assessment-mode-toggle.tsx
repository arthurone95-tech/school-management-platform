"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { GesFrameworkReference } from "@/components/assessment/ges-framework-reference";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";

const GES_LINE = "Assessment format: Ghana Education Service (GES) standard";

type Mode = "ges_standard" | "custom";

export function AssessmentModeToggle({
  canConfigure = false,
  canManage = true,
}: {
  readonly canConfigure?: boolean;
  readonly canManage?: boolean;
}) {
  const [customAllowed, setCustomAllowed] = useState<boolean | null>(null);
  const [mode, setMode] = useState<Mode | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [provisioning, setProvisioning] = useState(false);
  const [provisionNotice, setProvisionNotice] = useState<string | null>(null);
  const [classes, setClasses] = useState<
    Array<{ id: string; name: string; gesLevel: string | null }>
  >([]);
  const [levelSavingId, setLevelSavingId] = useState<string | null>(null);

  useEffect(() => {
    if (mode !== "ges_standard") return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/staff/classes", {
          headers: { Accept: "application/json" },
        });
        const payload = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          classes?: Array<{
            id: string;
            name: string;
            gesLevel?: string | null;
          }>;
        };
        if (!cancelled && res.ok && payload.ok && payload.classes) {
          setClasses(
            payload.classes.map((klass) => ({
              id: klass.id,
              name: klass.name,
              gesLevel: klass.gesLevel ?? null,
            })),
          );
        }
      } catch {
        // Leave the list empty; the provision button still works.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [mode]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/staff/school/assessment-mode", {
          headers: { Accept: "application/json" },
        });
        const payload = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          mode?: string | null;
          configured?: boolean;
          customAllowed?: boolean;
          error?: string;
        };
        if (!cancelled) {
          if (!payload.ok || payload.customAllowed === undefined) {
            setError(
              payload.error ?? "The assessment mode could not be loaded.",
            );
          } else {
            setCustomAllowed(payload.customAllowed === true);
            if (payload.configured === false && payload.mode === null) {
              // An allowed school has not chosen yet; leave both buttons
              // unselected so the dashboard prompt still makes sense.
              setMode(null);
            } else if (
              payload.mode === "ges_standard" ||
              payload.mode === "custom"
            ) {
              setMode(payload.mode);
            } else {
              setError("The assessment mode could not be loaded.");
            }
          }
          setLoading(false);
        }
      } catch {
        if (!cancelled) {
          setError("The assessment mode could not be loaded.");
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function provisionGesClasses() {
    setProvisioning(true);
    setProvisionNotice(null);
    try {
      const res = await fetch("/api/staff/school/provision-ges-classes", {
        method: "POST",
      });
      const payload = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        inserted?: number;
        error?: string;
      };
      if (res.ok && payload.ok) {
        setProvisionNotice(
          `Added ${payload.inserted ?? 0} missing GES classes.`,
        );
      } else {
        setError(payload.error ?? "The GES classes could not be added.");
      }
    } catch {
      setError("The GES classes could not be added.");
    } finally {
      setProvisioning(false);
    }
  }

  async function switchMode(next: Mode) {
    if (next === "ges_standard") {
      const confirmed = window.confirm(
        "This adds the standard classes your school does not have yet. Existing classes are not changed.",
      );
      if (!confirmed) return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/staff/school/assessment-mode", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: next }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        mode?: string;
        error?: string;
      };
      if (res.ok && payload.ok && (payload.mode === "ges_standard" || payload.mode === "custom")) {
        setMode(payload.mode);
        if (payload.mode === "ges_standard") {
          await provisionGesClasses();
        }
      } else {
        setError(payload.error ?? "The assessment mode could not be saved.");
      }
    } catch {
      setError("The assessment mode could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  if (!loading && !error && customAllowed === false) {
    return (
      <Card>
        <CardHeader title="Assessment and Grading Framework" />
        <CardBody className="stack stack--sm">
          <p className="muted" style={{ margin: 0 }}>
            {GES_LINE}
          </p>
          {provisionNotice ? (
            <Alert variant="success">{provisionNotice}</Alert>
          ) : null}
          {canManage ? (
            <div className="cluster cluster--end">
              <Button
                variant="secondary"
                size="sm"
                loading={provisioning}
                onClick={() => void provisionGesClasses()}
              >
                {provisioning ? "Adding…" : "Add missing GES classes"}
              </Button>
            </div>
          ) : null}
          <GesFrameworkReference />
        </CardBody>
      </Card>
    );
  }

  const needsChoice = !loading && !error && mode === null && canManage;
  const choiceClass = needsChoice ? "assessment-choice--attention" : undefined;

  return (
    <Card>
      <CardHeader
        title="Assessment and Grading Framework"
        description={
          mode === null && !loading && !error
            ? canManage
              ? "No framework has been selected yet. Choose one below to finish setting up grading."
              : "No framework has been selected yet. Only a school administrator can choose one."
            : "Choose how this school records assessments and grades. The two modes are mutually exclusive."
        }
      />
      <CardBody className="stack stack--sm">
        {error ? <Alert variant="error">{error}</Alert> : null}
        {loading ? (
          <p className="muted" role="status">
            Loading…
          </p>
        ) : (
          <>
            <div className="cluster">
              <Button
                variant={mode === "ges_standard" ? "primary" : "secondary"}
                size="sm"
                className={choiceClass}
                disabled={saving || !canManage}
                aria-pressed={mode === "ges_standard"}
                onClick={() => void switchMode("ges_standard")}
              >
                GES Framework
              </Button>
              <Button
                variant={mode === "custom" ? "primary" : "secondary"}
                size="sm"
                className={choiceClass}
                disabled={saving || !canManage}
                aria-pressed={mode === "custom"}
                onClick={() => void switchMode("custom")}
              >
                Full Custom
              </Button>
            </div>

            {!canManage ? (
              <p className="muted" style={{ margin: 0 }}>
                Only a school administrator can change the assessment framework.
              </p>
            ) : null}

            <p className="muted" style={{ margin: 0 }}>
              {mode === "ges_standard"
                ? "Read-only GES preset: standard class hierarchy, NaCCA subjects, 50/50 class-exam split, A1–F9 scale and proficiency descriptors."
                : mode === "custom"
                  ? "Custom mode: your school defines its own subjects, grade boundaries and report card layout."
                  : "No framework has been selected yet. Choose GES Framework or Full Custom above. The dashboard prompt stays visible until you do."}
            </p>

            {mode === "ges_standard" ? (
              <>
                {provisionNotice ? (
                  <Alert variant="success">{provisionNotice}</Alert>
                ) : null}
                <div className="cluster cluster--end">
                  <Button
                    variant="secondary"
                    size="sm"
                    loading={provisioning}
                    onClick={() => void provisionGesClasses()}
                  >
                    {provisioning ? "Adding…" : "Add missing GES classes"}
                  </Button>
                </div>
                {classes.some((klass) => !klass.gesLevel) ? (
                  <Card>
                    <CardHeader
                      title="Assign GES levels to existing classes"
                      description="Classes created before GES was enabled have no level. Set one so their subjects and report cards use the correct template."
                    />
                    <CardBody className="stack stack--sm">
                      {classes
                        .filter((klass) => !klass.gesLevel)
                        .map((klass) => (
                          <div key={klass.id} className="cluster">
                            <span>{klass.name}</span>
                            <select
                              value=""
                              disabled={levelSavingId === klass.id}
                              onChange={async (event) => {
                                const level = event.target.value;
                                if (!level) return;
                                setLevelSavingId(klass.id);
                                try {
                                  const res = await fetch(
                                    "/api/staff/classes/update",
                                    {
                                      method: "POST",
                                      headers: {
                                        "Content-Type": "application/json",
                                      },
                                      body: JSON.stringify({
                                        classId: klass.id,
                                        gesLevel: level,
                                      }),
                                    },
                                  );
                                  if (res.ok) {
                                    setClasses((prev) =>
                                      prev.map((item) =>
                                        item.id === klass.id
                                          ? { ...item, gesLevel: level }
                                          : item,
                                      ),
                                    );
                                  }
                                } finally {
                                  setLevelSavingId(null);
                                }
                              }}
                            >
                              <option value="">Choose level…</option>
                              {[
                                "creche",
                                "nursery1",
                                "nursery2",
                                "kg1",
                                "kg2",
                                "basic1",
                                "basic2",
                                "basic3",
                                "basic4",
                                "basic5",
                                "basic6",
                                "jhs1",
                                "jhs2",
                                "jhs3",
                              ].map((level) => (
                                <option key={level} value={level}>
                                  {level}
                                </option>
                              ))}
                            </select>
                          </div>
                        ))}
                    </CardBody>
                  </Card>
                ) : null}
                <GesFrameworkReference />
              </>
            ) : null}

            {mode === "custom" && canConfigure && customAllowed === true ? (
              <div className="cluster cluster--end">
                <Link
                  className="btn btn--secondary btn--sm"
                  href="/dashboard/school/assessment"
                >
                  Manage custom framework
                </Link>
              </div>
            ) : null}
          </>
        )}
      </CardBody>
    </Card>
  );
}
