"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { SelectField } from "@/components/ui/form";
import {
  ATTENDANCE_STATUS_LABELS,
  ATTENDANCE_STATUSES,
  parseReportQuery,
  parseSessionCreateInput,
} from "@/lib/attendance/requests";
import { utcToday } from "@/lib/dates";
import type {
  AttendanceClassOption,
  AttendanceClassReport,
  AttendanceRosterEntry,
  AttendanceSessionDetail,
  AttendanceSessionSummary,
  AttendanceStatus,
  AttendanceTermOption,
  AttendanceWeek,
} from "@/lib/attendance/types";

const NETWORK_MESSAGE =
  "We could not reach the server. Check your connection and try again.";

interface ApiFailure {
  readonly ok: false;
  readonly message: string;
}

async function getJson<T>(
  url: string,
  key: string,
): Promise<{ ok: true; value: T } | ApiFailure> {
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
  if (!response.ok || payload.ok !== true) {
    return {
      ok: false,
      message:
        typeof payload["error"] === "string"
          ? payload["error"]
          : "The data could not be loaded.",
    };
  }
  if (payload[key] === undefined) {
    return { ok: false, message: "The data could not be loaded." };
  }
  return { ok: true, value: payload[key] as T };
}

async function postJson(
  url: string,
  body: unknown,
): Promise<
  { ok: true; payload: Record<string, unknown> } | ApiFailure
> {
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
  } & Record<string, unknown>;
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

type Marks = Record<string, { status: AttendanceStatus; note: string }>;

interface PresentCounts {
  boys: number;
  girls: number;
  other: number;
  total: number;
}

function shiftIsoDate(value: string, days: number): string {
  const parsed = Date.parse(`${value}T00:00:00Z`);
  return new Date(parsed + days * 86_400_000).toISOString().slice(0, 10);
}

function startOfIsoWeek(value: string): string {
  const parsed = Date.parse(`${value}T00:00:00Z`);
  const day = new Date(parsed).getUTCDay();
  const daysSinceMonday = day === 0 ? 6 : day - 1;
  return shiftIsoDate(value, -daysSinceMonday);
}

function startOfIsoMonth(value: string): string {
  return `${value.slice(0, 7)}-01`;
}

/** Formats full name as "Surname Firstname" (surname first, no comma). */
function formatSurnameFirst(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return fullName.trim();
  const surname = parts[parts.length - 1]!;
  const given = parts.slice(0, -1).join(" ");
  return `${surname} ${given}`;
}

function compareSurnameFirst(
  a: AttendanceRosterEntry,
  b: AttendanceRosterEntry,
): number {
  return formatSurnameFirst(a.fullName).localeCompare(
    formatSurnameFirst(b.fullName),
    undefined,
    { sensitivity: "base" },
  );
}

function seedMarks(roster: readonly AttendanceRosterEntry[]): Marks {
  const next: Marks = {};
  for (const learner of roster) {
    next[learner.learnerId] = {
      // A fresh register starts unchecked: the teacher ticks who is present.
      status: learner.status ?? "absent",
      note: learner.note ?? "",
    };
  }
  return next;
}

