"use client";

import { useEffect, useState } from "react";

import { Alert } from "@/components/ui/alert";
import { SelectField } from "@/components/ui/form";
import { PageHeader } from "@/components/ui/page-header";
import type {
  AttendanceClassOption,
  AttendanceMatrix,
  AttendanceStatus,
  AttendanceTermOption,
} from "@/lib/attendance/types";
import { formatCalendarDate } from "@/lib/domain/display";

interface Options {
  readonly classes: AttendanceClassOption[];
  readonly terms: AttendanceTermOption[];
}

interface MatrixResult {
  readonly key: string;
  readonly matrix: AttendanceMatrix | null;
  readonly error: string | null;
}

function addDays(iso: string, days: number): string {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Monday of an ISO date's week. */
function mondayOf(iso: string): string {
  const date = new Date(`${iso}T00:00:00Z`);
  const offset = (date.getUTCDay() + 6) % 7;
  date.setUTCDate(date.getUTCDate() - offset);
  return date.toISOString().slice(0, 10);
}

function weeksForTerm(term: AttendanceTermOption | null): string[] {
  if (!term) return [];
  const weeks: string[] = [];
  const last = mondayOf(term.endsOn);
  for (let week = mondayOf(term.startsOn); week <= last; week = addDays(week, 7)) {
    weeks.push(week);
  }
  return weeks;
}

function defaultWeek(term: AttendanceTermOption | null, weeks: string[]): string {
  if (weeks.length === 0) return "";
  const today = new Date().toISOString().slice(0, 10);
  const current = weeks.find((week) => week <= today && today <= addDays(week, 6));
  return current ?? weeks[0] ?? "";
}

function StatusMark({
  status,
  closed,
}: {
  readonly status: AttendanceStatus | null;
  readonly closed: boolean;
}) {
  if (closed) return <span className="muted">–</span>;
  switch (status) {
    case "present":
      return (
        <span className="attendance-mark attendance-mark--present" aria-label="Present">
          ✓
        </span>
      );
    case "absent":
      return (
        <span className="attendance-mark attendance-mark--absent" aria-label="Absent">
          ✗
        </span>
      );
    case "late":
      return (
        <span className="attendance-mark attendance-mark--late" aria-label="Late">
          L
        </span>
      );
    case "excused":
      return (
        <span className="attendance-mark attendance-mark--excused" aria-label="Excused">
          E
        </span>
      );
    default:
      return (
        <span className="muted" aria-label="No record">
          –
        </span>
      );
  }
}

function formatShortDate(value: string): string {
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    timeZone: "UTC",
  }).format(date);
}

/**
 * Read-only attendance view for school owners and administrators.
 *
 * They choose a year, term, class and week and see the learners as rows with
 * Monday–Friday columns. They never mark or edit attendance: that stays with
 * the teachers' register.
 */
