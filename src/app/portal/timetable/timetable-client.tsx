"use client";

import { useMemo, useState, useSyncExternalStore } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { TextField } from "@/components/ui/form";
import { PageHeader } from "@/components/ui/page-header";

type DayName =
  | "Monday"
  | "Tuesday"
  | "Wednesday"
  | "Thursday"
  | "Friday"
  | "Saturday"
  | "Sunday";

interface TimetableEntry {
  id: string;
  day: DayName;
  subject: string;
  start: string;
  end: string;
}

interface TimetablePlan {
  id: string;
  name: string;
  term: string;
  createdAt: string;
  entries: TimetableEntry[];
}

const STORAGE_KEY = "smp.portal.timetables.v1";
const DAY_ORDER: DayName[] = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];
const DEFAULT_DAYS: DayName[] = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
];

function uid(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `tt_${Date.now()}_${Math.random().toString(16).slice(2)}`;
}

function normalizeDay(value: unknown): DayName | null {
  return typeof value === "string" && (DAY_ORDER as string[]).includes(value)
    ? (value as DayName)
    : null;
}

function normalizeEntry(value: unknown): TimetableEntry | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const r = value as Record<string, unknown>;
  const day = normalizeDay(r.day);
  if (!day) return null;
  const subject = typeof r.subject === "string" ? r.subject : "";
  const start = typeof r.start === "string" ? r.start : "";
  const end = typeof r.end === "string" ? r.end : "";
  const id = typeof r.id === "string" && r.id ? r.id : uid();
  return { id, day, subject, start, end };
}

function normalizePlan(value: unknown): TimetablePlan | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const r = value as Record<string, unknown>;
  const id = typeof r.id === "string" && r.id ? r.id : uid();
  const name =
    typeof r.name === "string" && r.name.trim() ? r.name.trim() : "My timetable";
  const term = typeof r.term === "string" ? r.term : "";
  const createdAt =
    typeof r.createdAt === "string" && r.createdAt
      ? r.createdAt
      : new Date().toISOString();
  const entries = Array.isArray(r.entries)
    ? r.entries.map(normalizeEntry).filter((e): e is TimetableEntry => e !== null)
    : [];
  return { id, name, term, createdAt, entries };
}

function loadPlans(): TimetablePlan[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.map(normalizePlan).filter((p): p is TimetablePlan => p !== null);
  } catch {
    return [];
  }
}

function savePlans(plans: TimetablePlan[]) {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(plans));
}

function emptyPlan(name: string): TimetablePlan {
  return { id: uid(), name, term: "", createdAt: new Date().toISOString(), entries: [] };
}

function sortDays(days: DayName[]): DayName[] {
  return [...days].sort((a, b) => DAY_ORDER.indexOf(a) - DAY_ORDER.indexOf(b));
}

function timeKey(entry: { start: string; end: string }): string {
  return `${entry.start}__${entry.end}`;
}

function formatRange(start: string, end: string): string {
  const s = start || "--:--";
  const e = end || "--:--";
  return `${s} - ${e}`;
}

function compareRanges(
  a: { start: string; end: string },
  b: { start: string; end: string },
): number {
  const sa = a.start || "99:99";
  const sb = b.start || "99:99";
  if (sa !== sb) return sa.localeCompare(sb);
  const ea = a.end || "99:99";
  const eb = b.end || "99:99";
  return ea.localeCompare(eb);
}

function buildTable(entries: TimetableEntry[]) {
  const daySet = new Set<DayName>();
  for (const e of entries) daySet.add(e.day);
  const days = sortDays(daySet.size > 0 ? [...daySet] : [...DEFAULT_DAYS]);

  const rangeMap = new Map<string, { start: string; end: string }>();
  for (const e of entries) {
    if (!e.start && !e.end) continue;
    rangeMap.set(timeKey(e), { start: e.start, end: e.end });
  }
  const ranges = [...rangeMap.values()].sort(compareRanges);

  const cell = new Map<string, string[]>();
  for (const e of entries) {
    if (!e.start && !e.end) continue;
    const key = `${e.day}::${timeKey(e)}`;
    const list = cell.get(key) ?? [];
    const label = e.subject.trim() || "Subject";
    list.push(label);
    cell.set(key, list);
  }

  return { days, ranges, cell };
}

const emptySubscribe = () => () => {};

/** localStorage is unavailable during prerender, so read lazily on the client. */
function loadInitialPlans(): TimetablePlan[] {
  if (typeof window === "undefined") return [];
  return loadPlans();
}

