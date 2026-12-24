"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ChevronDown, ChevronUp } from "lucide-react";

import { Alert } from "@/components/ui/alert";
import { ActionMenu, type ActionMenuItem } from "@/components/ui/action-menu";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Modal } from "@/components/ui/modal";
import { PageHeader } from "@/components/ui/page-header";
import { SelectField, TextField } from "@/components/ui/form";
import { EXAM_SLOT_MAX_CLASSES } from "@/lib/administration/requests";

const NETWORK_MESSAGE =
  "We could not reach the server. Check your connection and try again.";

const TERM_CHOICES = ["First Term", "Second Term", "Third Term"] as const;

const EVENT_TYPES = [
  "GENERAL",
  "HOLIDAY",
  "MIDTERM",
  "MEETING",
  "SPORTS",
  "CULTURAL",
  "OTHER",
] as const;

const EVENT_TYPE_LABELS: Readonly<Record<string, string>> = {
  GENERAL: "General",
  HOLIDAY: "Holiday",
  MIDTERM: "Midterm",
  MEETING: "Meeting",
  SPORTS: "Sports",
  CULTURAL: "Cultural",
  OTHER: "Other",
};

interface TermSummary {
  readonly id: string;
  readonly name: string;
  readonly startsOn: string;
  readonly endsOn: string;
  readonly isCurrent: boolean;
  readonly status: string;
  readonly vacationStart: string | null;
  readonly vacationEnd: string | null;
  readonly examStart: string | null;
  readonly examEnd: string | null;
  readonly yearName?: string;
}

interface AcademicYear {
  readonly id: string;
  readonly name: string;
  readonly startsOn: string;
  readonly endsOn: string;
  readonly isCurrent: boolean;
  readonly status: string;
  readonly isActive: boolean;
  readonly terms: readonly TermSummary[];
}

interface AcademicEvent {
  readonly id: string;
  readonly termId: string | null;
  readonly title: string;
  readonly description: string | null;
  readonly eventType: string;
  readonly startsOn: string;
  readonly endsOn: string;
}

interface ExamSchedule {
  readonly id: string;
  readonly termId: string;
  readonly name: string;
  readonly startsOn: string;
  readonly endsOn: string;
  readonly status: string;
}

interface ExamSlot {
  readonly id: string;
  readonly subjectName: string | null;
  readonly classId: string | null;
  readonly className: string | null;
  readonly examDate: string;
  readonly startTime: string;
  readonly endTime: string;
  readonly roomName: string | null;
  readonly supervisorId: string | null;
}

/** A subject choice for one class, in the encoded form used by the API. */
interface ExamSubjectChoice {
  readonly id: string | null;
  readonly name: string;
  readonly value: string;
}

interface StaffOption {
  readonly membershipId: string;
  readonly role: string;
  readonly status: string;
  readonly firstName: string | null;
  readonly lastName: string | null;
  readonly email: string | null;
  readonly assignments: readonly {
    readonly subjectId: string | null;
  }[];
}

/** A person-facing label; roles alone are ambiguous (everyone is "teacher"). */
function staffLabel(member: StaffOption): string {
  const name = [member.firstName, member.lastName].filter(Boolean).join(" ").trim();
  return name || member.email || member.role;
}

type PostResult =
  { readonly ok: true } | { readonly ok: false; readonly message: string };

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