export function AttendanceAdminView() {
  const [options, setOptions] = useState<Options | null>(null);
  const [optionsError, setOptionsError] = useState<string | null>(null);
  const [selectedYear, setSelectedYear] = useState<string | null>(null);
  const [selectedTermId, setSelectedTermId] = useState<string | null>(null);
  const [selectedClassId, setSelectedClassId] = useState<string | null>(null);
  const [selectedWeekStart, setSelectedWeekStart] = useState<string | null>(null);
  const [result, setResult] = useState<MatrixResult | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch("/api/staff/attendance/options", {
          cache: "no-store",
        });
        const body = (await response.json().catch(() => ({}))) as {
          ok?: boolean;
          error?: string;
          classes?: AttendanceClassOption[];
          terms?: AttendanceTermOption[];
        };
        if (cancelled) return;
        if (!response.ok || body.ok !== true) {
          setOptionsError(body.error ?? "Attendance settings could not be loaded.");
          return;
        }
        setOptions({ classes: body.classes ?? [], terms: body.terms ?? [] });
      } catch {
        if (!cancelled) {
          setOptionsError("Attendance settings could not be loaded.");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const terms = options?.terms ?? [];
  const classes = options?.classes ?? [];

  const currentTerm = terms.find((term) => term.isCurrent) ?? terms[0] ?? null;
  const year = selectedYear ?? currentTerm?.academicYearName ?? "";
  const years = [...new Set(terms.map((term) => term.academicYearName))];
  const termsForYear = terms.filter((term) => term.academicYearName === year);
  const term =
    termsForYear.find((item) => item.id === selectedTermId) ??
    termsForYear.find((item) => item.isCurrent) ??
    termsForYear[0] ??
    null;
  const classId =
    selectedClassId ??
    classes.find((item) => item.isActive)?.id ??
    classes[0]?.id ??
    "";
  const weeks = weeksForTerm(term);
  const weekStart =
    selectedWeekStart && weeks.includes(selectedWeekStart)
      ? selectedWeekStart
      : defaultWeek(term, weeks);
  const weekIndex = weeks.indexOf(weekStart);
  const matrixKey = `${classId}|${weekStart}`;

  useEffect(() => {
    if (!classId || !weekStart) return;
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch(
          `/api/staff/attendance/matrix?classId=${encodeURIComponent(classId)}&weekStart=${encodeURIComponent(weekStart)}`,
          { cache: "no-store" },
        );
        const body = (await response.json().catch(() => ({}))) as {
          ok?: boolean;
          error?: string;
          matrix?: AttendanceMatrix;
        };
        if (cancelled) return;
        if (!response.ok || body.ok !== true || !body.matrix) {
          setResult({
            key: matrixKey,
            matrix: null,
            error: body.error ?? "The attendance sheet could not be loaded.",
          });
          return;
        }
        setResult({ key: matrixKey, matrix: body.matrix, error: null });
      } catch {
        if (!cancelled) {
          setResult({
            key: matrixKey,
            matrix: null,
            error: "The attendance sheet could not be loaded.",
          });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [classId, weekStart, matrixKey]);

  const loading = result?.key !== matrixKey;
  const matrix = result?.key === matrixKey ? result.matrix : null;
  const error = result?.key === matrixKey ? result.error : null;

  return (
    <div className="dashboard-shell stack">
      <PageHeader
        title="Attendance overview"
        description="View-only. Choose an academic year, term, class and week to see each learner's attendance. Teachers record attendance; administrators do not edit it here."
      />

      {optionsError ? <Alert variant="error">{optionsError}</Alert> : null}

      {options ? (
        <>
          <div className="form-grid">
            <SelectField
              label="Academic year"
              name="academicYear"
              options={years.map((item) => ({ value: item, label: item }))}
              value={year}
              onChange={(event) => setSelectedYear(event.target.value)}
            />
            <SelectField
              label="Term"
              name="term"
              options={termsForYear.map((item) => ({
                value: item.id,
                label: item.name,
              }))}
              value={term?.id ?? ""}
              onChange={(event) => setSelectedTermId(event.target.value)}
            />
            <SelectField
              label="Class"
              name="class"
              options={classes.map((item) => ({
                value: item.id,
                label: item.name,
              }))}
              value={classId}
              onChange={(event) => setSelectedClassId(event.target.value)}
            />
            <SelectField
              label="Week"
              name="week"
              options={weeks.map((week, index) => ({
                value: week,
                label: `Week ${index + 1} · ${formatCalendarDate(week)} – ${formatCalendarDate(addDays(week, 4))}`,
              }))}
              value={weekStart}
              onChange={(event) => setSelectedWeekStart(event.target.value)}
            />
          </div>

          {weeks.length === 0 ? (
            <Alert variant="warning">
              This term has no dates, so there are no weeks to choose.
            </Alert>
          ) : null}

          {error ? <Alert variant="error">{error}</Alert> : null}
          {loading && weeks.length > 0 ? (
            <p className="muted" role="status">
              Loading the attendance sheet…
            </p>
          ) : null}

          {matrix ? (
            <>
              <p className="owner-note">
                {matrix.className} · Week {weekIndex + 1} ·{" "}
                {formatCalendarDate(matrix.weekStart)} –{" "}
                {formatCalendarDate(matrix.weekEnd)}
              </p>

              {matrix.learners.length === 0 ? (
                <div className="owner-empty">
                  No active learners are placed in this class.
                </div>
              ) : (
                <div className="table-wrap">
                  <table className="data-table attendance-matrix">
                    <thead>
                      <tr>
                        <th scope="col">Student</th>
                        {matrix.days.map((day) => (
                          <th scope="col" key={day.date}>
                            {day.weekdayLabel}
                            <span className="attendance-matrix__date attendance-matrix__date--full">
                              {formatCalendarDate(day.date)}
                            </span>
                            <span className="attendance-matrix__date attendance-matrix__date--short">
                              {formatShortDate(day.date)}
                            </span>
                            {day.isNonSchool ? (
                              <span className="attendance-matrix__closed">
                                {day.nonSchoolLabel ?? "Closed"}
                              </span>
                            ) : null}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {matrix.learners.map((learner) => (
                        <tr key={learner.learnerId}>
                          <th scope="row">{learner.fullName}</th>
                          {matrix.days.map((day) => (
                            <td key={day.date}>
                              <StatusMark
                                status={learner.statusByDate[day.date] ?? null}
                                closed={day.isNonSchool}
                              />
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <p className="attendance-matrix__legend">
                <span>✓ Present</span>
                <span>✗ Absent</span>
                <span>L Late</span>
                <span>E Excused</span>
                <span>– No record</span>
              </p>
            </>
          ) : null}
        </>
      ) : !optionsError ? (
        <p className="muted" role="status">
          Loading attendance settings…
        </p>
      ) : null}
    </div>
  );
}
