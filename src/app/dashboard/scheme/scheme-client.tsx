"use client";

import { useCallback, useEffect, useRef, useState } from "react";

interface ClassOption {
  readonly id: string;
  readonly name: string;
  readonly ges_level: string | null;
  readonly is_active: boolean;
}

interface AcademicYearOption {
  readonly id: string;
  readonly name: string;
  readonly is_current: boolean;
}

interface CurriculumStrand {
  readonly strand_number: number;
  readonly strand_name: string;
  readonly sub_strands: Array<{
    readonly sub_strand_number: number;
    readonly sub_strand_name: string;
  }>;
}

interface SchemeStrand {
  readonly id: string;
  readonly strand_number: number;
  readonly strand_name: string;
  readonly sub_strand_number: number;
  readonly sub_strand_name: string;
  readonly week_range: string | null;
  readonly note: string | null;
  readonly completed: boolean;
  readonly completed_at: string | null;
  readonly carried_over: boolean;
}

interface TermOption {
  readonly id: string;
  readonly name: string;
  readonly academic_year_id: string;
  readonly starts_on: string;
}

interface SchemeClientProps {
  readonly schoolName: string | null;
  readonly schoolId: string;
  readonly teacherId: string;
  readonly classes: ClassOption[];
  readonly academicYears: AcademicYearOption[];
  readonly terms: TermOption[];
  readonly currentYear: { readonly id: string; readonly name: string } | null;
  readonly currentTerm: { readonly id: string; readonly name: string } | null;
}

