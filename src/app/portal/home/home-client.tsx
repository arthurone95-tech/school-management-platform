"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { StatCard, StatGrid } from "@/components/ui/stat";
import { classDisplayName } from "@/lib/school/subjects";

interface HomeLearner {
  readonly name: string;
  readonly className: string | null;
  readonly classGesLevel?: string | null;
  readonly classTeacherName: string | null;
}

interface HomeReport {
  readonly termId: string;
  readonly termName: string;
  readonly average: number | null;
  readonly position: number | null;
}

interface NoticeRow {
  readonly id: string;
  readonly title: string;
  readonly message: string;
}

interface EventRow {
  readonly id: string;
  readonly title: string;
  readonly starts_on: string;
  readonly ends_on: string;
}

interface SlotRow {
  readonly id: string;
  readonly subject_name: string;
  readonly exam_date: string;
  readonly start_time: string;
  readonly end_time: string;
  readonly room_name: string | null;
  readonly supervisor_name: string | null;
}

/** Supabase returns `time` as HH:MM:SS; the timetable only needs HH:MM. */
function shortTime(value: string): string {
  return value.slice(0, 5);
}

interface HomeData {
  readonly schoolCode: string | null;
  readonly learner: HomeLearner;
  readonly latestReport: HomeReport | null;
}

export function PortalHomeClient() {
  const [home, setHome] = useState<HomeData | null>(null);
  const [notices, setNotices] = useState<NoticeRow[]>([]);
  const [events, setEvents] = useState<EventRow[]>([]);
  const [slots, setSlots] = useState<SlotRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [homeRes, noticesRes, eventsRes, timetableRes] = await Promise.all([
          fetch("/api/portal/home"),
          fetch("/api/portal/notices?category=GENERAL"),
          fetch("/api/portal/events"),
          fetch("/api/portal/exam-timetable"),
        ]);
        const homeData = (await homeRes.json().catch(() => ({}))) as {
          ok?: boolean;
          error?: string;
          schoolCode?: string | null;
          learner?: HomeLearner;
          latestReport?: HomeReport | null;
        };
        const noticesData = (await noticesRes.json().catch(() => ({}))) as {
          notices?: NoticeRow[];
        };
        const eventsData = (await eventsRes.json().catch(() => ({}))) as {
          events?: EventRow[];
        };
        const timetableData = (await timetableRes.json().catch(() => ({}))) as {
          slots?: SlotRow[];
        };
        if (cancelled) return;
        if (!homeRes.ok || !homeData.ok || !homeData.learner) {
          setError(homeData.error ?? "Your account could not be loaded.");
          return;
        }
        setHome({
          schoolCode: homeData.schoolCode ?? null,
          learner: homeData.learner,
          latestReport: homeData.latestReport ?? null,
        });
        setNotices(Array.isArray(noticesData.notices) ? noticesData.notices : []);
        setEvents(Array.isArray(eventsData.events) ? eventsData.events : []);
        setSlots(Array.isArray(timetableData.slots) ? timetableData.slots : []);
      } catch {
        if (!cancelled) setError("We could not reach the server.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (error) {
    return (
      <div className="dashboard-shell stack">
        <Alert variant="error">{error}</Alert>
      </div>
    );
  }

  if (!home) {
    return (
      <div className="dashboard-shell stack" aria-busy="true">
        <PageHeader title="Student home" description="Loading your dashboard..." />
        <StatGrid>
          <StatCard label="Class" value="—" />
          <StatCard label="Class teacher" value="—" />
          <StatCard label="Exam slots" value="—" />
        </StatGrid>
      </div>
    );
  }

  return (
    <div className="dashboard-shell stack">
      <PageHeader
        title={`Welcome back, ${home.learner.name}`}
        description="Your class information, notices, events, and exam timetable."
        actions={
          <Link href="/portal/results" className="btn btn--primary">
            View my results
          </Link>
        }
      />

      <StatGrid>
        <StatCard
          label="Class"
          value={
            home.learner.className
              ? classDisplayName(home.learner.className, home.learner.classGesLevel)
              : "Not assigned"
          }
          hint="Your current class"
          compactValue
        />
        <StatCard
          label="Class teacher"
          value={home.learner.classTeacherName ?? "Not assigned"}
          hint="Your class teacher"
          compactValue
        />
        <StatCard
          label="Exam slots"
          value={slots.length}
          hint={slots.length === 1 ? "scheduled exam" : "scheduled exams"}
        />
      </StatGrid>

      <div className="dashboard-grid dashboard-grid--features">
        <Card className="feature-card">
          <CardHeader title="Recent notices" />
          <CardBody className="feature-card__body">
            {notices.length === 0 ? (
              <div className="feature-empty">
                <p className="muted">No notices published yet.</p>
              </div>
            ) : (
              <ul className="record-list">
                {notices.slice(0, 4).map((notice) => (
                  <li key={notice.id} className="record record--compact">
                    <div className="record__main">
                      <span className="record__title">{notice.title}</span>
                      <p className="muted">{notice.message}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {notices.length > 4 ? (
              <p className="muted">{notices.length - 4} more notice(s)</p>
            ) : null}
          </CardBody>
        </Card>

        <Card className="feature-card">
          <CardHeader title="Upcoming events" />
          <CardBody className="feature-card__body">
            {events.length === 0 ? (
              <div className="feature-empty">
                <p className="muted">No upcoming events.</p>
              </div>
            ) : (
              <ul className="record-list">
                {events.slice(0, 4).map((event) => (
                  <li key={event.id} className="record record--compact">
                    <div className="record__main">
                      <span className="record__title">{event.title}</span>
                      <span className="muted">
                        {event.starts_on} to {event.ends_on}
                      </span>
                    </div>
                    <div className="record__actions">
                      <Badge variant="info">Event</Badge>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {events.length > 4 ? (
              <p className="muted">{events.length - 4} more event(s)</p>
            ) : null}
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader
          title="My exam timetable"
          description="Scheduled exams for your class."
        />
        <CardBody>
          {slots.length === 0 ? (
            <p className="muted">No exam slots scheduled.</p>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Time</th>
                    <th>Subject</th>
                    <th>Room</th>
                    <th>Supervisor</th>
                  </tr>
                </thead>
                <tbody>
                  {slots.map((slot) => (
                    <tr key={slot.id}>
                      <td>{slot.exam_date}</td>
                      <td>
                        {shortTime(slot.start_time)} - {shortTime(slot.end_time)}
                      </td>
                      <td>{slot.subject_name}</td>
                      <td>{slot.room_name ?? "—"}</td>
                      <td>{slot.supervisor_name ?? "Not assigned"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