export function AttendanceClient({
  email,
  role,
  schoolName,
  canTakeAttendance,
  canViewReport,
}: {
  readonly email: string;
  readonly role: string;
  readonly schoolName: string | null;
  readonly canTakeAttendance: boolean;
  readonly canViewReport: boolean;
}) {
  const today = useMemo(() => utcToday(), []);
  const isTeacherOnly = role === "teacher" && !canViewReport;
  const termStorageKey = `attendance.selectedTerm:${schoolName ?? "default"}:${email}`;

  const [classes, setClasses] = useState<AttendanceClassOption[]>([]);
  const [optionsLoading, setOptionsLoading] = useState(true);
  const [terms, setTerms] = useState<AttendanceTermOption[]>([]);
  const [termId, setTermId] = useState("");

  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [classId, setClassId] = useState("");
  const [weekStart, setWeekStart] = useState(() => startOfIsoWeek(today));

  const [week, setWeek] = useState<AttendanceWeek | null>(null);
  const [weekLoading, setWeekLoading] = useState(false);
  const [activeDate, setActiveDate] = useState<string | null>(null);
  const [register, setRegister] = useState<AttendanceSessionDetail | null>(
    null,
  );
  // Keep a copy of the class roster so names stay visible while switching weeks.
  const [cachedRoster, setCachedRoster] = useState<
    readonly AttendanceRosterEntry[]
  >([]);
  const [marks, setMarks] = useState<Marks>({});
  const [saving, setSaving] = useState(false);
  const autoOpenedRef = useRef<string | null>(null);

  const [reportFrom, setReportFrom] = useState(today);
  const [reportTo, setReportTo] = useState(today);
  const [report, setReport] = useState<AttendanceClassReport | null>(null);
  const [reportError, setReportError] = useState<string | null>(null);
  const [reportLoading, setReportLoading] = useState(false);
  const [reportLearnerSearch, setReportLearnerSearch] = useState("");
  const [selectedReportLearnerId, setSelectedReportLearnerId] = useState("");

  const loadOptions = useCallback(
    async (nextClassId: string) => {
      const params = new URLSearchParams();
      if (nextClassId) {
        params.set("classId", nextClassId);
      }
      const query = params.toString();
      let response: Response;
      try {
        response = await fetch(
          `/api/staff/attendance/options${query ? `?${query}` : ""}`,
          { headers: { Accept: "application/json" } },
        );
      } catch {
        setOptionsLoading(false);
        setError(NETWORK_MESSAGE);
        return;
      }
      setOptionsLoading(false);
      const payload = (await response.json().catch(() => ({}))) as {
        readonly ok?: boolean;
        readonly error?: string;
        readonly classes?: AttendanceClassOption[];
        readonly terms?: AttendanceTermOption[];
      };
      if (!response.ok || payload.ok !== true) {
        setError(
          typeof payload.error === "string"
            ? payload.error
            : "The data could not be loaded.",
        );
        return;
      }

      setError(null);
      const nextClasses = Array.isArray(payload.classes) ? payload.classes : [];
      const nextTerms = Array.isArray(payload.terms) ? payload.terms : [];
      setClasses(nextClasses);
      setTerms(nextTerms);

      if (!nextClassId && nextClasses.length > 0) {
        setClassId(nextClasses[0]!.id);
      }

      const savedTermId =
        typeof window !== "undefined"
          ? window.localStorage.getItem(termStorageKey)
          : null;
      const matchingSaved = nextTerms.find((t) => t.id === savedTermId);
      const currentTerm = nextTerms.find((t) => t.isCurrent);
      // Teachers always mark the current term; a remembered term could be a
      // previous one and is ignored for them.
      const defaultTerm = isTeacherOnly
        ? (currentTerm ?? nextTerms[0] ?? null)
        : (matchingSaved ?? currentTerm ?? nextTerms[0] ?? null);

      if (defaultTerm) {
        setTermId((prev) => prev || defaultTerm.id);
        if (defaultTerm.startsOn && today < defaultTerm.startsOn) {
          setWeekStart(startOfIsoWeek(defaultTerm.startsOn));
        }
      }
    },
    [isTeacherOnly, termStorageKey, today],
  );

  const loadWeek = useCallback(
    async (
      activeClassId: string,
      activeTermId: string,
      nextWeekStart: string,
    ) => {
      if (!activeClassId) {
        setWeek(null);
        return;
      }
      setWeekLoading(true);
      const params = new URLSearchParams({
        classId: activeClassId,
        weekStart: nextWeekStart,
      });
      if (activeTermId) {
        params.set("termId", activeTermId);
      }
      const result = await getJson<AttendanceWeek>(
        `/api/staff/attendance/week?${params.toString()}`,
        "week",
      );
      setWeekLoading(false);
      if (!result.ok) {
        setError(result.message);
        setWeek(null);
        return;
      }
      setError(null);
      setWeek(result.value);
    },
    [],
  );

  useEffect(() => {
    // The loader sets state only after its request settles; the initial option
    // load is exactly the external synchronisation an effect is for.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadOptions("");
  }, [loadOptions]);

  useEffect(() => {
    if (!classId) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setWeek(null);
      return;
    }
    void loadWeek(classId, termId, weekStart);
  }, [classId, termId, weekStart, loadWeek]);

  function clearActiveDay() {
    setRegister(null);
    setMarks({});
    setActiveDate(null);
    autoOpenedRef.current = null;
  }

  function handleSelectTerm(nextTermId: string) {
    clearActiveDay();
    setTermId(nextTermId);
    setNotice(null);
    if (typeof window !== "undefined" && nextTermId) {
      window.localStorage.setItem(termStorageKey, nextTermId);
    }
    const chosen = terms.find((t) => t.id === nextTermId);
    if (chosen?.startsOn) {
      const targetDate =
        today >= chosen.startsOn && today <= chosen.endsOn
          ? today
          : chosen.startsOn;
      setWeekStart(startOfIsoWeek(targetDate));
    }
  }

  function selectClass(nextClassId: string) {
    clearActiveDay();
    setClassId(nextClassId);
    setCachedRoster([]);
    setNotice(null);
    void loadOptions(nextClassId);
  }

  function goToWeek(nextWeekStart: string) {
    clearActiveDay();
    setNotice(null);
    setWeekStart(startOfIsoWeek(nextWeekStart));
  }

  const openDay = useCallback(
    async (date: string) => {
      if (!classId) return;
      if (date > today) {
        setError("Attendance cannot be recorded for a future date.");
        return;
      }
      const dayInfo = week?.days.find((day) => day.date === date) ?? null;
      if (dayInfo?.isNonSchool) {
        setError(
          `${dayInfo.nonSchoolLabel ?? "Non-school day"} — attendance is closed on this date.`,
        );
        return;
      }

      setError(null);
      setNotice(null);
      setActiveDate(date);
      setRegister(null);

      let sessionId = dayInfo?.sessionId ?? null;

      if (!sessionId) {
        const parsed = parseSessionCreateInput(
          {
            classId,
            subjectId: null,
            termId: termId || null,
            sessionDate: date,
          },
          today,
        );
        if (!parsed.ok) {
          setError(parsed.message);
          return;
        }

        const created = await postJson("/api/staff/attendance/sessions", {
          classId: parsed.value.classId,
          subjectId: parsed.value.subjectId,
          termId: parsed.value.termId,
          sessionDate: parsed.value.sessionDate,
        });
        if (!created.ok) {
          setError(created.message);
          return;
        }

        // The POST returns the opened session, so the register can be read
        // straight away instead of listing the day's sessions first.
        const createdSession = created.payload["session"] as
          | { id?: unknown }
          | undefined;
        sessionId =
          typeof createdSession?.id === "string" ? createdSession.id : null;

        if (!sessionId) {
          const list = await getJson<AttendanceSessionSummary[]>(
            `/api/staff/attendance/sessions?date=${encodeURIComponent(date)}${
              termId ? `&termId=${encodeURIComponent(termId)}` : ""
            }`,
            "sessions",
          );
          if (list.ok) {
            const match =
              list.value.find(
                (session) =>
                  session.classId === classId && session.subjectId === null,
              ) ?? list.value.find((session) => session.classId === classId);
            sessionId = match?.id ?? null;
          }
        }
        void loadWeek(classId, termId, weekStart);
      }

      if (!sessionId) {
        setError("Could not open the register for that date.");
        return;
      }

      const result = await getJson<AttendanceSessionDetail>(
        `/api/staff/attendance/register?sessionId=${encodeURIComponent(sessionId)}`,
        "detail",
      );
      if (!result.ok) {
        setError(result.message);
        return;
      }

      setRegister(result.value);
      if (result.value.roster.length > 0) {
        setCachedRoster(result.value.roster);
      }
      setMarks(seedMarks(result.value.roster));
    },
    [classId, termId, today, week, weekStart, loadWeek],
  );

  // Open today's register once when today falls in the visible week and is an
  // open school day. Holidays, weekends, and browsed weeks stay untouched until
  // a day is selected so browsing never creates unwanted sessions.
  useEffect(() => {
    if (!week || !classId || activeDate) return;
    const key = `${classId}:${week.weekStart}`;
    if (autoOpenedRef.current === key) return;

    autoOpenedRef.current = key;
    const todayDay = week.days.find((day) => day.date === today);
    if (!todayDay || todayDay.isNonSchool || todayDay.isFuture) {
      return;
    }
    // Opening the register is a network action whose result updates state, and
    // this guard runs once per class and week (see `autoOpenedRef` above).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void openDay(todayDay.date);
  }, [week, classId, activeDate, openDay, today]);

  function togglePresentCheckbox(learnerId: string, checked: boolean) {
    setMarks((current) => ({
      ...current,
      [learnerId]: {
        status: checked ? "present" : "absent",
        note: current[learnerId]?.note ?? "",
      },
    }));
  }

  async function saveRegister(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!register) {
      return;
    }
    setError(null);
    setNotice(null);
    setSaving(true);

    const saved = await postJson("/api/staff/attendance/register", {
      sessionId: register.session.id,
      entries: register.roster.map((learner) => ({
        learnerId: learner.learnerId,
        status: marks[learner.learnerId]?.status ?? "absent",
        note: marks[learner.learnerId]?.note.trim() || null,
      })),
    });

    if (!saved.ok) {
      setSaving(false);
      setError(saved.message);
      return;
    }

    setNotice("Register saved.");
    const refreshed = await getJson<AttendanceSessionDetail>(
      `/api/staff/attendance/register?sessionId=${encodeURIComponent(register.session.id)}`,
      "detail",
    );
    if (refreshed.ok) {
      setRegister(refreshed.value);
      setMarks(seedMarks(refreshed.value.roster));
    }
    await loadWeek(classId, termId, weekStart);
    setSaving(false);
  }

  const activeRoster = useMemo(() => {
    if (register && register.roster.length > 0) return register.roster;
    return cachedRoster;
  }, [register, cachedRoster]);

  // Today's register is opened automatically; until it arrives, say so rather
  // than claiming the class has no learners.
  const registerPending =
    activeDate !== null && register === null && error === null;

  // "Save corrections" only when the saved register has actually been edited.
  const hasUnsavedChanges = useMemo(() => {
    if (!register) return false;
    return register.roster.some((learner) => {
      const current = marks[learner.learnerId];
      const savedStatus = learner.status ?? "absent";
      const status = current?.status ?? savedStatus;
      const savedNote = (learner.note ?? "").trim();
      const note = (current?.note ?? savedNote).trim();
      return status !== savedStatus || note !== savedNote;
    });
  }, [register, marks]);

  const { boysList, girlsList, unspecifiedList } = useMemo(() => {
    const boys: AttendanceRosterEntry[] = [];
    const girls: AttendanceRosterEntry[] = [];
    const unspecified: AttendanceRosterEntry[] = [];
    for (const learner of activeRoster) {
      if (learner.gender === "male") {
        boys.push(learner);
      } else if (learner.gender === "female") {
        girls.push(learner);
      } else {
        unspecified.push(learner);
      }
    }
    boys.sort(compareSurnameFirst);
    girls.sort(compareSurnameFirst);
    unspecified.sort(compareSurnameFirst);
    return { boysList: boys, girlsList: girls, unspecifiedList: unspecified };
  }, [activeRoster]);

  // Weekly totals come strictly from saved marks in the active week.
  // An untouched or unsaved week reads 0.
  const weeklySummary = useMemo<PresentCounts>(() => {
    let boys = 0;
    let girls = 0;
    let other = 0;
    for (const day of week?.days ?? []) {
      if (day.isNonSchool || day.recordedCount === 0) continue;
      boys += day.presentBoys;
      girls += day.presentGirls;
      other += day.presentOther;
    }
    return { boys, girls, other, total: boys + girls + other };
  }, [week]);

  const weekNumber = useMemo(() => {
    if (!week?.termStartsOn) return null;
    const termMonday = startOfIsoWeek(week.termStartsOn);
    const diffDays = Math.round(
      (Date.parse(`${week.weekStart}T00:00:00Z`) -
        Date.parse(`${termMonday}T00:00:00Z`)) /
        86_400_000,
    );
    return Math.max(1, Math.floor(diffDays / 7) + 1);
  }, [week]);

  async function buildReport(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setReportError(null);
    setReport(null);
    setReportLearnerSearch("");
    setSelectedReportLearnerId("");

    const parsed = parseReportQuery(
      {
        get: (name) =>
          ({ classId, from: reportFrom, to: reportTo })[name] ?? null,
      },
      today,
    );
    if (!parsed.ok) {
      setReportError(parsed.message);
      return;
    }

    const params = new URLSearchParams({
      classId: parsed.value.classId,
      from: parsed.value.from,
      to: parsed.value.to,
    });

    setReportLoading(true);
    const result = await getJson<AttendanceClassReport>(
      `/api/staff/attendance/report?${params.toString()}`,
      "report",
    );
    setReportLoading(false);

    if (!result.ok) {
      setReportError(result.message);
      return;
    }
    setReport(result.value);
  }

  const selectedReportLearner = report?.learners.find(
    (learner) => learner.learnerId === selectedReportLearnerId,
  );

  const activeClassName =
    week?.className || classes.find((c) => c.id === classId)?.name || "";

  function renderLearnerRow(
    learner: AttendanceRosterEntry,
    rowNumber: number,
  ) {
    const isPresent =
      (marks[learner.learnerId]?.status ?? learner.status ?? "absent") ===
      "present";
    return (
      <tr
        key={learner.learnerId}
        style={{ borderBottom: "1px solid var(--border)" }}
      >
        <td
          style={{
            padding: "10px",
            textAlign: "center",
            color: "var(--muted-foreground)",
            borderRight: "1px solid var(--border)",
          }}
        >
          {rowNumber}
        </td>
        <td
          style={{
            padding: "10px 14px",
            borderRight: "2px solid var(--border-strong)",
            wordBreak: "break-word",
          }}
        >
          <strong>{formatSurnameFirst(learner.fullName)}</strong>
        </td>
        {(week?.days ?? []).map((day) => {
          const isActiveDay =
            register !== null &&
            activeDate === day.date &&
            register.session.sessionDate === day.date;
          const canOpen = !day.isFuture && !day.isNonSchool;
          const checked = isActiveDay ? isPresent : false;
          return (
            <td
              key={day.date}
              style={{
                padding: "10px 8px",
                textAlign: "center",
                borderRight: "1px solid var(--border)",
                background: isActiveDay ? "var(--surface-muted)" : undefined,
              }}
            >
              {day.isNonSchool ? (
                <span className="muted" title={day.nonSchoolTitle ?? undefined}>
                  —
                </span>
              ) : (
                <input
                  type="checkbox"
                  style={{
                    width: "18px",
                    height: "18px",
                    cursor: canOpen ? "pointer" : "not-allowed",
                  }}
                  aria-label={`Present ${learner.fullName} on ${day.weekdayLabel} ${day.date}`}
                  checked={checked}
                  disabled={
                    !canOpen ||
                    (isActiveDay &&
                      register !== null &&
                      !register.session.isCorrectable)
                  }
                  onChange={(event) => {
                    if (!isActiveDay) {
                      void openDay(day.date);
                      return;
                    }
                    togglePresentCheckbox(
                      learner.learnerId,
                      event.target.checked,
                    );
                  }}
                />
              )}
            </td>
          );
        })}
      </tr>
    );
  }

  function renderMobileLearnerCard(
    learner: AttendanceRosterEntry,
    rowNumber: number,
  ) {
    const isPresent =
      (marks[learner.learnerId]?.status ?? learner.status ?? "absent") ===
      "present";

    return (
      <div key={learner.learnerId} className="attendance-mobile-card">
        <div className="attendance-mobile-card__name">
          {rowNumber}. {formatSurnameFirst(learner.fullName)}
        </div>
        <div className="attendance-mobile-card__days">
          {(week?.days ?? []).map((day) => {
            const isActiveDay =
              register !== null &&
              activeDate === day.date &&
              register.session.sessionDate === day.date;
            const locked = day.isNonSchool || day.isFuture;
            const isReadOnly =
              isActiveDay &&
              register !== null &&
              !register.session.isCorrectable;
            const checked = isActiveDay && isPresent;

            let boxClass = "attendance-mobile-day__box";
            if (day.isNonSchool || day.isFuture) {
              boxClass += " attendance-mobile-day__box--disabled";
            } else if (checked) {
              boxClass += " attendance-mobile-day__box--present";
            } else if (isActiveDay) {
              boxClass += " attendance-mobile-day__box--active";
            }

            return (
              <div key={day.date} className="attendance-mobile-day">
                <span
                  className={`attendance-mobile-day__label${isActiveDay ? " attendance-mobile-day__label--active" : ""}`}
                >
                  {day.weekdayLabel.slice(0, 3)}
                </span>
                <button
                  type="button"
                  className={boxClass}
                  disabled={locked || isReadOnly}
                  aria-pressed={isActiveDay ? checked : undefined}
                  aria-label={
                    day.isNonSchool
                      ? `${day.weekdayLabel} ${day.date} closed`
                      : day.isFuture
                        ? `${day.weekdayLabel} ${day.date} future date`
                        : isActiveDay
                          ? `${checked ? "Present" : "Absent"} ${learner.fullName} on ${day.weekdayLabel} ${day.date}`
                          : `Open ${day.weekdayLabel} ${day.date} for ${learner.fullName}`
                  }
                  title={
                    day.isNonSchool
                      ? `${day.nonSchoolLabel ?? "Closed"}${day.nonSchoolTitle ? `: ${day.nonSchoolTitle}` : ""}`
                      : day.isFuture
                        ? "Future date"
                        : isActiveDay
                          ? "Tap to toggle present/absent"
                          : `Tap to open register for ${day.date}`
                  }
                  onClick={() => {
                    if (locked || isReadOnly) return;
                    if (!isActiveDay) {
                      void openDay(day.date);
                      return;
                    }
                    togglePresentCheckbox(learner.learnerId, !checked);
                  }}
                >
                  {day.isNonSchool || day.isFuture ? (
                    <span className="attendance-mobile-day__dash">–</span>
                  ) : checked ? (
                    <span className="attendance-mobile-day__check" aria-hidden="true">
                      ✓
                    </span>
                  ) : (
                    <span className="attendance-mobile-day__empty" aria-hidden="true" />
                  )}
                </button>
              </div>
            );
          })}
        </div>
        <p className="attendance-mobile-card__hint">
          Tap a day to change its attendance status.
        </p>
      </div>
    );
  }

  const days = week?.days ?? [];
  const hasOther = unspecifiedList.length > 0 || weeklySummary.other > 0;
  const currentTerm = terms.find((term) => term.isCurrent) ?? terms[0] ?? null;
  const displayedTerm =
    terms.find((term) => term.id === termId) ?? currentTerm;
  const displayedTermLabel = displayedTerm
    ? `${displayedTerm.name} (${displayedTerm.academicYearName})`
    : "Current term";

  return (
    <div className="dashboard-shell stack">
      <PageHeader
        title="Attendance"
        description={
          isTeacherOnly
            ? "Check present learners for each day of the week and save. Holidays and midterms are closed."
            : "Take and review class attendance. Holidays and midterms are closed."
        }
      />

      {error ? <Alert variant="error">{error}</Alert> : null}
      {notice ? <Alert variant="success">{notice}</Alert> : null}

      {canTakeAttendance ? (
        <Card>
          <CardHeader
            title={
              activeClassName
                ? `${activeClassName} — Attendance Register`
                : "Attendance Register"
            }
            description={
              week
                ? `${weekNumber ? `Week ${weekNumber} · ` : ""}${week.weekStart} to ${week.weekEnd} · Times Open: ${week.timesOpen}`
                : `${weekStart} to ${shiftIsoDate(weekStart, 4)}`
            }
            actions={
              <div className="cluster cluster--tight">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => goToWeek(shiftIsoDate(weekStart, -7))}
                >
                  Previous week
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => goToWeek(startOfIsoWeek(today))}
                >
                  This week
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => goToWeek(shiftIsoDate(weekStart, 7))}
                >
                  Next week
                </Button>
              </div>
            }
          />
          <CardBody className="stack">
            <div className="form-grid">
              {isTeacherOnly ? (
                <div className="field">
                  <span className="field__label">Term</span>
                  <p>{displayedTermLabel}</p>
                  <span className="field__hint">
                    Attendance is marked for the current term only.
                  </span>
                </div>
              ) : (
                <SelectField
                  label="Term"
                  value={termId}
                  onChange={(event) => handleSelectTerm(event.target.value)}
                  options={[
                    { value: "", label: "Current / Default Term" },
                    ...terms.map((term) => ({
                      value: term.id,
                      label: `${term.name} (${term.academicYearName})`,
                    })),
                  ]}
                  hint="Your selected term is remembered for next time."
                />
              )}

              {!isTeacherOnly ? (
                <SelectField
                  label="Class"
                  required
                  value={classId}
                  onChange={(event) => selectClass(event.target.value)}
                  options={[
                    { value: "", label: "Choose a class" },
                    ...classes.map((klass) => ({
                      value: klass.id,
                      label: klass.isActive
                        ? klass.name
                        : `${klass.name} (inactive)`,
                    })),
                  ]}
                />
              ) : null}
            </div>

            {optionsLoading ? (
              <p className="muted" role="status">
                Loading your classes…
              </p>
            ) : !classId ? (
              <Alert variant="info">No assigned class found yet.</Alert>
            ) : weekLoading && !week ? (
              <p className="muted" role="status">
                Loading register…
              </p>
            ) : !week ? (
              <Alert variant="info">The register could not be loaded.</Alert>
            ) : (
              <form className="stack" onSubmit={saveRegister}>
                {/* Desktop table view (unchanged) */}
                <div
                  className="table-wrap attendance-desktop-only"
                  style={{
                    width: "100%",
                    overflowX: "auto",
                    border: "1px solid var(--border-strong)",
                    borderRadius: "8px",
                  }}
                >
                  <table
                    style={{
                      width: "100%",
                      minWidth: "680px",
                      borderCollapse: "collapse",
                      tableLayout: "fixed",
                    }}
                  >
                    <thead>
                      <tr
                        style={{
                          background: "var(--surface-muted)",
                          borderBottom: "2px solid var(--border-strong)",
                        }}
                      >
                        <th
                          style={{
                            width: "56px",
                            padding: "12px 10px",
                            textAlign: "center",
                            borderRight: "1px solid var(--border)",
                          }}
                        >
                          #
                        </th>
                        <th
                          style={{
                            width: "38%",
                            padding: "12px 14px",
                            textAlign: "center",
                            borderRight: "2px solid var(--border-strong)",
                          }}
                        >
                          Name
                        </th>
                        {days.map((day) => {
                          const isSelected = activeDate === day.date;
                          const locked = day.isNonSchool || day.isFuture;
                          return (
                            <th
                              key={day.date}
                              style={{
                                padding: "10px 8px",
                                textAlign: "center",
                                borderRight: "1px solid var(--border)",
                                background: isSelected
                                  ? "var(--info-surface)"
                                  : day.isNonSchool
                                    ? "var(--warning-surface)"
                                    : undefined,
                              }}
                            >
                              <button
                                type="button"
                                disabled={locked}
                                onClick={() => void openDay(day.date)}
                                style={{
                                  background: "none",
                                  border: "none",
                                  cursor: locked ? "not-allowed" : "pointer",
                                  fontWeight: 700,
                                  color: isSelected ? "var(--primary)" : "inherit",
                                  width: "100%",
                                }}
                                title={
                                  day.isNonSchool
                                    ? `${day.nonSchoolLabel ?? "Closed"}${day.nonSchoolTitle ? `: ${day.nonSchoolTitle}` : ""}`
                                    : day.isFuture
                                      ? "Future date"
                                      : `Open register for ${day.date}`
                                }
                              >
                                <div>{day.weekdayLabel}</div>
                                <div
                                  style={{
                                    fontSize: "0.78rem",
                                    fontWeight: 500,
                                    color: isSelected
                                      ? "var(--primary)"
                                      : "var(--muted-foreground)",
                                  }}
                                >
                                  {day.date.slice(5)}
                                </div>
                                {day.isNonSchool ? (
                                  <div
                                    style={{
                                      marginTop: "4px",
                                      fontSize: "0.72rem",
                                      fontWeight: 700,
                                      color: "var(--warning)",
                                    }}
                                  >
                                    {day.nonSchoolLabel}
                                  </div>
                                ) : null}
                              </button>
                            </th>
                          );
                        })}
                      </tr>
                    </thead>

                    <tbody>
                      <tr>
                        <td
                          colSpan={7}
                          style={{
                            padding: "8px 14px",
                            background: "var(--surface-muted)",
                            fontWeight: 700,
                            fontSize: "0.85rem",
                            letterSpacing: "0.03em",
                            textTransform: "uppercase",
                            color: "var(--foreground)",
                            borderBottom: "1px solid var(--border-strong)",
                          }}
                        >
                          Boys ({boysList.length})
                        </td>
                      </tr>
                      {boysList.map((learner, index) =>
                        renderLearnerRow(learner, index + 1),
                      )}

                      <tr>
                        <td
                          colSpan={7}
                          style={{
                            padding: "8px 14px",
                            background: "var(--surface-muted)",
                            fontWeight: 700,
                            fontSize: "0.85rem",
                            letterSpacing: "0.03em",
                            textTransform: "uppercase",
                            color: "var(--foreground)",
                            borderTop: "2px solid var(--border-strong)",
                            borderBottom: "1px solid var(--border-strong)",
                          }}
                        >
                          Girls ({girlsList.length})
                        </td>
                      </tr>
                      {girlsList.map((learner, index) =>
                        renderLearnerRow(learner, boysList.length + index + 1),
                      )}

                      {unspecifiedList.length > 0 ? (
                        <>
                          <tr>
                            <td
                              colSpan={7}
                              style={{
                                padding: "8px 14px",
                                background: "var(--surface-muted)",
                                fontWeight: 700,
                                fontSize: "0.85rem",
                                letterSpacing: "0.03em",
                                textTransform: "uppercase",
                                color: "var(--foreground)",
                                borderTop: "2px solid var(--border-strong)",
                                borderBottom: "1px solid var(--border-strong)",
                              }}
                            >
                              Unspecified gender ({unspecifiedList.length})
                            </td>
                          </tr>
                          {unspecifiedList.map((learner, index) =>
                            renderLearnerRow(
                              learner,
                              boysList.length + girlsList.length + index + 1,
                            ),
                          )}
                        </>
                      ) : null}

                      {activeRoster.length === 0 ? (
                        <tr>
                          <td
                            colSpan={7}
                            style={{
                              padding: "16px",
                              textAlign: "center",
                              color: "var(--muted-foreground)",
                            }}
                          >
                            {activeDate === null
                              ? "Select a day to open the register."
                              : registerPending
                                ? "Loading learners…"
                                : "No learners are currently in this class."}
                          </td>
                        </tr>
                      ) : null}
                    </tbody>

                    <tfoot>
                      <tr
                        style={{
                          borderTop: "2px solid var(--border-strong)",
                          borderBottom: "1px solid var(--border)",
                        }}
                      >
                        <td
                          colSpan={2}
                          style={{
                            padding: "10px 14px",
                            borderRight: "2px solid var(--border-strong)",
                          }}
                        >
                          <strong>Morning — Boys Present</strong>
                        </td>
                        {days.map((day) => (
                          <td
                            key={day.date}
                            style={{
                              padding: "10px 8px",
                              textAlign: "center",
                              borderRight: "1px solid var(--border)",
                              color: day.isNonSchool ? "var(--warning)" : undefined,
                            }}
                          >
                            <strong>
                              {day.isNonSchool
                                ? "—"
                                : day.recordedCount > 0
                                  ? day.presentBoys
                                  : "—"}
                            </strong>
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <td
                          colSpan={2}
                          style={{
                            padding: "10px 14px",
                            borderRight: "2px solid var(--border-strong)",
                          }}
                        >
                          <strong>Morning — Girls Present</strong>
                        </td>
                        {days.map((day) => (
                          <td
                            key={day.date}
                            style={{
                              padding: "10px 8px",
                              textAlign: "center",
                              borderRight: "1px solid var(--border)",
                              color: day.isNonSchool ? "var(--warning)" : undefined,
                            }}
                          >
                            <strong>
                              {day.isNonSchool
                                ? "—"
                                : day.recordedCount > 0
                                  ? day.presentGirls
                                  : "—"}
                            </strong>
                          </td>
                        ))}
                      </tr>
                      {hasOther ? (
                        <tr>
                          <td
                            colSpan={2}
                            style={{
                              padding: "10px 14px",
                              borderRight: "2px solid var(--border-strong)",
                            }}
                          >
                            <strong>Morning — Unspecified Present</strong>
                          </td>
                          {days.map((day) => (
                            <td
                              key={day.date}
                              style={{
                                padding: "10px 8px",
                                textAlign: "center",
                                borderRight: "1px solid var(--border)",
                              }}
                            >
                              <strong>
                                {day.isNonSchool
                                  ? "—"
                                  : day.recordedCount > 0
                                    ? day.presentOther
                                    : "—"}
                              </strong>
                            </td>
                          ))}
                        </tr>
                      ) : null}
                    </tfoot>
                  </table>
                </div>

                {/* Mobile card view */}
                <div className="attendance-mobile-only">
                  {activeRoster.length === 0 ? (
                    <div className="attendance-mobile-empty">
                      {activeDate === null
                        ? "Select a day to open the register."
                        : registerPending
                          ? "Loading learners…"
                          : "No learners are currently in this class."}
                    </div>
                  ) : (
                    <>
                      {boysList.length > 0 ? (
                        <section className="attendance-mobile-group">
                          <h3 className="attendance-mobile-group__title">
                            Boys ({boysList.length})
                          </h3>
                          <div className="attendance-mobile-group__list">
                            {boysList.map((learner, index) =>
                              renderMobileLearnerCard(learner, index + 1),
                            )}
                          </div>
                        </section>
                      ) : null}

                      {girlsList.length > 0 ? (
                        <section className="attendance-mobile-group">
                          <h3 className="attendance-mobile-group__title">
                            Girls ({girlsList.length})
                          </h3>
                          <div className="attendance-mobile-group__list">
                            {girlsList.map((learner, index) =>
                              renderMobileLearnerCard(
                                learner,
                                boysList.length + index + 1,
                              ),
                            )}
                          </div>
                        </section>
                      ) : null}

                      {unspecifiedList.length > 0 ? (
                        <section className="attendance-mobile-group">
                          <h3 className="attendance-mobile-group__title">
                            Unspecified gender ({unspecifiedList.length})
                          </h3>
                          <div className="attendance-mobile-group__list">
                            {unspecifiedList.map((learner, index) =>
                              renderMobileLearnerCard(
                                learner,
                                boysList.length + girlsList.length + index + 1,
                              ),
                            )}
                          </div>
                        </section>
                      ) : null}
                    </>
                  )}
                </div>

                <div
                  style={{
                    border: "1px solid var(--border-strong)",
                    borderRadius: "8px",
                    padding: "14px 18px",
                    background: "var(--surface-muted)",
                    display: "flex",
                    flexWrap: "wrap",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "12px",
                  }}
                >
                  <div>
                    <strong>Weekly Totals</strong>
                    <div className="muted">
                      Times Open: <strong>{week.timesOpen}</strong>{" "}
                      <span>
                        (school-wide, from term start through this week)
                      </span>
                    </div>
                  </div>
                  <div className="cluster">
                    <span className="badge">Boys: {weeklySummary.boys}</span>
                    <span className="badge">Girls: {weeklySummary.girls}</span>
                    {hasOther ? (
                      <span className="badge">
                        Unspecified: {weeklySummary.other}
                      </span>
                    ) : null}
                    <span className="badge badge--active">
                      Total: {weeklySummary.total}
                    </span>
                  </div>
                </div>

                <div className="form-grid__actions">
                  <Button
                    type="submit"
                    variant="primary"
                    loading={saving}
                    disabled={
                      !register ||
                      !register.session.isCorrectable ||
                      register.roster.length === 0
                    }
                  >
                    {register &&
                    register.session.recordedCount > 0 &&
                    hasUnsavedChanges
                      ? "Save corrections"
                      : "Save register"}
                  </Button>
                </div>
              </form>
            )}
          </CardBody>
        </Card>
      ) : null}

      {canViewReport ? (
        <Card>
          <CardHeader
            title="Class report"
            description="Attendance totals for one class over a date range."
            actions={
              report ? (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => window.print()}
                >
                  Print report
                </Button>
              ) : null
            }
          />
          <CardBody>
            <form className="stack" onSubmit={buildReport}>
              <div className="form-grid">
                <SelectField
                  label="Class"
                  required
                  value={classId}
                  onChange={(event) => selectClass(event.target.value)}
                  options={[
                    { value: "", label: "Choose a class" },
                    ...classes.map((klass) => ({
                      value: klass.id,
                      label: klass.name,
                    })),
                  ]}
                />
                <div className="field">
                  <label className="field__label" htmlFor="report-from">
                    From
                  </label>
                  <input
                    id="report-from"
                    className="field__input"
                    type="date"
                    required
                    max={today}
                    value={reportFrom}
                    onChange={(event) => setReportFrom(event.target.value)}
                  />
                </div>
                <div className="field">
                  <label className="field__label" htmlFor="report-to">
                    To
                  </label>
                  <input
                    id="report-to"
                    className="field__input"
                    type="date"
                    required
                    max={today}
                    value={reportTo}
                    onChange={(event) => setReportTo(event.target.value)}
                  />
                </div>
              </div>
              <div className="cluster cluster--tight">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setReportFrom(today);
                    setReportTo(today);
                  }}
                >
                  Today
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setReportFrom(startOfIsoWeek(today));
                    setReportTo(today);
                  }}
                >
                  This week
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setReportFrom(startOfIsoMonth(today));
                    setReportTo(today);
                  }}
                >
                  This month
                </Button>
              </div>
              <Button
                type="submit"
                variant="primary"
                disabled={!classId || reportLoading}
              >
                Build report
              </Button>
            </form>

            {reportError ? <Alert variant="error">{reportError}</Alert> : null}

            {report ? (
              <div className="stack">
                <p className="muted">
                  {report.className} · {report.from} to {report.to} ·{" "}
                  {report.sessionCount} register
                  {report.sessionCount === 1 ? "" : "s"}
                </p>
                <ul className="record-list">
                  {report.totals.map((total) => (
                    <li key={total.status} className="record">
                      <div className="record__main">
                        <p className="record__title">
                          {ATTENDANCE_STATUS_LABELS[total.status]}
                        </p>
                      </div>
                      <div className="record__actions">
                        <span className="badge badge--active">
                          {total.count}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
                {report.learners.length > 0 ? (
                  <div className="stack stack--sm">
                    <input
                      type="search"
                      className="field__input"
                      placeholder="Find a learner"
                      value={reportLearnerSearch}
                      onChange={(e) => setReportLearnerSearch(e.target.value)}
                    />
                    <ul className="record-list">
                      {report.learners
                        .filter(
                          (learner) =>
                            reportLearnerSearch.trim() === "" ||
                            learner.fullName
                              .toLowerCase()
                              .includes(reportLearnerSearch.toLowerCase()) ||
                            learner.registrationNumber
                              .toLowerCase()
                              .includes(reportLearnerSearch.toLowerCase()),
                        )
                        .map((learner) => (
                          <li key={learner.learnerId} className="record">
                            <div className="record__main">
                              <p className="record__title">
                                {learner.fullName}
                              </p>
                              <p className="record__meta mono">
                                {learner.registrationNumber}
                              </p>
                              <ul className="cluster">
                                {ATTENDANCE_STATUSES.map((status) => (
                                  <li key={status} className="badge">
                                    {ATTENDANCE_STATUS_LABELS[status]}:{" "}
                                    {learner[status]}
                                  </li>
                                ))}
                              </ul>
                            </div>
                            <div className="record__actions">
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() =>
                                  setSelectedReportLearnerId(learner.learnerId)
                                }
                              >
                                View learner
                              </Button>
                            </div>
                          </li>
                        ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            ) : null}
          </CardBody>
        </Card>
      ) : null}

      {selectedReportLearner ? (
        <Card>
          <CardHeader
            title={`Individual attendance — ${selectedReportLearner.fullName}`}
            description={`${selectedReportLearner.registrationNumber} · raw counts for the selected date range`}
            actions={
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setSelectedReportLearnerId("")}
              >
                Close
              </Button>
            }
          />
          <CardBody>
            <ul className="cluster">
              {ATTENDANCE_STATUSES.map((status) => (
                <li key={status} className="badge">
                  {ATTENDANCE_STATUS_LABELS[status]}:{" "}
                  {selectedReportLearner[status]}
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
      ) : null}
    </div>
  );
}