export function SchemeClient(props: SchemeClientProps) {
  const [termId, setTermId] = useState<string | null>(
    props.currentTerm?.id ?? null,
  );
  const [classId, setClassId] = useState<string | null>(null);
  const [subject, setSubject] = useState<string>("");
  // The academic year always follows the chosen term, so a saved topic can
  // never point at a term from a different year.
  const academicYearId: string | null =
    props.terms.find((term) => term.id === termId)?.academic_year_id ??
    props.currentYear?.id ??
    null;
  const [subjects, setSubjects] = useState<string[]>([]);
  const [levelMessage, setLevelMessage] = useState<string | null>(null);
  // A class with no GES level yet can still be planned for: the teacher picks
  // the curriculum level themself.
  const [levelOptions, setLevelOptions] = useState<string[]>([]);
  const [levelOverride, setLevelOverride] = useState("");
  const levelQuery = levelOverride
    ? `&level=${encodeURIComponent(levelOverride)}`
    : "";

  const [curriculum, setCurriculum] = useState<{
    level: string;
    subject: string;
    strands: CurriculumStrand[];
  } | null>(null);
  const [schemeStrands, setSchemeStrands] = useState<SchemeStrand[]>([]);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerStrand, setDrawerStrand] = useState<{
    strand_number: number;
    strand_name: string;
  } | null>(null);
  const [drawerSubStrand, setDrawerSubStrand] = useState<{
    sub_strand_number: number;
    sub_strand_name: string;
  } | null>(null);
  const [drawerWeekRange, setDrawerWeekRange] = useState("");
  const [drawerNote, setDrawerNote] = useState("");
  // Free-text entries for classes with no built-in strands (e.g. Crèche).
  const [drawerCustomStrand, setDrawerCustomStrand] = useState("");
  const [drawerCustomSubStrand, setDrawerCustomSubStrand] = useState("");
  const [saveAndAddAnother, setSaveAndAddAnother] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [showCarryOver, setShowCarryOver] = useState(false);
  const [carryOverFromTermId, setCarryOverFromTermId] = useState<string | null>(null);
  const [dataVersion, setDataVersion] = useState(0);

  const completedCountRef = useRef(0);
  const totalCountRef = useRef(0);

  useEffect(() => {
    if (!classId) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSubjects([]);
      setLevelMessage(null);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch(
          `/api/staff/scheme/curriculum?classId=${encodeURIComponent(classId)}${levelQuery}`,
          { headers: { Accept: "application/json" } },
        );
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          error?: string;
          subjects?: string[];
          needsLevel?: boolean;
          levels?: string[];
        };
        if (cancelled) return;
        if (res.ok && data.ok && Array.isArray(data.subjects)) {
          setSubjects(data.subjects);
          setLevelMessage(null);
        } else if (data.needsLevel && Array.isArray(data.levels)) {
          setSubjects([]);
          setLevelOptions(data.levels);
          setLevelMessage(null);
        } else {
          setSubjects([]);
          setLevelMessage(
            data.error ??
              "The subjects for this class could not be loaded.",
          );
        }
      } catch {
        if (!cancelled) {
          setSubjects([]);
          setLevelMessage("The subjects for this class could not be loaded.");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [classId, levelQuery]);

  useEffect(() => {
    if (!classId || !subject) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setCurriculum(null);
      setSchemeStrands([]);
      completedCountRef.current = 0;
      totalCountRef.current = 0;
      return;
    }

    let cancelled = false;
    async function load() {
      if (!classId || !subject) return;
      setLoading(true);
      try {
        const classIdStr = classId;
        const termIdStr = termId ?? "";
        const academicYearIdStr = academicYearId ?? "";
        const [currRes, strandsRes] = await Promise.all([
          fetch(
            `/api/staff/scheme/curriculum?classId=${encodeURIComponent(classIdStr)}&subject=${encodeURIComponent(subject)}${levelQuery}`,
            { headers: { Accept: "application/json" } },
          ),
          fetch(
            `/api/staff/scheme/strands?classId=${encodeURIComponent(classIdStr)}&subject=${encodeURIComponent(subject)}&termId=${encodeURIComponent(termIdStr)}&academicYearId=${encodeURIComponent(academicYearIdStr)}`,
            { headers: { Accept: "application/json" } },
          ),
        ]);

        if (cancelled) return;

        const curr = await currRes.json();
        const strands = await strandsRes.json();

        if (cancelled) return;

        if (curr.ok) {
          setCurriculum(curr);
        }
        if (strands.ok) {
          setSchemeStrands(strands.strands);
          totalCountRef.current = strands.strands.length;
          completedCountRef.current = strands.strands.filter(
            (s: SchemeStrand) => s.completed,
          ).length;
        }
      } catch {
        setError("Failed to load scheme data.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [classId, subject, termId, academicYearId, dataVersion, levelQuery]);

  const handleToggleCompleted = useCallback(
    async (id: string, completed: boolean) => {
      setLoading(true);
      try {
        const res = await fetch(
          `/api/staff/scheme/strands/${encodeURIComponent(id)}`,
          {
            method: "PATCH",
            headers: {
              "Content-Type": "application/json",
              Accept: "application/json",
            },
            body: JSON.stringify({ completed }),
          },
        );
        if (!res.ok) throw new Error("Update failed");
        const data = await res.json();
        setSchemeStrands((prev) =>
          prev.map((s) =>
            s.id === id ? { ...s, ...data.strand } : s,
          ),
        );
        setSuccess("Progress updated.");
        setTimeout(() => setSuccess(null), 2000);
      } catch {
        setError("Failed to update progress.");
        setTimeout(() => setError(null), 3000);
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  const isCustomSubject = subject === "Others";

  const handleAddStrand = useCallback(async () => {
    if (!classId || !subject) return;

    let strandNumber: number;
    let strandName: string;
    let subStrandNumber: number;
    let subStrandName: string;

    if (isCustomSubject) {
      strandName = drawerCustomStrand.trim();
      subStrandName = drawerCustomSubStrand.trim();
      if (!strandName || !subStrandName) return;

      // Keep topics with the same strand name together; otherwise take the
      // next free number. The database is unique on (strand, sub-strand).
      const matching = schemeStrands.filter(
        (s) => s.strand_name.trim().toLowerCase() === strandName.toLowerCase(),
      );
      strandNumber =
        matching[0]?.strand_number ??
        schemeStrands.reduce((max, s) => Math.max(max, s.strand_number), 0) + 1;
      const siblings = schemeStrands.filter(
        (s) => s.strand_number === strandNumber,
      );
      subStrandNumber =
        siblings.reduce((max, s) => Math.max(max, s.sub_strand_number), 0) + 1;
    } else {
      if (!drawerStrand || !drawerSubStrand) return;
      strandNumber = drawerStrand.strand_number;
      strandName = drawerStrand.strand_name;
      subStrandNumber = drawerSubStrand.sub_strand_number;
      subStrandName = drawerSubStrand.sub_strand_name;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/staff/scheme/strands", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          academicYearId: academicYearId || null,
          termId: termId || null,
          classId,
          subjectName: subject,
          strandNumber,
          strandName,
          subStrandNumber,
          subStrandName,
          weekRange: drawerWeekRange.trim() || null,
          note: drawerNote.trim() || null,
        }),
      });
      if (!res.ok) throw new Error("Create failed");
      const data = await res.json();

      setSchemeStrands((prev) => [...prev, data.strand]);
      setDrawerOpen(false);
      setDrawerStrand(null);
      setDrawerSubStrand(null);
      setDrawerCustomStrand("");
      setDrawerCustomSubStrand("");
      setDrawerWeekRange("");
      setDrawerNote("");

      if (!saveAndAddAnother) {
        setSuccess("Strand added.");
        setTimeout(() => setSuccess(null), 2000);
      }
    } catch {
      setError("Failed to add strand.");
      setTimeout(() => setError(null), 3000);
    } finally {
      setLoading(false);
    }
  }, [
    drawerStrand,
    drawerSubStrand,
    drawerCustomStrand,
    drawerCustomSubStrand,
    isCustomSubject,
    schemeStrands,
    drawerWeekRange,
    drawerNote,
    classId,
    subject,
    termId,
    academicYearId,
    saveAndAddAnother,
  ]);

  const handleDeleteStrand = useCallback(async (id: string) => {
    if (!window.confirm("Remove this strand from the scheme?")) return;
    setLoading(true);
    try {
      const res = await fetch(
        `/api/staff/scheme/strands/${encodeURIComponent(id)}`,
        { method: "DELETE", headers: { Accept: "application/json" } },
      );
      if (!res.ok) throw new Error("Delete failed");
      setSchemeStrands((prev) => prev.filter((s) => s.id !== id));
      setSuccess("Strand removed.");
      setTimeout(() => setSuccess(null), 2000);
    } catch {
      setError("Failed to remove strand.");
      setTimeout(() => setError(null), 3000);
    } finally {
      setLoading(false);
    }
  }, []);

  const handleClearScheme = useCallback(async () => {
    if (
      !window.confirm(
        "This will clear all scheme rows for the current class, subject and term. Continue?",
      )
    )
      return;
    setLoading(true);
    try {
      const res = await fetch("/api/staff/scheme/clear", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          academicYearId: academicYearId || null,
          termId: termId || null,
          classId: classId || null,
          subjectName: subject || null,
        }),
      });
      if (!res.ok) throw new Error("Clear failed");
      setSchemeStrands([]);
      setSuccess("Scheme cleared.");
      setTimeout(() => setSuccess(null), 2000);
    } catch {
      setError("Failed to clear scheme.");
      setTimeout(() => setError(null), 3000);
    } finally {
      setLoading(false);
    }
  }, [classId, subject, termId, academicYearId]);

  const handleCarryOver = useCallback(async () => {
    if (!carryOverFromTermId) return;
    if (!classId || !subject || !termId || !academicYearId) return;

    setLoading(true);
    try {
      const res = await fetch("/api/staff/scheme/carry-over", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          fromAcademicYearId: academicYearId,
          fromTermId: carryOverFromTermId,
          toAcademicYearId: academicYearId,
          toTermId: termId,
          classId,
          subjectName: subject,
        }),
      });
      if (!res.ok) throw new Error("Carry over failed");
      const data = await res.json();
      setShowCarryOver(false);
      setCarryOverFromTermId(null);
      setDataVersion((v) => v + 1);
      setSuccess(`Carried over ${data.count} unfinished topic(s).`);
      setTimeout(() => setSuccess(null), 2500);
    } catch {
      setError("Failed to carry over topics.");
      setTimeout(() => setError(null), 3000);
    } finally {
      setLoading(false);
    }
  }, [carryOverFromTermId, classId, subject, termId, academicYearId]);

  const progressLabel = `${schemeStrands.filter((s) => s.completed).length} / ${schemeStrands.length} Topics Covered`;
  const progressPercent =
    schemeStrands.length > 0
      ? (schemeStrands.filter((s) => s.completed).length /
          schemeStrands.length) *
        100
      : 0;


  const strandOptions = curriculum?.strands ?? [];
  const subStrandOptions = drawerStrand
    ? strandOptions.find((s) => s.strand_number === drawerStrand.strand_number)
      ?.sub_strands ?? []
    : [];

  return (
    <div className="scheme-page">
      <p className="muted">
        This page is for keeping a copy of the scheme of work your school
        already uses. Add it here for a class, subject and term so you can find
        it quickly instead of searching for the paper copy.
      </p>

      {error && (
        <div className="scheme__banner scheme__banner--error">{error}</div>
      )}
      {success && (
        <div className="scheme__banner scheme__banner--success">{success}</div>
      )}

      <div className="scheme__context-bar">
        <div className="scheme__selector">
          <label className="scheme__label">Term</label>
          <select
            value={termId ?? ""}
            onChange={(e) => setTermId(e.target.value || null)}
            disabled={loading}
            className="scheme__select"
          >
            <option value="">Select term</option>
            {props.terms.map((term) => {
              const year = props.academicYears.find(
                (item) => item.id === term.academic_year_id,
              );
              return (
                <option key={term.id} value={term.id}>
                  {year ? `${term.name} (${year.name})` : term.name}
                </option>
              );
            })}
          </select>
        </div>
        <div className="scheme__selector">
          <label className="scheme__label">Class</label>
          <select
            value={classId ?? ""}
            onChange={(e) => {
              setClassId(e.target.value || null);
              setLevelOverride("");
              setLevelOptions([]);
              setSubject("");
              setCurriculum(null);
              setSchemeStrands([]);
            }}
            disabled={loading}
            className="scheme__select"
          >
            <option value="">Select class</option>
            {props.classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          {levelOptions.length > 0 ? (
            <div className="scheme__selector">
              <label className="scheme__label">
                This class has no level yet. Plan for which level?
              </label>
              <select
                value={levelOverride}
                onChange={(e) => setLevelOverride(e.target.value)}
                className="scheme__select"
              >
                <option value="">Select level</option>
                {levelOptions.map((level) => (
                  <option key={level} value={level}>
                    {curriculumLevelLabel(level)}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
          {levelMessage ? <p className="muted">{levelMessage}</p> : null}
        </div>
        <div className="scheme__selector">
          <label className="scheme__label">Subject</label>
          <select
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            disabled={loading || !classId || subjects.length === 0}
            className="scheme__select"
          >
            <option value="">Select subject</option>
            {subjects.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </div>
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          disabled={loading || !classId || !subject}
          className="scheme__add-strand"
        >
          + Add Strand / Topic
        </button>
      </div>

      <div className="scheme__action-strip">
        <div className="scheme__progress">
          <span className="scheme__progress-label">{progressLabel}</span>
          <div className="scheme__progress-bar">
            <div
              className="scheme__progress-fill"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>
        <div className="scheme__actions">
          <button
            type="button"
            onClick={() => setShowCarryOver(true)}
            disabled={loading || schemeStrands.length === 0}
            className="scheme__btn scheme__btn--outline"
          >
            Carry Over Unfinished
          </button>
          <button
            type="button"
            onClick={handleClearScheme}
            disabled={loading || schemeStrands.length === 0}
            className="scheme__btn scheme__btn--clear"
          >
            Clear Scheme
          </button>
        </div>
      </div>

      {showCarryOver && (
        <div className="scheme__carry-over">
          <h4 className="scheme__carry-over-title">Carry Over Unfinished Topics</h4>
          <p className="scheme__carry-over-hint">
            Select the term to carry unchecked strands from:
          </p>
          <div className="scheme__carry-over-field">
            <label className="scheme__field-label">From Term</label>
            <select
              value={carryOverFromTermId ?? ""}
              onChange={(e) => setCarryOverFromTermId(e.target.value || null)}
              className="scheme__field-select"
            >
              <option value="">Select term</option>
              {props.terms
                .filter((t) => t.id !== termId)
                .map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
            </select>
          </div>
          <div className="scheme__carry-over-actions">
            <button
              type="button"
              onClick={() => setShowCarryOver(false)}
              className="scheme__btn scheme__btn--outline"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleCarryOver}
              disabled={
                loading ||
                !carryOverFromTermId ||
                !classId ||
                !subject ||
                !termId ||
                !academicYearId
              }
              className="scheme__btn scheme__btn--primary"
            >
              Carry Over
            </button>
          </div>
        </div>
      )}

      <div className="scheme__list">
        <table className="scheme__table">
          <thead>
            <tr>
              <th className="scheme__th--check">Done</th>
              <th className="scheme__th--strand">Strand</th>
              <th className="scheme__th--topic">Sub-strand / Topic</th>
              <th className="scheme__th--week">Week / Note</th>
              <th className="scheme__th--status">Status</th>
              <th className="scheme__th--action">Action</th>
            </tr>
          </thead>
          <tbody>
            {schemeStrands.map((strand) => (
              <tr key={strand.id} className="scheme__row">
                <td className="scheme__td--check">
                  <input
                    type="checkbox"
                    checked={strand.completed}
                    onChange={() =>
                      handleToggleCompleted(strand.id, !strand.completed)
                    }
                    disabled={loading}
                    className="scheme__checkbox"
                  />
                </td>
                <td className="scheme__td--strand">
                  <span className="scheme__strand-pill">
                    {strand.strand_name}
                  </span>
                </td>
                <td className="scheme__td--topic">
                  {strand.sub_strand_name}
                </td>
                <td className="scheme__td--week">
                  {strand.week_range || strand.note || "—"}
                </td>
                <td className="scheme__td--status">
                  <span
                    className={`scheme__badge ${
                      strand.completed
                        ? "scheme__badge--completed"
                        : strand.carried_over
                          ? "scheme__badge--carried-over"
                          : "scheme__badge--pending"
                    }`}
                  >
                    {strand.completed
                      ? "Completed"
                      : strand.carried_over
                        ? "Carried Over"
                        : "Pending"}
                  </span>
                </td>
                <td className="scheme__td--action">
                  <button
                    type="button"
                    onClick={() => handleDeleteStrand(strand.id)}
                    disabled={loading}
                    className="scheme__btn--delete"
                    aria-label="Delete strand"
                  >
                    ×
                  </button>
                </td>
              </tr>
            ))}
            {schemeStrands.length === 0 && classId && subject && !loading && (
              <tr>
                <td colSpan={6} className="scheme__empty">
                  No strands added yet. Use &quot;+ Add Strand / Topic&quot; to build your scheme.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div
        className={`scheme__drawer ${
          drawerOpen ? "scheme__drawer--open" : ""
        }`}
      >
        <div
          className="scheme__drawer-backdrop"
          onClick={() => setDrawerOpen(false)}
        />
        <div className="scheme__drawer-panel">
          <div className="scheme__drawer-header">
            <h3 className="scheme__drawer-title">Add Strand / Topic</h3>
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              className="scheme__drawer-close"
              aria-label="Close"
            >
              ×
            </button>
          </div>
          <form onSubmit={(e) => { e.preventDefault(); handleAddStrand(); }}>
            <div className="scheme__drawer-body">
              {isCustomSubject ? (
                <>
                  <p className="scheme__field-hint">
                    This class has no built-in strands. Type your own strand and
                    sub-strand.
                  </p>
                  <div className="scheme__field">
                    <label
                      className="scheme__field-label"
                      htmlFor="custom-strand"
                    >
                      Strand
                    </label>
                    <input
                      id="custom-strand"
                      type="text"
                      value={drawerCustomStrand}
                      onChange={(e) => setDrawerCustomStrand(e.target.value)}
                      placeholder="e.g. Language and Literacy"
                      disabled={loading}
                      className="scheme__field-input"
                    />
                  </div>
                  <div className="scheme__field">
                    <label
                      className="scheme__field-label"
                      htmlFor="custom-sub-strand"
                    >
                      Sub-strand / Topic
                    </label>
                    <input
                      id="custom-sub-strand"
                      type="text"
                      value={drawerCustomSubStrand}
                      onChange={(e) =>
                        setDrawerCustomSubStrand(e.target.value)
                      }
                      placeholder="e.g. Listening and speaking"
                      disabled={loading}
                      className="scheme__field-input"
                    />
                  </div>
                </>
              ) : (
                <>
                  <div className="scheme__field">
                    <label className="scheme__field-label">Strand</label>
                    <select
                      value={
                        drawerStrand?.strand_number.toString() ?? ""
                      }
                      onChange={(e) => {
                        const num = parseInt(e.target.value, 10);
                        const found = strandOptions.find(
                          (s) => s.strand_number === num,
                        );
                        setDrawerStrand(found ?? null);
                        setDrawerSubStrand(null);
                      }}
                      disabled={loading || strandOptions.length === 0}
                      className="scheme__field-select"
                    >
                      <option value="">Select strand</option>
                      {strandOptions.map((s) => (
                        <option key={s.strand_number} value={s.strand_number}>
                          {s.strand_name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="scheme__field">
                    <label className="scheme__field-label">
                      Sub-strand / Topic
                    </label>
                    <select
                      value={
                        drawerSubStrand?.sub_strand_number.toString() ?? ""
                      }
                      onChange={(e) => {
                        const num = parseInt(e.target.value, 10);
                        const found = subStrandOptions.find(
                          (s) => s.sub_strand_number === num,
                        );
                        setDrawerSubStrand(found ?? null);
                      }}
                      disabled={
                        loading ||
                        !drawerStrand ||
                        subStrandOptions.length === 0
                      }
                      className="scheme__field-select"
                    >
                      <option value="">Select sub-strand</option>
                      {subStrandOptions.map((s) => (
                        <option
                          key={s.sub_strand_number}
                          value={s.sub_strand_number}
                        >
                          {s.sub_strand_name}
                        </option>
                      ))}
                    </select>
                  </div>
                </>
              )}
              <div className="scheme__field">
                <label className="scheme__field-label">
                  Custom Topic Name (optional)
                </label>
                <input
                  type="text"
                  value={drawerNote}
                  onChange={(e) => setDrawerNote(e.target.value)}
                  placeholder="e.g. Custom topic for term plan"
                  disabled={loading}
                  className="scheme__field-input"
                />
              </div>
              <div className="scheme__field">
                <label className="scheme__field-label">
                  Week Range / Note (optional)
                </label>
                <input
                  type="text"
                  value={drawerWeekRange}
                  onChange={(e) => setDrawerWeekRange(e.target.value)}
                  placeholder="e.g. Wk 1–2"
                  disabled={loading}
                  className="scheme__field-input"
                />
              </div>
            </div>
            <div className="scheme__drawer-footer">
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                disabled={loading}
                className="scheme__btn scheme__btn--outline"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={
                  loading ||
                  (isCustomSubject
                    ? !drawerCustomStrand.trim() ||
                      !drawerCustomSubStrand.trim()
                    : !drawerStrand || !drawerSubStrand)
                }
                className="scheme__btn scheme__btn--primary"
              >
                {saveAndAddAnother ? "Save & Add Another" : "Save"}
              </button>
              {saveAndAddAnother && (
                <label className="scheme__checkbox-label">
                  <input
                    type="checkbox"
                    checked={saveAndAddAnother}
                    onChange={(e) => setSaveAndAddAnother(e.target.checked)}
                    disabled={loading}
                  />
                  Save & add another
                </label>
              )}
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}

/** Friendly name for a curriculum level key such as "B4" or "B7/JHS1". */
function curriculumLevelLabel(level: string): string {
  if (level === "KG1") return "Kindergarten 1 (also Crèche and Nursery)";
  if (level === "KG2") return "Kindergarten 2";
  const upperBasic = /^B\d+\/JHS(\d)$/.exec(level);
  if (upperBasic) return `Basic ${6 + Number(upperBasic[1])}`;
  const basic = /^B(\d)$/.exec(level);
  if (basic) return `Basic ${basic[1]}`;
  return level;
}