export function AcademicsClient({
  canReadAcademic,
  canManageAcademic,
}: {
  readonly canReadAcademic: boolean;
  readonly canManageAcademic: boolean;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const tab = searchParams.get("tab") === "exams" ? "exams" : "years";

  function selectTab(next: "years" | "exams") {
    const params = new URLSearchParams(searchParams.toString());
    if (next === "exams") {
      params.set("tab", "exams");
    } else {
      params.delete("tab");
    }
    const query = params.toString();
    router.replace(
      query ? `/dashboard/academics?${query}` : "/dashboard/academics",
      { scroll: false },
    );
  }

  return (
    <div className="dashboard-shell stack">
      <div className="stack stack--sm">
        <PageHeader
          title="Academics"
          description="Manage academic years, terms, school calendar events and examination timetables."
        />
      </div>

      <div className="cluster cluster--tight">
        <button
          type="button"
          className={
            tab === "years"
              ? "btn btn--primary btn--sm"
              : "btn btn--secondary btn--sm"
          }
          onClick={() => selectTab("years")}
        >
          Academic Years & Terms
        </button>
        <button
          type="button"
          className={
            tab === "exams"
              ? "btn btn--primary btn--sm"
              : "btn btn--secondary btn--sm"
          }
          onClick={() => selectTab("exams")}
        >
          Examinations
        </button>
      </div>

      {tab === "years" ? (
        <AcademicYearsTab
          canRead={canReadAcademic}
          canManage={canManageAcademic}
        />
      ) : (
        <ExaminationsTab
          canRead={canReadAcademic}
          canManage={canManageAcademic}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Academic Years, Terms and Calendar
// ---------------------------------------------------------------------------

function AcademicYearsTab({
  canRead,
  canManage,
}: {
  readonly canRead: boolean;
  readonly canManage: boolean;
}) {
  const [years, setYears] = useState<AcademicYear[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [showTermForm, setShowTermForm] = useState(false);
  const [showEventForm, setShowEventForm] = useState(false);
  const [confirmClose, setConfirmClose] = useState<{
    kind: "year" | "term";
    id: string;
    name: string;
  } | null>(null);

  const [showYearForm, setShowYearForm] = useState(false);
  const [yearStart, setYearStart] = useState("");
  const [yearEnd, setYearEnd] = useState("");
  const [creatingYear, setCreatingYear] = useState(false);

  const [editingYearId, setEditingYearId] = useState<string | null>(null);
  const [editYearStart, setEditYearStart] = useState("");
  const [editYearEnd, setEditYearEnd] = useState("");

  // Track which exact button action is loading so other buttons stay idle.
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const [termYearId, setTermYearId] = useState("");
  const [termName, setTermName] = useState<string>("First Term");
  const [termStart, setTermStart] = useState("");
  const [termEnd, setTermEnd] = useState("");
  const [termVacationStart, setTermVacationStart] = useState("");
  const [termVacationEnd, setTermVacationEnd] = useState("");
  const [termExamStart, setTermExamStart] = useState("");
  const [termExamEnd, setTermExamEnd] = useState("");
  const [creatingTerm, setCreatingTerm] = useState(false);

  const [editingTermId, setEditingTermId] = useState<string | null>(null);
  const [editTermName, setEditTermName] = useState("");
  const [editTermStart, setEditTermStart] = useState("");
  const [editTermEnd, setEditTermEnd] = useState("");
  const [editVacationStart, setEditVacationStart] = useState("");
  const [editVacationEnd, setEditVacationEnd] = useState("");
  const [editExamStart, setEditExamStart] = useState("");
  const [editExamEnd, setEditExamEnd] = useState("");

  const [events, setEvents] = useState<AcademicEvent[] | null>(null);
  const [eventType, setEventType] = useState<string>("GENERAL");
  const [eventDescription, setEventDescription] = useState("");
  const [eventTermId, setEventTermId] = useState("");
  const [eventStart, setEventStart] = useState("");
  const [eventEnd, setEventEnd] = useState("");
  const [creatingEvent, setCreatingEvent] = useState(false);

  const allTerms: TermSummary[] = (years ?? []).flatMap((year) =>
    year.terms.map((term) => ({ ...term, yearName: year.name })),
  );

  const termAdditionalOptions = (() => {
    if (TERM_CHOICES.includes(editTermName as (typeof TERM_CHOICES)[number])) {
      return [
        {
          value: editTermName,
          label: editTermName,
        },
      ];
    }
    return [];
  })();

  async function refreshYears(): Promise<void> {
    const result = await getJson(
      "/api/staff/academic-years",
      (p) => (p["academicYears"] as AcademicYear[]) ?? null,
    );
    if (result.ok) {
      setYears(result.value);
    } else {
      setError(result.message);
    }
  }

  async function refreshEvents(): Promise<void> {
    const result = await getJson(
      "/api/staff/academic-events",
      (p) => (p["events"] as AcademicEvent[]) ?? null,
    );
    if (result.ok) {
      setEvents(result.value);
    } else {
      setError(result.message);
    }
  }

  useEffect(() => {
    if (!canRead) return;
    void (async () => {
      const [yearsResult, eventsResult] = await Promise.all([
        getJson(
          "/api/staff/academic-years",
          (p) => (p["academicYears"] as AcademicYear[]) ?? null,
        ),
        getJson(
          "/api/staff/academic-events",
          (p) => (p["events"] as AcademicEvent[]) ?? null,
        ),
      ]);
      if (yearsResult.ok) {
        setYears(yearsResult.value);
      } else {
        setError(yearsResult.message);
      }
      if (eventsResult.ok) {
        setEvents(eventsResult.value);
      } else {
        setError(eventsResult.message);
      }
    })();
  }, [canRead]);

  function startEditYear(year: AcademicYear) {
    setEditingYearId(year.id);
    setEditYearStart(year.startsOn);
    setEditYearEnd(year.endsOn);
  }

  function startEditTerm(term: TermSummary) {
    setEditingTermId(term.id);
    setEditTermName(term.name);
    setEditTermStart(term.startsOn);
    setEditTermEnd(term.endsOn);
    setEditVacationStart(term.vacationStart ?? "");
    setEditVacationEnd(term.vacationEnd ?? "");
    setEditExamStart(term.examStart ?? "");
    setEditExamEnd(term.examEnd ?? "");
  }

  async function handleCreateYear(e: FormEvent) {
    e.preventDefault();
    if (!canManage) return;
    setError(null);
    setNotice(null);
    setCreatingYear(true);
    const payload: Record<string, unknown> = {
      startsOn: yearStart,
      endsOn: yearEnd,
    };
    const result = await postJson("/api/staff/academic-years", payload);
    setCreatingYear(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setNotice(
      "Academic year created. You can now add your terms below and activate the current year and term.",
    );
    setYearStart("");
    setYearEnd("");
    setShowYearForm(false);
    await refreshYears();
  }

  async function handleSaveYear(yearId: string) {
    if (!canManage) return;
    setError(null);
    setNotice(null);
    const key = `year-save-${yearId}`;
    setBusyKey(key);
    const result = await postJson("/api/staff/academic-years/update", {
      academicYearId: yearId,
      startsOn: editYearStart,
      endsOn: editYearEnd,
    });
    setBusyKey(null);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setEditingYearId(null);
    setNotice("Academic year updated.");
    await refreshYears();
  }

  async function setYearStatus(
    yearId: string,
    status: "UPCOMING" | "ACTIVE" | "CLOSED",
  ) {
    if (!canManage) return;
    setError(null);
    setNotice(null);
    const key = `year-${status.toLowerCase()}-${yearId}`;
    setBusyKey(key);
    const result = await postJson("/api/staff/academic-years/update", {
      academicYearId: yearId,
      status,
      isCurrent: status === "ACTIVE",
    });
    setBusyKey(null);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setNotice(
      status === "ACTIVE"
        ? "Academic year activated."
        : status === "UPCOMING"
          ? "Academic year deactivated."
          : "Academic year closed.",
    );
    await refreshYears();
  }

  async function handleCreateTerm(e: FormEvent) {
    e.preventDefault();
    if (!canManage || !termYearId) return;
    setError(null);
    setNotice(null);
    setCreatingTerm(true);
    const result = await postJson("/api/staff/terms", {
      academicYearId: termYearId,
      name: termName,
      startsOn: termStart,
      endsOn: termEnd,
      vacationStart: termVacationStart || null,
      vacationEnd: termVacationEnd || null,
      examStart: termExamStart || null,
      examEnd: termExamEnd || null,
    });
    setCreatingTerm(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setNotice(`${termName} created.`);
    setTermStart("");
    setTermEnd("");
    setTermVacationStart("");
    setTermVacationEnd("");
    setTermExamStart("");
    setTermExamEnd("");
    setShowTermForm(false);
    await refreshYears();
  }

  async function handleSaveTerm(termId: string) {
    if (!canManage) return;
    setError(null);
    setNotice(null);
    const key = `term-save-${termId}`;
    setBusyKey(key);
    const result = await postJson("/api/staff/terms/update", {
      termId,
      name: editTermName,
      startsOn: editTermStart,
      endsOn: editTermEnd,
      vacationStart: editVacationStart || null,
      vacationEnd: editVacationEnd || null,
      examStart: editExamStart || null,
      examEnd: editExamEnd || null,
    });
    setBusyKey(null);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setEditingTermId(null);
    setNotice("Term updated.");
    await refreshYears();
  }

  async function setTermStatus(
    termId: string,
    status: "UPCOMING" | "ACTIVE" | "CLOSED",
  ) {
    if (!canManage) return;
    setError(null);
    setNotice(null);
    const key = `term-${status.toLowerCase()}-${termId}`;
    setBusyKey(key);
    const result = await postJson("/api/staff/academics/status", {
      entityType: "term",
      id: termId,
      status,
    });
    setBusyKey(null);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setNotice(
      status === "ACTIVE"
        ? "Term activated."
        : status === "UPCOMING"
          ? "Term deactivated."
          : "Term closed.",
    );
    await refreshYears();
  }

  async function handleCreateEvent(e: FormEvent) {
    e.preventDefault();
    if (!canManage) return;
    setError(null);
    setNotice(null);
    setCreatingEvent(true);
    const result = await postJson("/api/staff/academic-events", {
      termId: eventTermId || null,
      // The type is the event's identity; the free-text details carry the rest.
      title: EVENT_TYPE_LABELS[eventType] ?? eventType,
      description: eventDescription || null,
      eventType,
      startsOn: eventStart,
      endsOn: eventEnd,
    });
    setCreatingEvent(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setNotice("Event added to the school events and holidays calendar.");
    setEventDescription("");
    setEventStart("");
    setEventEnd("");
    setShowEventForm(false);
    await refreshEvents();
  }

  async function handleDeleteEvent(eventId: string) {
    if (!canManage) return;
    setError(null);
    setNotice(null);
    const key = `event-delete-${eventId}`;
    setBusyKey(key);
    const result = await postJson("/api/staff/academic-events/update", {
      eventId,
      action: "delete",
    });
    setBusyKey(null);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setNotice("Event removed from the calendar.");
    await refreshEvents();
  }

  if (!canRead) {
    return (
      <Alert variant="warning">
        You do not have permission to view academic data.
      </Alert>
    );
  }

  const activeYears = (years ?? []).filter((year) => year.status !== "CLOSED");
  // The activation card shows exactly one year: the active one, else the first
  // open one. Everything else lives in the read-only history modal.
  const currentYear =
    activeYears.find((year) => year.status === "ACTIVE") ?? activeYears[0] ?? null;
  const currentTerms = [...(currentYear?.terms ?? [])]
    .sort((a, b) => a.startsOn.localeCompare(b.startsOn))
    .slice(0, 3);
  const historyYears = (years ?? []).filter((year) => year.id !== currentYear?.id);

  function statusClass(status: string | null | undefined): string {
    return status === "ACTIVE" ? "badge badge--accepted" : "badge";
  }

  function yearActions(year: AcademicYear): ActionMenuItem[] {
    const items: ActionMenuItem[] = [
      { label: "Edit details", onSelect: () => startEditYear(year) },
    ];
    if (year.status === "ACTIVE") {
      items.push({
        label: "Deactivate",
        onSelect: () => void setYearStatus(year.id, "UPCOMING"),
      });
    } else {
      items.push({
        label: "Activate",
        onSelect: () => void setYearStatus(year.id, "ACTIVE"),
      });
    }
    items.push({
      label: "Close year",
      tone: "danger",
      onSelect: () =>
        setConfirmClose({ kind: "year", id: year.id, name: year.name }),
    });
    return items;
  }

  function termActions(term: TermSummary): ActionMenuItem[] {
    const items: ActionMenuItem[] = [
      { label: "Edit details", onSelect: () => startEditTerm(term) },
    ];
    if (term.status === "ACTIVE") {
      items.push({
        label: "Deactivate",
        onSelect: () => void setTermStatus(term.id, "UPCOMING"),
      });
    } else {
      items.push({
        label: "Activate",
        onSelect: () => void setTermStatus(term.id, "ACTIVE"),
      });
    }
    if (term.status !== "CLOSED") {
      items.push({
        label: "Close term",
        tone: "danger",
        onSelect: () =>
          setConfirmClose({ kind: "term", id: term.id, name: term.name }),
      });
    }
    return items;
  }

  async function handleConfirmClose() {
    if (!confirmClose) return;
    if (confirmClose.kind === "year") {
      await setYearStatus(confirmClose.id, "CLOSED");
    } else {
      await setTermStatus(confirmClose.id, "CLOSED");
    }
    setConfirmClose(null);
  }

  return (
    <div className="stack">
      {error ? <Alert variant="error">{error}</Alert> : null}
      {notice ? <Alert variant="success">{notice}</Alert> : null}

      {canManage ? (
        <Card>
          <CardHeader
            title="Academic year"
            description={
              activeYears.length > 0
                ? `This school already has ${activeYears.length} open academic year${activeYears.length === 1 ? "" : "s"}. Add another only when a new academic year begins.`
                : "Set the opening and closing dates for the academic year, then add terms below. The year's label is derived from its dates."
            }
            actions={
              <Button
                type="button"
                size="sm"
                variant={showYearForm ? "ghost" : "primary"}
                onClick={() => setShowYearForm((value) => !value)}
              >
                {activeYears.length > 0 ? "Add" : "Create"}
              </Button>
            }
          />
          {showYearForm ? (
            <CardBody>
              <form
                className="inline-form"
                onSubmit={handleCreateYear}
                noValidate
              >
                <TextField
                  label="Opens"
                  type="date"
                  value={yearStart}
                  onChange={(e) => setYearStart(e.target.value)}
                  required
                />
                <TextField
                  label="Closes"
                  type="date"
                  value={yearEnd}
                  onChange={(e) => setYearEnd(e.target.value)}
                  required
                />
                <Button type="submit" loading={creatingYear}>
                  Create
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setShowYearForm(false)}
                >
                  Cancel
                </Button>
              </form>
            </CardBody>
          ) : null}
        </Card>
      ) : null}

      {canManage ? (
        <Card id="add-term">
          <CardHeader
            title="Academic term"
            description="Select the academic year and term. Exams stay inside the term; vacation begins on the closing day or the day after."
            actions={
              <Button
                type="button"
                size="sm"
                variant={showTermForm ? "ghost" : "primary"}
                onClick={() => setShowTermForm((value) => !value)}
              >
                Add
              </Button>
            }
          />
          <CardBody className="stack stack--sm">
            {showTermForm ? (
            <form
              className="inline-form"
              onSubmit={handleCreateTerm}
              noValidate
            >
              <SelectField
                label="Academic year"
                required
                value={termYearId}
                onChange={(e) => setTermYearId(e.target.value)}
                options={[
                  { value: "", label: "Choose a year" },
                  ...activeYears.map((year) => ({
                    value: year.id,
                    label: year.name,
                  })),
                ]}
              />
              <SelectField
                label="Term"
                required
                value={termName}
                onChange={(e) => setTermName(e.target.value)}
                options={[
                  ...TERM_CHOICES.map((choice) => ({
                    value: choice,
                    label: choice,
                  })),
                  ...termAdditionalOptions,
                ]}
              />
              <TextField
                label="Opens"
                type="date"
                value={termStart}
                onChange={(e) => setTermStart(e.target.value)}
                required
              />
              <TextField
                label="Closes"
                type="date"
                value={termEnd}
                onChange={(e) => setTermEnd(e.target.value)}
                required
              />
              <TextField
                label="Exams from"
                type="date"
                value={termExamStart}
                onChange={(e) => setTermExamStart(e.target.value)}
                hint="Must fall inside the term."
              />
              <TextField
                label="Exams to"
                type="date"
                value={termExamEnd}
                onChange={(e) => setTermExamEnd(e.target.value)}
              />
              <TextField
                label="Vacation from"
                type="date"
                value={termVacationStart}
                onChange={(e) => setTermVacationStart(e.target.value)}
                hint="The term's closing day or the day after."
              />
              <TextField
                label="Vacation to"
                type="date"
                value={termVacationEnd}
                onChange={(e) => setTermVacationEnd(e.target.value)}
              />
              <Button
                type="submit"
                loading={creatingTerm}
                disabled={!termYearId}
              >
                Add term
              </Button>
              <Button
                type="button"
                variant="ghost"
                onClick={() => setShowTermForm(false)}
              >
                Cancel
              </Button>
            </form>
            ) : null}
          </CardBody>
        </Card>
      ) : null}

      {canManage ? (
        <div className="stack">
          <Card>
            <CardHeader
              title="Academic years and terms"
              description="Activate the current academic year and term so attendance and school calendars use them. Only the current year and its three terms are shown here; older ones are in History."
              actions={
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => setHistoryOpen(true)}
                >
                  History ({historyYears.length})
                </Button>
              }
            />
            <CardBody className="stack">
                {years === null ? (
                  <p className="muted" role="status">
                    Loading…
                  </p>
                ) : activeYears.length === 0 ? (
                  <EmptyState
                    title="No active academic years"
                    description="Create an academic year above to get started."
                  />
                ) : (
                  <ul className="record-list">
                    {(currentYear ? [currentYear] : []).map((year) => (
                      <li className="record" key={year.id}>
                        <div className="record__main">
                          {editingYearId === year.id ? (
                            <form
                              className="inline-form"
                              onSubmit={(event) => {
                                event.preventDefault();
                                void handleSaveYear(year.id);
                              }}
                              noValidate
                            >
                              <TextField
                                label="Opens"
                                type="date"
                                value={editYearStart}
                                onChange={(e) =>
                                  setEditYearStart(e.target.value)
                                }
                                required
                              />
                              <Button
                                type="submit"
                                size="sm"
                                loading={busyKey === `year-save-${year.id}`}
                              >
                                Save
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => setEditingYearId(null)}
                              >
                                Cancel
                              </Button>
                            </form>
                          ) : (
                            <>
                              <p className="record__title">{year.name}</p>
                              <p className="record__meta">
                                <span>
                                  {year.startsOn} → {year.endsOn}
                                </span>
                                <span
                                  className={
                                    year.status === "ACTIVE"
                                      ? "badge badge--accepted"
                                      : "badge"
                                  }
                                >
                                  {year.status ?? "UPCOMING"}
                                </span>
                              </p>
                            </>
                          )}

                          {year.terms.length > 0 ? (
                            <ul className="record-list list--spaced">
                              {currentTerms.map((term) => (
                                <li className="record" key={term.id}>
                                  <div className="record__main">
                                    {editingTermId === term.id ? (
                                      <form
                                        className="inline-form"
                                        onSubmit={(event) => {
                                          event.preventDefault();
                                          void handleSaveTerm(term.id);
                                        }}
                                        noValidate
                                      >
                                        <SelectField
                                          label="Term"
                                          value={editTermName}
                                          onChange={(e) =>
                                            setEditTermName(e.target.value)
                                          }
                                          options={[
                                            ...TERM_CHOICES.map((choice) => ({
                                              value: choice,
                                              label: choice,
                                            })),
                                            ...termAdditionalOptions,
                                          ]}
                                        />
                                        <TextField
                                          label="Opens"
                                          type="date"
                                          value={editTermStart}
                                          onChange={(e) =>
                                            setEditTermStart(e.target.value)
                                          }
                                          required
                                        />
                                        <TextField
                                          label="Closes"
                                          type="date"
                                          value={editTermEnd}
                                          onChange={(e) =>
                                            setEditTermEnd(e.target.value)
                                          }
                                          required
                                        />
                                        <TextField
                                          label="Exams from"
                                          type="date"
                                          value={editExamStart}
                                          onChange={(e) =>
                                            setEditExamStart(e.target.value)
                                          }
                                        />
                                        <TextField
                                          label="Exams to"
                                          type="date"
                                          value={editExamEnd}
                                          onChange={(e) =>
                                            setEditExamEnd(e.target.value)
                                          }
                                        />
                                        <TextField
                                          label="Vacation from"
                                          type="date"
                                          value={editVacationStart}
                                          onChange={(e) =>
                                            setEditVacationStart(e.target.value)
                                          }
                                        />
                                        <TextField
                                          label="Vacation to"
                                          type="date"
                                          value={editVacationEnd}
                                          onChange={(e) =>
                                            setEditVacationEnd(e.target.value)
                                          }
                                        />
                                        <Button
                                          type="submit"
                                          size="sm"
                                          loading={
                                            busyKey === `term-save-${term.id}`
                                          }
                                        >
                                          Save
                                        </Button>
                                        <Button
                                          type="button"
                                          size="sm"
                                          variant="ghost"
                                          onClick={() => setEditingTermId(null)}
                                        >
                                          Cancel
                                        </Button>
                                      </form>
                                    ) : (
                                      <>
                                        <p className="record__title">
                                          {term.name}
                                        </p>
                                        <p className="record__meta">
                                          <span>
                                            {term.startsOn} → {term.endsOn}
                                          </span>
                                          <span
                                            className={
                                              term.status === "ACTIVE"
                                                ? "badge badge--accepted"
                                                : "badge"
                                            }
                                          >
                                            {term.status}
                                          </span>
                                          {term.examStart && term.examEnd ? (
                                            <span>
                                              Exams: {term.examStart} →{" "}
                                              {term.examEnd}
                                            </span>
                                          ) : null}
                                          {term.vacationStart &&
                                          term.vacationEnd ? (
                                            <span>
                                              Vacation: {term.vacationStart} →{" "}
                                              {term.vacationEnd}
                                            </span>
                                          ) : null}
                                        </p>
                                      </>
                                    )}
                                  </div>
                                  {canManage && editingTermId !== term.id ? (
                                    <div className="record__actions">
                                      <ActionMenu
                                        label={`Actions for ${term.name}`}
                                        items={termActions(term)}
                                      />
                                    </div>
                                  ) : null}
                                </li>
                              ))}
                            </ul>
                          ) : (
                            <p className="muted">
                              No terms added yet for this academic year.
                            </p>
                          )}
                        </div>
                        {canManage && editingYearId !== year.id ? (
                          <div className="record__actions">
                            <ActionMenu
                              label={`Actions for ${year.name}`}
                              items={yearActions(year)}
                            />
                          </div>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                )}

              </CardBody>
          </Card>

          <Modal
            open={historyOpen}
            onClose={() => setHistoryOpen(false)}
            title="Academic history"
            description="Past academic years and terms. This view is read-only."
            size="lg"
          >
            {historyYears.length === 0 ? (
              <p className="muted">No past academic years yet.</p>
            ) : (
              <div className="stack">
                {historyYears.map((year) => (
                  <div key={year.id} className="stack stack--sm">
                    <div
                      className="cluster"
                      style={{ justifyContent: "space-between" }}
                    >
                      <strong>{year.name}</strong>
                      <span className={statusClass(year.status)}>
                        {year.status ?? "UPCOMING"}
                      </span>
                    </div>
                    <p className="record__meta" style={{ margin: 0 }}>
                      {year.startsOn} → {year.endsOn}
                    </p>
                    {year.terms.length === 0 ? (
                      <p className="muted">No terms recorded.</p>
                    ) : (
                      <ul className="record-list">
                        {year.terms.map((term) => (
                          <li className="record" key={term.id}>
                            <div className="record__main">
                              <p className="record__title">{term.name}</p>
                              <p className="record__meta">
                                <span>
                                  {term.startsOn} → {term.endsOn}
                                </span>
                                <span className={statusClass(term.status)}>
                                  {term.status}
                                </span>
                              </p>
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Modal>

          <ConfirmDialog
            open={confirmClose !== null}
            title={
              confirmClose?.kind === "year"
                ? "Close this academic year?"
                : "Close this term?"
            }
            message={`${confirmClose?.name ?? "This item"} will be marked CLOSED and moved to History. It stays readable but cannot be re-activated from this page.`}
            confirmLabel="Close"
            loading={busyKey !== null}
            onCancel={() => setConfirmClose(null)}
            onConfirm={() => void handleConfirmClose()}
          />

          <Card>
            <CardHeader
              title="School events and holidays"
              description="Schedule holidays, midterms, and school events. Holidays and midterms close attendance for every class."
              actions={
                <Button
                  type="button"
                  size="sm"
                  variant={showEventForm ? "ghost" : "primary"}
                  onClick={() => setShowEventForm((value) => !value)}
                >
                  Add Event
                </Button>
              }
            />
            <CardBody className="stack stack--sm">
              {canManage && showEventForm ? (
                <form
                  className="inline-form"
                  onSubmit={handleCreateEvent}
                  noValidate
                >
                  <SelectField
                    label="Type"
                    value={eventType}
                    onChange={(e) => setEventType(e.target.value)}
                    options={EVENT_TYPES.map((type) => ({
                      value: type,
                      label: EVENT_TYPE_LABELS[type] ?? type,
                    }))}
                  />
                  <SelectField
                    label="Term"
                    value={eventTermId}
                    onChange={(e) => setEventTermId(e.target.value)}
                    options={[
                      { value: "", label: "Whole year" },
                      ...allTerms.map((term) => ({
                        value: term.id,
                        label: `${term.yearName ?? ""} — ${term.name}`,
                      })),
                    ]}
                  />
                  <TextField
                    label="From"
                    type="date"
                    value={eventStart}
                    onChange={(e) => setEventStart(e.target.value)}
                    required
                  />
                  <TextField
                    label="To"
                    type="date"
                    value={eventEnd}
                    onChange={(e) => setEventEnd(e.target.value)}
                    required
                  />
                  <TextField
                    label="Details"
                    value={eventDescription}
                    onChange={(e) => setEventDescription(e.target.value)}
                  />
                  <Button type="submit" loading={creatingEvent}>
                    Add event
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => setShowEventForm(false)}
                  >
                    Cancel
                  </Button>
                </form>
              ) : null}

              {events === null ? (
                <p className="muted" role="status">
                  Loading events…
                </p>
              ) : events.length === 0 ? (
                <EmptyState
                  title="No events scheduled"
                  description="Add a date to the school events and holidays calendar when one is confirmed."
                />
              ) : (
                <ul className="record-list">
                  {events.map((event) => (
                    <li className="record" key={event.id}>
                      <div className="record__main">
                        <p className="record__title">
                          {EVENT_TYPE_LABELS[event.eventType] ?? event.eventType}
                        </p>
                        <p className="record__meta">
                          {event.title &&
                          event.title !==
                            (EVENT_TYPE_LABELS[event.eventType] ??
                              event.eventType) ? (
                            <span>{event.title}</span>
                          ) : null}
                          <span>
                            {event.startsOn} → {event.endsOn}
                          </span>
                          {event.description ? (
                            <span>{event.description}</span>
                          ) : null}
                        </p>
                      </div>
                      {canManage ? (
                        <div className="record__actions">
                          <Button
                            size="sm"
                            variant="ghost"
                            loading={busyKey === `event-delete-${event.id}`}
                            onClick={() => void handleDeleteEvent(event.id)}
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
        </div>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Examinations
// ---------------------------------------------------------------------------

interface ExamClassMultiSelectProps {
  readonly label: string;
  readonly required?: boolean;
  readonly classOptions: readonly {
    readonly id: string;
    readonly name: string;
  }[];
  readonly selectedIds: readonly string[];
  readonly onSelect: (classId: string) => void;
  readonly hint?: string | null;
}

/**
 * Multi-class picker for exam timetable slots: click the trigger to open a
 * dropdown, then check the classes that should share the slot. Each checked
 * class gets its own subject choice below the picker.
 */
function ExamClassMultiSelect({
  label,
  required,
  classOptions,
  selectedIds,
  onSelect,
  hint,
}: ExamClassMultiSelectProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  // Close the dropdown when clicking outside of it.
  useEffect(() => {
    if (!open) return;
    function handlePointerDown(event: MouseEvent | TouchEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("touchstart", handlePointerDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("touchstart", handlePointerDown);
    };
  }, [open]);
  return (
    <div className="field">
      <label className="field__label" htmlFor="exam-class-multi-toggle">
        {label}
        {required ? (
          <span className="field__required" aria-hidden="true">
            {" *"}
          </span>
        ) : null}
      </label>
      <div className="exam-class-multi" ref={containerRef}>
        <button
          id="exam-class-multi-toggle"
          type="button"
          className="field__input exam-class-multi-toggle"
          aria-haspopup="listbox"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
        >
          <span>
            {selectedIds.length > 0
              ? `${selectedIds.length} class${selectedIds.length === 1 ? "" : "es"} selected`
              : "Choose classes"}
          </span>
          {open ? (
            <ChevronUp aria-hidden="true" />
          ) : (
            <ChevronDown aria-hidden="true" />
          )}
        </button>
        {open ? (
          <div className="exam-class-picker">
            <div className="exam-class-picker__options">
              {classOptions.map((option) => (
                <label key={option.id} className="exam-class-picker__option">
                  <input
                    type="checkbox"
                    checked={selectedIds.includes(option.id)}
                    onChange={() => onSelect(option.id)}
                  />
                  {option.name}
                </label>
              ))}
            </div>
          </div>
        ) : null}
      </div>
      {hint ? <p className="field__hint">{hint}</p> : null}
    </div>
  );
}

function ExaminationsTab({
  canRead,
  canManage,
}: {
  readonly canRead: boolean;
  readonly canManage: boolean;
}) {
  const [schedules, setSchedules] = useState<ExamSchedule[] | null>(null);
  const [terms, setTerms] = useState<TermSummary[]>([]);
  const [selectedTermId, setSelectedTermId] = useState("");

  const [classes, setClasses] = useState<{ id: string; name: string }[]>([]);
  const [subjectsByClass, setSubjectsByClass] = useState<
    Record<string, readonly ExamSubjectChoice[]>
  >({});
  const [subjectsByClassLoading, setSubjectsByClassLoading] = useState(false);
  const [subjectsByClassError, setSubjectsByClassError] = useState<
    string | null
  >(null);
  const [staff, setStaff] = useState<StaffOption[]>([]);
  const [staffError, setStaffError] = useState<string | null>(null);
  const [slots, setSlots] = useState<ExamSlot[] | null>(null);
  const [printingTimetable, setPrintingTimetable] = useState(false);
  const [sortClassId, setSortClassId] = useState("");
  const [visibleCount, setVisibleCount] = useState(10);

  const filteredSlots = (slots ?? []).filter(
    (slot) => sortClassId === "" || slot.classId === sortClassId,
  );
  const visibleSlots = filteredSlots.slice(0, visibleCount);
  const printableSlots = [...filteredSlots].sort((a, b) =>
    `${a.examDate} ${a.startTime}`.localeCompare(`${b.examDate} ${b.startTime}`),
  );
  function supervisorLabel(supervisorId: string | null): string {
    if (!supervisorId) return "Not assigned";
    const member = staff.find((entry) => entry.membershipId === supervisorId);
    return member ? staffLabel(member) : "Not assigned";
  }
  function printTimetable() {
    setPrintingTimetable(true);
    // The print-only block is committed on the next render; defer the dialog
    // so it is included, then remove it from the normal UI.
    window.setTimeout(() => {
      window.print();
      setPrintingTimetable(false);
    }, 0);
  }
  const [selectedScheduleId, setSelectedScheduleId] = useState("");
  const [slotClassIds, setSlotClassIds] = useState<string[]>([]);
  const [slotSubjectValues, setSlotSubjectValues] = useState<
    Record<string, string>
  >({});
  const [slotSupervisorId, setSlotSupervisorId] = useState("");
  const [slotDate, setSlotDate] = useState("");
  const [slotStart, setSlotStart] = useState("");
  const [slotEnd, setSlotEnd] = useState("");
  const [slotRoom, setSlotRoom] = useState("");
  const [creatingSlot, setCreatingSlot] = useState(false);
  const [busySlotId, setBusySlotId] = useState<string | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function refreshSchedules(): Promise<ExamSchedule[] | null> {
    const result = await getJson(
      "/api/staff/exam-schedules",
      (p) => (p["schedules"] as ExamSchedule[]) ?? null,
    );
    if (result.ok) {
      setSchedules(result.value);
      return result.value;
    }
    setError(result.message);
    return null;
  }

  async function loadSlots(scheduleId: string) {
    const result = await getJson(
      `/api/staff/exam-timetable-slots?scheduleId=${encodeURIComponent(
        scheduleId,
      )}`,
      (p) => (p["slots"] as ExamSlot[]) ?? null,
    );
    if (result.ok) {
      setSlots(result.value);
    } else {
      setError(result.message);
      setSlots(null);
    }
  }

  useEffect(() => {
    if (!canRead) return;
    let cancelled = false;
    void (async () => {
      const [schedResult, yearsResult, classesResult, staffResult] =
        await Promise.all([
          getJson(
            "/api/staff/exam-schedules",
            (p) => (p["schedules"] as ExamSchedule[]) ?? null,
          ),
          getJson(
            "/api/staff/academic-years",
            (p) => (p["academicYears"] as AcademicYear[]) ?? null,
          ),
          getJson(
            "/api/staff/classes",
            (p) => (p["classes"] as { id: string; name: string }[]) ?? null,
          ),
          getJson(
            "/api/staff/members",
            (p) => (p["members"] as StaffOption[]) ?? null,
          ),
        ]);
      if (cancelled) return;
      if (schedResult.ok) {
        setSchedules(schedResult.value);
        // The slots are open as soon as the page loads; there is one schedule
        // per term, so the first one is the one to show.
        const first = schedResult.value[0];
        if (first) {
          setSelectedScheduleId(first.id);
          void loadSlots(first.id);
        }
      } else setError(schedResult.message);
      if (yearsResult.ok) {
        const allTerms: TermSummary[] = [];
        for (const year of yearsResult.value) {
          for (const term of year.terms ?? []) {
            allTerms.push({ ...term, yearName: year.name });
          }
        }
        setTerms(allTerms);
      }
      if (classesResult.ok) setClasses(classesResult.value ?? []);
      if (staffResult.ok) setStaff(staffResult.value ?? []);
      else setStaffError(staffResult.message);
    })();
    return () => {
      cancelled = true;
    };
  }, [canRead]);

  // Subject choices belong to the selected classes, so the classes are
  // chosen first and each checked class gets its own subject choice below
  // the picker.
  useEffect(() => {
    if (!canRead || slotClassIds.length === 0) return;

    let cancelled = false;
    void (async () => {
      setSubjectsByClassLoading(true);
      setSubjectsByClassError(null);
      const result = await getJson(
        `/api/staff/exam-timetable-slots/options?classIds=${encodeURIComponent(
          slotClassIds.join(","),
        )}`,
        (p) => {
          const byClass = (p["byClass"] ?? {}) as Record<
            string,
            readonly ExamSubjectChoice[]
          >;
          return byClass;
        },
      );
      if (cancelled) return;
      setSubjectsByClassLoading(false);
      if (result.ok) {
        setSubjectsByClass(result.value);
      } else {
        setSubjectsByClass({});
        setSubjectsByClassError(result.message);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [canRead, slotClassIds]);

  function toggleClass(classId: string) {
    setSlotClassIds((prev) => {
      if (prev.includes(classId)) {
        return prev.filter((id) => id !== classId);
      }
      if (prev.length >= EXAM_SLOT_MAX_CLASSES) return prev;
      return [...prev, classId];
    });
    // Unchecking a class also drops its subject choice.
    setSlotSubjectValues((prev) => {
      if (!(classId in prev)) return prev;
      const next = { ...prev };
      delete next[classId];
      return next;
    });
  }

  async function handlePublish(scheduleId: string) {
    if (!canManage) return;
    setError(null);
    setNotice(null);
    const result = await postJson("/api/staff/exam-schedules/update", {
      scheduleId,
      status: "PUBLISHED",
    });
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setNotice("Exam timetable published.");
    await refreshSchedules();
  }

  async function handleCreateSlot(e: FormEvent) {
    e.preventDefault();
    if (!canManage || !selectedTermId) return;
    setError(null);
    setNotice(null);
    if (slotClassIds.length === 0 || slotClassIds.length > EXAM_SLOT_MAX_CLASSES) {
      setError(`Choose between 1 and ${EXAM_SLOT_MAX_CLASSES} classes.`);
      return;
    }
    // Each selected class needs its own subject choice.
    const selections = [];
    for (const classId of slotClassIds) {
      const subjectValue = slotSubjectValues[classId];
      if (!subjectValue) {
        setError("Choose a subject for each selected class.");
        return;
      }
      let subjectId: string | null = null;
      let subjectName: string | null = null;
      if (subjectValue.startsWith("id:")) {
        subjectId = subjectValue.slice(3);
      } else if (subjectValue.startsWith("name:")) {
        subjectName = subjectValue.slice(5);
      } else {
        setError("Choose a subject for each selected class.");
        return;
      }
      selections.push({ classId, subjectId, subjectName });
    }
    setCreatingSlot(true);
    const result = await postJson("/api/staff/exam-timetable-slots", {
      termId: selectedTermId,
      selections,
      examDate: slotDate,
      startTime: slotStart,
      endTime: slotEnd,
      roomName: slotRoom || null,
      supervisorId: slotSupervisorId || null,
    });
    setCreatingSlot(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setNotice(
      "Timetable slot created. You can now assign or change its supervisor.",
    );
    setSlotClassIds([]);
    setSlotSubjectValues({});
    setSlotSupervisorId("");
    setSlotDate("");
    setSlotStart("");
    setSlotEnd("");
    setSlotRoom("");
    setSubjectsByClass({});
    const refreshed = await refreshSchedules();
    const schedule = refreshed?.find((item) => item.termId === selectedTermId);
    if (schedule) {
      setSelectedScheduleId(schedule.id);
      await loadSlots(schedule.id);
    }
  }

  async function handleAssignSupervisor(slot: ExamSlot, supervisorId: string) {
    if (!canManage) return;
    setError(null);
    setNotice(null);
    setBusySlotId(slot.id);
    const result = await postJson("/api/staff/exam-timetable-slots/update", {
      slotId: slot.id,
      supervisorId: supervisorId || null,
    });
    setBusySlotId(null);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setNotice(supervisorId ? "Supervisor assigned." : "Supervisor removed.");
    await loadSlots(selectedScheduleId);
  }

  async function handleDeleteSlot(slotId: string) {
    if (!canManage) return;
    setError(null);
    setNotice(null);
    setBusySlotId(slotId);
    const result = await postJson("/api/staff/exam-timetable-slots/update", {
      slotId,
      action: "delete",
    });
    setBusySlotId(null);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setNotice("Timetable slot removed.");
    await loadSlots(selectedScheduleId);
  }

  if (!canRead) {
    return (
      <Alert variant="warning">
        You do not have permission to view academic data.
      </Alert>
    );
  }

  const activeSlots = slots ?? [];
  const assignedSlots = activeSlots.filter(
    (slot) => slot.supervisorId !== null,
  ).length;
  const rooms = new Set(
    activeSlots
      .map((slot) => slot.roomName)
      .filter((room): room is string => room !== null),
  ).size;

  const selectedTerm = terms.find((term) => term.id === selectedTermId) ?? null;

  return (
    <div className="stack">
      {error ? <Alert variant="error">{error}</Alert> : null}
      {notice ? <Alert variant="success">{notice}</Alert> : null}

      {canManage ? (
        <Card>
          <CardHeader
            title="Exam timetable slots"
            description="Add each subject and class sitting. The term's examination dates are used automatically."
          />
          <CardBody>
            <form
              className="inline-form"
              onSubmit={handleCreateSlot}
              noValidate
            >
              <SelectField
                label="Term"
                required
                value={selectedTermId}
                onChange={(e) => setSelectedTermId(e.target.value)}
                options={[
                  { value: "", label: "Choose a term" },
                  ...terms.map((term) => ({
                    value: term.id,
                    label: `${term.yearName ?? ""} — ${term.name}`,
                  })),
                ]}
              />
              <ExamClassMultiSelect
                label="Classes"
                required
                classOptions={classes.map((c) => ({
                  id: c.id,
                  name: c.name,
                }))}
                selectedIds={slotClassIds}
                onSelect={toggleClass}
                hint={subjectsByClassError ?? undefined}
              />
              {subjectsByClassLoading ? (
                <p className="field__hint" role="status">
                  Loading subjects…
                </p>
              ) : null}
              {slotClassIds.map((classId) => {
                const className =
                  classes.find((c) => c.id === classId)?.name ?? classId;
                const options = subjectsByClass[classId] ?? [];
                return (
                  <SelectField
                    key={classId}
                    label={`Subject — ${className}`}
                    required
                    value={slotSubjectValues[classId] ?? ""}
                    onChange={(e) => {
                      setSlotSubjectValues((prev) => ({
                        ...prev,
                        [classId]: e.target.value,
                      }));
                    }}
                    options={[
                      { value: "", label: "Choose a subject" },
                      ...options.map((option) => ({
                        value: option.value,
                        label: option.name,
                      })),
                    ]}
                  />
                );
              })}
              {subjectsByClassError ? (
                <p className="field__hint">{subjectsByClassError}</p>
              ) : null}
              <SelectField
                label="Supervisor"
                value={slotSupervisorId}
                onChange={(e) => setSlotSupervisorId(e.target.value)}
                options={[
                  { value: "", label: "Assign later" },
                  ...staff
                    .filter((member) => member.status === "active")
                    .map((member) => ({
                      value: member.membershipId,
                      label: staffLabel(member),
                    })),
                ]}
              />
              <TextField
                label="Date"
                type="date"
                value={slotDate}
                onChange={(e) => setSlotDate(e.target.value)}
                min={selectedTerm?.examStart ?? undefined}
                max={selectedTerm?.examEnd ?? undefined}
                hint={
                  selectedTerm?.examStart && selectedTerm?.examEnd
                    ? `Within the term's exams: ${selectedTerm.examStart} to ${selectedTerm.examEnd}.`
                    : undefined
                }
                required
              />
              <TextField
                label="Start time"
                type="time"
                value={slotStart}
                onChange={(e) => setSlotStart(e.target.value)}
                required
              />
              <TextField
                label="End time"
                type="time"
                value={slotEnd}
                onChange={(e) => setSlotEnd(e.target.value)}
                required
              />
              <TextField
                label="Room"
                value={slotRoom}
                onChange={(e) => setSlotRoom(e.target.value)}
              />
              <Button
                type="submit"
                loading={creatingSlot}
                disabled={
                  !selectedTermId ||
                  slotClassIds.length === 0 ||
                  slotClassIds.length > EXAM_SLOT_MAX_CLASSES ||
                  slotClassIds.some((classId) => !slotSubjectValues[classId])
                }
              >
                Add slot
              </Button>
            </form>
          </CardBody>
        </Card>
      ) : null}

      <Card>
        <CardHeader
          title="Exam schedules and preparation"
          description="Select a term's timetable to check supervisor coverage and room bookings, then publish it for learners."
          actions={
            selectedScheduleId ? (
              <Button
                size="sm"
                variant="secondary"
                disabled={printableSlots.length === 0}
                onClick={printTimetable}
              >
                Print timetable
              </Button>
            ) : null
          }
        />
        <CardBody className="stack stack--sm">
          {schedules === null ? (
            <p className="muted" role="status">
              Loading schedules…
            </p>
          ) : schedules.length === 0 ? (
            <EmptyState
              title="No examination timetable yet"
              description="Add a timetable slot above. It uses the examination dates set on the term."
            />
          ) : (
            <ul className="record-list">
              {schedules.map((schedule) => (
                <li className="record" key={schedule.id}>
                  <div className="record__main">
                    <p className="record__title">{schedule.name}</p>
                    <p className="record__meta">
                      <span>
                        {schedule.startsOn} → {schedule.endsOn}
                      </span>
                      <span>Status: {schedule.status}</span>
                    </p>
                  </div>
                  <div className="record__actions">
                    {selectedScheduleId === schedule.id ? (
                      <SelectField
                        label="Sort by"
                        value={sortClassId}
                        onChange={(event) => {
                          setSortClassId(event.target.value);
                          setVisibleCount(10);
                        }}
                        options={[
                          { value: "", label: "All classes" },
                          ...classes.map((klass) => ({
                            value: klass.id,
                            label: klass.name,
                          })),
                        ]}
                      />
                    ) : null}
                    {canManage && schedule.status !== "PUBLISHED" ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => void handlePublish(schedule.id)}
                      >
                        Publish
                      </Button>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}

          {selectedScheduleId ? (
            <div className="stack stack--sm">
              <p className="muted">
                Preparation: {activeSlots.length} slot
                {activeSlots.length === 1 ? "" : "s"} · {assignedSlots} with
                supervisors · {rooms} room{rooms === 1 ? "" : "s"} booked.
              </p>
              {slots === null ? (
                <p className="muted" role="status">
                  Loading timetable…
                </p>
              ) : slots.length === 0 ? (
                <EmptyState
                  title="No slots yet"
                  description="Add the subjects, classes, dates and rooms for this examination."
                />
              ) : filteredSlots.length === 0 ? (
                <Alert variant="info">
                  No exam slots for the selected class.
                </Alert>
              ) : (
                <ul className="record-list">
                  {visibleSlots.map((slot) => (
                    <li className="record" key={slot.id}>
                      <div className="record__main">
                        <p className="record__title">
                          {slot.subjectName ?? "Subject"} —{" "}
                          {slot.className ??
                            classes.find((klass) => klass.id === slot.classId)?.name ??
                            "Class"}
                        </p>
                        <p className="record__meta">
                          <span>{slot.examDate}</span>
                          <span>
                            {slot.startTime} → {slot.endTime}
                          </span>
                          {slot.roomName ? (
                            <span>Room: {slot.roomName}</span>
                          ) : (
                            <span>Room not set</span>
                          )}
                        </p>
                      </div>
                      <div className="record__actions">
                        <SelectField
                          label="Supervisor"
                          value={slot.supervisorId ?? ""}
                          disabled={!canManage || busySlotId === slot.id}
                          onChange={(event) =>
                            void handleAssignSupervisor(
                              slot,
                              event.target.value,
                            )
                          }
                          options={[
                            { value: "", label: "No supervisor" },
                            ...staff
                              .filter((member) => member.status === "active")
                              .map((member) => ({
                                value: member.membershipId,
                                label: staffLabel(member),
                              })),
                          ]}
                          hint={
                            staffError ??
                            "Supervisors come from the school's staff list."
                          }
                        />
                        {canManage ? (
                          <Button
                            size="sm"
                            variant="ghost"
                            loading={busySlotId === slot.id}
                            onClick={() => void handleDeleteSlot(slot.id)}
                          >
                            Remove
                          </Button>
                        ) : null}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              {filteredSlots.length > visibleCount ? (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => setVisibleCount((count) => count + 10)}
                >
                  View more ({filteredSlots.length - visibleCount} left)
                </Button>
              ) : null}
            </div>
          ) : null}
        </CardBody>
      </Card>

      {printingTimetable ? (
        <div className="exam-timetable-print">
          <h2>Examination Timetable</h2>
          <p>
            {selectedTerm?.name ?? ""}
            {selectedTerm?.examStart && selectedTerm?.examEnd
              ? ` · ${selectedTerm.examStart} to ${selectedTerm.examEnd}`
              : ""}
          </p>
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Time</th>
                <th>Subject</th>
                <th>Class</th>
                <th>Room</th>
                <th>Supervisor</th>
              </tr>
            </thead>
            <tbody>
              {printableSlots.map((slot) => (
                <tr key={slot.id}>
                  <td>{slot.examDate}</td>
                  <td>
                    {slot.startTime} - {slot.endTime}
                  </td>
                  <td>{slot.subjectName ?? "-"}</td>
                  <td>
                    {slot.className ??
                      classes.find((klass) => klass.id === slot.classId)?.name ??
                      "-"}
                  </td>
                  <td>{slot.roomName ?? "-"}</td>
                  <td>{supervisorLabel(slot.supervisorId)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}