export function PortalTimetableClient() {
  const hydrated = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );
  const [plans, setPlans] = useState<TimetablePlan[]>(loadInitialPlans);
  const [selectedId, setSelectedId] = useState<string | null>(
    () => loadInitialPlans()[0]?.id ?? null,
  );
  const [editing, setEditing] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [status, setStatus] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  const [draftName, setDraftName] = useState("My timetable");
  const [draftTerm, setDraftTerm] = useState("");
  const [draftDays, setDraftDays] = useState<DayName[]>([...DEFAULT_DAYS]);
  const [draftEntries, setDraftEntries] = useState<TimetableEntry[]>([]);

  const selected = plans.find((p) => p.id === selectedId) ?? null;

  const displayEntries = useMemo(() => {
    if (showAll) return plans.flatMap((p) => p.entries);
    if (editing) return draftEntries;
    return selected?.entries ?? [];
  }, [showAll, plans, editing, draftEntries, selected]);

  const table = useMemo(() => buildTable(displayEntries), [displayEntries]);

  function startNew() {
    const name = `Timetable ${plans.length + 1}`;
    const plan = emptyPlan(name);
    setDraftName(plan.name);
    setDraftTerm("");
    setDraftDays([...DEFAULT_DAYS]);
    setDraftEntries([]);
    setSelectedId(plan.id);
    setPlans((prev) => [...prev, plan]);
    setEditing(true);
    setShowAll(false);
    setStatus(null);
  }

  function startEdit() {
    if (!selected) return;
    setDraftName(selected.name);
    setDraftTerm(selected.term || "");
    const present = sortDays([...new Set(selected.entries.map((e) => e.day))]);
    setDraftDays(present.length > 0 ? present : [...DEFAULT_DAYS]);
    setDraftEntries(selected.entries.map((e) => ({ ...e })));
    setEditing(true);
    setShowAll(false);
    setStatus(null);
  }

  function cancelEdit() {
    if (selected && selected.entries.length === 0) {
      const wasNew = !loadPlans().some((p) => p.id === selected.id);
      if (wasNew) {
        const remaining = plans.filter((p) => p.id !== selected.id);
        setPlans(remaining);
        setSelectedId(remaining[0]?.id ?? null);
      }
    }
    setEditing(false);
    setStatus(null);
  }

  function persist(next: TimetablePlan[]) {
    setPlans(next);
    savePlans(next);
  }

  function saveDraft() {
    const name = draftName.trim() || "My timetable";
    const term = draftTerm.trim();
    const cleaned: TimetableEntry[] = draftEntries
      .map((e) => ({ ...e, subject: e.subject.trim() }))
      .filter((e) => e.subject || e.start || e.end);
    if (cleaned.length === 0) {
      setStatus({ kind: "error", text: "Add at least one subject with a time before saving." });
      return;
    }
    for (const e of cleaned) {
      if (!e.start || !e.end) {
        setStatus({ kind: "error", text: "Choose a start and end time for every subject." });
        return;
      }
      if (e.end <= e.start) {
        setStatus({ kind: "error", text: `End time must be after start time for ${e.subject || "a subject"} on ${e.day}.` });
        return;
      }
      if (!e.subject.trim()) {
        setStatus({ kind: "error", text: `Enter a subject name for every row on ${e.day}.` });
        return;
      }
    }

    const id = selectedId ?? uid();
    const existing = plans.find((p) => p.id === id);
    const plan: TimetablePlan = {
      id,
      name,
      term,
      createdAt: existing?.createdAt ?? new Date().toISOString(),
      entries: cleaned,
    };
    const next = existing
      ? plans.map((p) => (p.id === id ? plan : p))
      : [...plans, plan];
    persist(next);
    setSelectedId(id);
    setEditing(false);
    setStatus({ kind: "success", text: "Timetable saved on this device." });
  }

  function deletePlan() {
    if (!selected) return;
    const ok = window.confirm(`Delete "${selected.name}"? This cannot be undone.`);
    if (!ok) return;
    const next = plans.filter((p) => p.id !== selected.id);
    persist(next);
    setSelectedId(next[0]?.id ?? null);
    setEditing(false);
    setShowAll(false);
    setStatus({ kind: "success", text: "Timetable deleted." });
  }

  function addDay(day: DayName) {
    setDraftDays((prev) => (prev.includes(day) ? prev : sortDays([...prev, day])));
  }

  function removeDay(day: DayName) {
    setDraftDays((prev) => prev.filter((d) => d !== day));
    setDraftEntries((prev) => prev.filter((e) => e.day !== day));
  }

  function addEntry(day: DayName) {
    setDraftEntries((prev) => [
      ...prev,
      { id: uid(), day, subject: "", start: "", end: "" },
    ]);
  }

  function updateEntry(id: string, patch: Partial<TimetableEntry>) {
    setDraftEntries((prev) => prev.map((e) => (e.id === id ? { ...e, ...patch } : e)));
  }

  function removeEntry(id: string) {
    setDraftEntries((prev) => prev.filter((e) => e.id !== id));
  }

  function printTimetable() {
    window.print();
  }

  const availableExtraDays = DAY_ORDER.filter((d) => !draftDays.includes(d));

  // Keep the first client render identical to the server render; the saved
  // plans are read from localStorage only after hydration.
  const activePlanName = !hydrated
    ? "My timetable"
    : showAll
      ? "All timetables"
      : editing
        ? draftName || "My timetable"
        : selected?.name ?? "My timetable";

  const activePlanTerm = !hydrated
    ? ""
    : !showAll && !editing
      ? selected?.term
      : !showAll && editing
        ? draftTerm
        : "";

  return (
    <div className="dashboard-shell stack portal-timetable">
      <PageHeader
        title="My timetable"
        description="Build your own study timetable. It is saved on this device (not sent to the school)."
        actions={
          <div className="cluster cluster--tight">
            {!editing ? (
              <Button type="button" variant="secondary" onClick={startNew}>
                New timetable
              </Button>
            ) : null}
            {selected && !editing ? (
              <Button type="button" variant="secondary" onClick={startEdit}>
                Edit
              </Button>
            ) : null}
            {selected && !editing ? (
              <Button type="button" variant="ghost" onClick={deletePlan}>
                Delete
              </Button>
            ) : null}
            <Button type="button" onClick={printTimetable} disabled={displayEntries.length === 0}>
              Save as PDF
            </Button>
          </div>
        }
      />

      {status ? <Alert variant={status.kind === "error" ? "error" : "success"}>{status.text}</Alert> : null}

      <Card>
        <CardBody>
          <div className="cluster cluster--tight" style={{ justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap" }}>
            <div className="cluster cluster--tight" style={{ flexWrap: "wrap", alignItems: "flex-end" }}>
              <label className="field" style={{ minWidth: 220 }}>
                <span className="field__label">Timetable</span>
                <select
                  className="field__input"
                  value={showAll ? "__all__" : (selectedId ?? "")}
                  onChange={(e) => {
                    const v = e.target.value;
                    if (v === "__all__") {
                      setShowAll(true);
                      setEditing(false);
                    } else {
                      setShowAll(false);
                      setSelectedId(v || null);
                      setEditing(false);
                    }
                  }}
                  disabled={!hydrated}
                >
                  {plans.length === 0 ? <option value="">No timetable yet</option> : null}
                  {plans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}{p.term ? ` (${p.term})` : ""}
                    </option>
                  ))}
                  {plans.length > 1 ? <option value="__all__">All timetables (combined)</option> : null}
                </select>
              </label>
              <p className="muted" style={{ marginBottom: "0.55rem" }}>
                Saved only in this browser.
              </p>
            </div>
            {plans.length === 0 && !editing ? (
              <Button type="button" onClick={startNew}>Create a timetable</Button>
            ) : null}
          </div>
        </CardBody>
      </Card>

      {editing ? (
        <Card className="portal-timetable__editor">
          <CardHeader title={selected && selected.entries.length > 0 ? "Edit timetable" : "Create timetable"} description="Pick the days, then add subjects and times for each day." />
          <CardBody className="stack">
            <div className="grid grid--2" style={{ gap: "1rem" }}>
              <TextField
                label="Timetable name"
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                placeholder="e.g. My class timetable"
              />
              <TextField
                label="Term (optional)"
                value={draftTerm}
                onChange={(e) => setDraftTerm(e.target.value)}
                placeholder="e.g. Term 1"
                hint="Optional. For your own reference only."
              />
            </div>

            <div className="stack stack--sm">
              <p className="field__label" style={{ margin: 0 }}>Days</p>

              {draftDays.length === 0 ? (
                <Alert variant="info">Add a day to start building your timetable.</Alert>
              ) : null}

              {draftDays.map((day) => {
                const dayEntries = draftEntries.filter((e) => e.day === day);
                const canRemove = !DEFAULT_DAYS.includes(day);
                return (
                  <div key={day} className="portal-timetable__day">
                    <div className="portal-timetable__day-header">
                      <h3 className="portal-timetable__day-title">{day}</h3>
                      {canRemove ? (
                        <Button type="button" size="sm" variant="ghost" onClick={() => removeDay(day)}>
                          Remove day
                        </Button>
                      ) : null}
                    </div>

                    {dayEntries.length === 0 ? (
                      <p className="muted">No subjects yet for {day}. Add a subject below.</p>
                    ) : (
                      <div className="stack stack--sm">
                        {dayEntries.map((entry) => (
                          <div key={entry.id} className="portal-timetable__entry">
                            <label className="field portal-timetable__field">
                              <span className="field__label">Subject</span>
                              <input
                                className="field__input"
                                value={entry.subject}
                                onChange={(e) => updateEntry(entry.id, { subject: e.target.value })}
                                placeholder="e.g. Mathematics"
                              />
                            </label>
                            <label className="field portal-timetable__field">
                              <span className="field__label">Start time</span>
                              <input
                                className="field__input"
                                type="time"
                                value={entry.start}
                                onChange={(e) => updateEntry(entry.id, { start: e.target.value })}
                              />
                            </label>
                            <label className="field portal-timetable__field">
                              <span className="field__label">End time</span>
                              <input
                                className="field__input"
                                type="time"
                                value={entry.end}
                                onChange={(e) => updateEntry(entry.id, { end: e.target.value })}
                              />
                            </label>
                            <div className="portal-timetable__entry-action">
                              <Button type="button" size="sm" variant="ghost" onClick={() => removeEntry(entry.id)}>
                                Remove
                              </Button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="portal-timetable__add-subject">
                      <Button type="button" size="sm" variant="secondary" onClick={() => addEntry(day)}>
                        + Add subject
                      </Button>
                    </div>
                  </div>
                );
              })}

              {availableExtraDays.length > 0 ? (
                <div className="portal-timetable__add-day">
                  <p className="field__label" style={{ margin: 0 }}>Add an additional day</p>
                  <p className="muted" style={{ margin: 0 }}>Optional. Add Saturday or Sunday if you need it.</p>
                  <div className="cluster cluster--tight">
                    {availableExtraDays.map((d) => (
                      <Button key={d} type="button" size="sm" variant="secondary" onClick={() => addDay(d)}>
                        + {d}
                      </Button>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>

            <div className="cluster cluster--tight">
              <Button type="button" onClick={saveDraft}>Save timetable</Button>
              <Button type="button" variant="secondary" onClick={cancelEdit}>Cancel</Button>
            </div>
          </CardBody>
        </Card>
      ) : null}

      <Card className="portal-timetable__preview">
        <CardHeader
          title={activePlanName}
          description={
            showAll
              ? "Combined view of all your saved timetables."
              : activePlanTerm
                ? `${activePlanTerm}. Arranged by day and time (earliest first).`
                : "Your timetable arranged by day and time (earliest first)."
          }
        />
        <CardBody>
          {!hydrated ? (
            <p className="muted">Loading timetable...</p>
          ) : displayEntries.length === 0 ? (
            <div className="feature-empty">
              <p className="muted">No timetable yet. Create one to see it here.</p>
              {!editing ? (
                <Button type="button" size="sm" onClick={startNew}>Create a timetable</Button>
              ) : null}
            </div>
          ) : (
            <div className="table-wrap">
              <table className="data-table portal-timetable__table">
                <thead>
                  <tr>
                    <th>Day</th>
                    {table.ranges.map((r) => (
                      <th key={timeKey(r)}>{formatRange(r.start, r.end)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {table.days.map((day) => (
                    <tr key={day}>
                      <th scope="row" className="portal-timetable__day-cell">{day}</th>
                      {table.ranges.map((r) => {
                        const subjects = table.cell.get(`${day}::${timeKey(r)}`) ?? [];
                        return (
                          <td key={timeKey(r)}>
                            {subjects.length > 0 ? subjects.join(", ") : ""}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardBody>
      </Card>

      <p className="muted portal-timetable__note">
        This timetable is stored only in this browser. Clearing browser data or using another device will remove it.
      </p>
    </div>
  );
}

