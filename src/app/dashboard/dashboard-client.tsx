"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";

import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { StatCard, StatGrid } from "@/components/ui/stat";
import type {
  DashboardOverview,
  OverviewExam,
  OverviewNotice,
  OverviewNotices,
} from "@/lib/staff/dashboard-overview";
import { Activity, BookOpen, GraduationCap, Users } from "lucide-react";

export interface DashboardMetrics {
  readonly totalStudents: number;
  readonly totalTeachers: number;
  readonly totalClasses: number;
  readonly activeTerm: string | null;
  readonly activeTermYear: string | null;
  readonly recentActivityCount: number;
}

const MONTH_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

const AUDIENCE_LABELS: Readonly<Record<string, string>> = {
  everyone: "Everyone",
  teachers: "Teachers",
  students: "Students",
  classes: "Selected classes",
};

const EXAM_STATUS_LABELS: Readonly<Record<string, string>> = {
  DRAFT: "Draft",
  PUBLISHED: "Published",
};

const PRIORITY_LABELS: Readonly<Record<string, string>> = {
  important: "Important",
  urgent: "Urgent",
};

function shortDate(value: string | null, fallback = "Date TBC"): string {
  if (!value) return fallback;
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day || !MONTH_NAMES[month - 1]) {
    return value;
  }
  return `${day} ${MONTH_NAMES[month - 1]}`;
}

function rangeLabel(startsOn: string | null, endsOn: string | null): string {
  if (startsOn && endsOn && startsOn !== endsOn) {
    return `${shortDate(startsOn)} – ${shortDate(endsOn)}`;
  }
  return shortDate(startsOn ?? endsOn);
}

function noticeMeta(notice: OverviewNotice): string {
  const audience = AUDIENCE_LABELS[notice.audience] ?? "Everyone";
  if (notice.category === "event") {
    return `${notice.venue ?? "Venue TBC"} · ${audience}`;
  }
  return audience;
}

const NOTICE_TABS = [
  { value: "events", label: "Events" },
  { value: "announcements", label: "Announcements" },
  { value: "news", label: "News" },
] as const;

type NoticeTab = (typeof NOTICE_TABS)[number]["value"];

function noticeGroup(notices: OverviewNotices, tab: NoticeTab) {
  return tab === "events"
    ? notices.events
    : tab === "announcements"
      ? notices.announcements
      : notices.news;
}

/**
 * A compact Notice Board preview. All three categories arrive with the page, so
 * switching pills is instant and never makes the dashboard taller.
 */
function NoticeBoardCard({ notices }: { readonly notices: OverviewNotices }) {
  const [tab, setTab] = useState<NoticeTab>("events");
  const group = noticeGroup(notices, tab);
  const label =
    NOTICE_TABS.find((item) => item.value === tab)?.label ?? "Events";
  const remaining = Math.max(group.total - group.items.length, 0);
  const createLabel =
    tab === "news"
      ? "a news item"
      : tab === "announcements"
        ? "an announcement"
        : "an event";

  return (
    <Card className="feature-card">
      <CardHeader title="Notice Board" />
      <CardBody className="feature-card__body">
        <div
          className="notice-preview-tabs"
          role="group"
          aria-label="Notice Board category"
        >
          {NOTICE_TABS.map((item) => (
            <button
              key={item.value}
              type="button"
              className="notice-preview-tab"
              aria-pressed={tab === item.value}
              onClick={() => setTab(item.value)}
            >
              {item.label}
              <span className="notice-preview-tab__count">
                {noticeGroup(notices, item.value).total}
              </span>
            </button>
          ))}
        </div>

        {group.items.length === 0 ? (
          <div className="feature-empty">
            <p className="muted">No {label.toLowerCase()} published yet.</p>
            <Link
              href={`/dashboard/notice-board?tab=${tab}`}
              className="feature-card__link"
            >
              Create {createLabel}
            </Link>
          </div>
        ) : (
          <ul className="notice-preview">
            {group.items.map((notice) => (
              <li key={notice.id} className="notice-preview__row">
                <span className="notice-preview__date">
                  {shortDate(
                    notice.category === "event"
                      ? notice.startsOn
                      : notice.publishedOn,
                  )}
                </span>
                <div className="notice-preview__main" title={notice.title}>
                  <span className="notice-preview__title">{notice.title}</span>
                  <span className="notice-preview__meta">
                    {noticeMeta(notice)}
                  </span>
                </div>
                {notice.priority !== "normal" ? (
                  <Badge
                    variant={
                      notice.priority === "urgent" ? "danger" : "warning"
                    }
                  >
                    {PRIORITY_LABELS[notice.priority]}
                  </Badge>
                ) : null}
              </li>
            ))}
          </ul>
        )}

        {group.items.length > 0 ? (
          <Link
            href={`/dashboard/notice-board?tab=${tab}`}
            className="feature-card__link"
          >
            View all {label.toLowerCase()}
            {remaining > 0 ? ` (+${remaining} more)` : ""}
          </Link>
        ) : null}
      </CardBody>
    </Card>
  );
}

function PlacementDonut({
  activeInClass,
  unplaced,
  inactive,
}: {
  readonly activeInClass: number;
  readonly unplaced: number;
  readonly inactive: number;
}) {
  const total = activeInClass + unplaced + inactive;
  const segments = [
    { key: "placed", value: activeInClass, color: "var(--success)" },
    { key: "unplaced", value: unplaced, color: "var(--warning)" },
    { key: "inactive", value: inactive, color: "var(--border-strong)" },
  ];
  let consumed = 0;

  return (
    <div className="status-chart">
      <div className="status-chart__donut">
        <svg
          viewBox="0 0 100 100"
          role="img"
          aria-label={`${total} students: ${activeInClass} active in a class, ${unplaced} active without a class, ${inactive} inactive.`}
        >
          <circle
            cx="50"
            cy="50"
            r="40"
            fill="none"
            stroke="var(--surface-muted)"
            strokeWidth="14"
          />
          {total > 0
            ? segments.map((segment) => {
                const length = (segment.value / total) * 100;
                const dashOffset = -consumed;
                consumed += length;
                if (length === 0) return null;
                return (
                  <circle
                    key={segment.key}
                    cx="50"
                    cy="50"
                    r="40"
                    fill="none"
                    stroke={segment.color}
                    strokeWidth="14"
                    pathLength={100}
                    strokeDasharray={`${length} ${100 - length}`}
                    strokeDashoffset={dashOffset}
                    transform="rotate(-90 50 50)"
                  />
                );
              })
            : null}
        </svg>
        <div className="status-chart__center" aria-hidden="true">
          <span className="status-chart__total">{total}</span>
          <span className="status-chart__unit">students</span>
        </div>
      </div>

      <ul className="status-chart__legend">
        <li>
          <span
            className="status-chart__dot status-chart__dot--success"
            aria-hidden="true"
          />
          <span>Active in a class</span>
          <strong>{activeInClass}</strong>
        </li>
        <li>
          <span
            className="status-chart__dot status-chart__dot--warning"
            aria-hidden="true"
          />
          <span>Active, no class</span>
          <strong>{unplaced}</strong>
        </li>
        <li>
          <span
            className="status-chart__dot status-chart__dot--muted"
            aria-hidden="true"
          />
          <span>Inactive</span>
          <strong>{inactive}</strong>
        </li>
      </ul>
    </div>
  );
}

function ExaminationsCard({
  exams,
}: {
  readonly exams: readonly OverviewExam[];
}) {
  const next = exams[0] ?? null;
  const remaining = Math.max(exams.length - 1, 0);

  return (
    <Card className="feature-card">
      <CardHeader title="Upcoming examinations" />
      <CardBody className="feature-card__body">
        {next ? (
          <div className="feature-spotlight">
            <p className="feature-spotlight__title">{next.name}</p>
            <p className="feature-spotlight__meta">
              {rangeLabel(next.startsOn, next.endsOn)}
            </p>
            <div className="cluster cluster--tight">
              <Badge
                variant={next.status === "PUBLISHED" ? "success" : "warning"}
              >
                {EXAM_STATUS_LABELS[next.status] ?? next.status}
              </Badge>
              {remaining > 0 ? (
                <span className="muted">{remaining} more scheduled</span>
              ) : null}
            </div>
          </div>
        ) : (
          <p className="muted">No upcoming examinations.</p>
        )}
        <Link
          href="/dashboard/academics?tab=exams"
          className="feature-card__link"
        >
          Open examinations
        </Link>
      </CardBody>
    </Card>
  );
}

function AttendanceCard({
  attendance,
}: {
  readonly attendance: DashboardOverview["attendance"];
}) {
  const { classesTaken, totalClasses } = attendance;
  const percent =
    totalClasses === 0 ? 0 : Math.round((classesTaken / totalClasses) * 100);

  return (
    <Card className="feature-card">
      <CardHeader title="Today's attendance" />
      <CardBody className="feature-card__body">
        {totalClasses === 0 ? (
          <p className="muted">No active classes yet.</p>
        ) : (
          <div className="feature-spotlight">
            <p className="feature-figure">
              <strong>{classesTaken}</strong>
              <span> / {totalClasses}</span>
            </p>
            <p className="feature-spotlight__meta">
              classes have taken a register today
            </p>
            <progress
              className="feature-progress"
              value={classesTaken}
              max={totalClasses}
              aria-label="Classes with a register taken today"
            >
              {percent}%
            </progress>
            <p className="muted">{percent}% complete</p>
          </div>
        )}
        <Link href="/dashboard/attendance" className="feature-card__link">
          Open attendance
        </Link>
      </CardBody>
    </Card>
  );
}

export function DashboardClient({
  schoolName,
  metrics,
  overview,
}: {
  readonly schoolName: string | null;
  readonly metrics: DashboardMetrics;
  readonly overview: DashboardOverview;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const active = (href: string) =>
    href === "/dashboard"
      ? pathname === "/dashboard"
      : pathname === href || pathname.startsWith(href + "/");

  const greeting = schoolName
    ? `Welcome back, ${schoolName}${
        metrics.activeTerm ? ` — ${metrics.activeTerm}` : ""
      }`
    : "Welcome back";

  return (
    <div className="dashboard-shell stack">
      <PageHeader
        title={greeting}
        description="High-level metrics for your school."
      />

      {/* Assessment and grading setup prompt. */}
      {schoolName && !overview.gradingConfigured && (
        <div className="setup-banner">
          <div className="setup-banner__copy">
            <p className="setup-banner__title">Set up your grading framework</p>
            <p className="setup-banner__text">
              Choose the Ghana Education Service (GES) standard so teachers can
              record results consistently. This prompt clears after you choose.
            </p>
          </div>
          <Button
            type="button"
            onClick={() => router.push("/dashboard/school#assessment-grading")}
          >
            Configure Grading System
          </Button>
        </div>
      )}

      {/* Metrics */}
      <StatGrid>
        <StatCard
          label="Total students"
          value={metrics.totalStudents}
          hint="learners"
          href="/dashboard/learners"
        />
        <StatCard
          label="Total teachers"
          value={metrics.totalTeachers}
          hint="staff"
          href="/dashboard/staff"
        />
        <StatCard
          label="Total classes"
          value={metrics.totalClasses}
          href="/dashboard/classes"
        />
        <StatCard
          label="Active term"
          value={metrics.activeTerm ?? "Not set"}
          hint={
            metrics.activeTerm
              ? (metrics.activeTermYear ?? undefined)
              : "Add or activate one in Academics"
          }
          href="/dashboard/academics#add-term"
          compactValue
        />
      </StatGrid>

      {/* School overview */}
      {overview.incomplete ? (
        <Alert variant="error" role={null}>
          Some school overview figures could not be loaded. Refresh the page to
          try again.
        </Alert>
      ) : null}

      <div className="dashboard-grid dashboard-grid--features">
        <NoticeBoardCard notices={overview.notices} />
        <ExaminationsCard exams={overview.upcomingExams} />
        <AttendanceCard attendance={overview.attendance} />
      </div>

      <div className="dashboard-grid dashboard-grid--summary">
        <div className="summary-stack">
          <Card>
            <CardHeader title="Student profile" />
            <CardBody>
              <ul className="record-list">
                <li className="record record--compact">
                  <div className="record__main">
                    <span className="record__title">Male students</span>
                  </div>
                  <div className="record__actions">
                    <Badge variant="info">{overview.maleLearners}</Badge>
                  </div>
                </li>
                <li className="record record--compact">
                  <div className="record__main">
                    <span className="record__title">Female students</span>
                  </div>
                  <div className="record__actions">
                    <Badge variant="info">{overview.femaleLearners}</Badge>
                  </div>
                </li>
                <li className="record record--compact">
                  <div className="record__main">
                    <span className="record__title">Other</span>
                  </div>
                  <div className="record__actions">
                    <Badge variant="neutral">{overview.otherLearners}</Badge>
                  </div>
                </li>
              </ul>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Enrolment status" />
            <CardBody>
              <PlacementDonut
                activeInClass={Math.max(
                  overview.activeLearners - overview.unplacedLearners,
                  0,
                )}
                unplaced={overview.unplacedLearners}
                inactive={overview.inactiveLearners}
              />
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Quick actions" />
            <CardBody>
              <div className="quick-actions">
                <Link
                  href="/dashboard/learners"
                  className="quick-action"
                  aria-current={
                    active("/dashboard/learners") ? "page" : undefined
                  }
                >
                  <GraduationCap className="quick-action__icon" />
                  <span className="quick-action__label">Add student</span>
                </Link>
                <Link
                  href="/dashboard/classes"
                  className="quick-action"
                  aria-current={
                    active("/dashboard/classes") ? "page" : undefined
                  }
                >
                  <BookOpen className="quick-action__icon" />
                  <span className="quick-action__label">Create class</span>
                </Link>
                <Link
                  href="/dashboard/staff"
                  className="quick-action"
                  aria-current={active("/dashboard/staff") ? "page" : undefined}
                >
                  <Users className="quick-action__icon" />
                  <span className="quick-action__label">Invite teacher</span>
                </Link>
                <div className="quick-action quick-action--static">
                  <Activity className="quick-action__icon" aria-hidden="true" />
                  <span className="quick-action__text">
                    <span className="quick-action__label">Recent activity</span>
                    <span className="quick-action__meta">
                      {metrics.recentActivityCount} important change
                      {metrics.recentActivityCount === 1 ? "" : "s"} in the last
                      7 days
                    </span>
                  </span>
                </div>
              </div>
            </CardBody>
          </Card>
        </div>

        <Card>
          <CardHeader title="Enrolment by class" />
          <CardBody>
            {overview.enrolmentByClass.length === 0 ? (
              <p className="muted">No classes have been added yet.</p>
            ) : (
              <ul className="record-list">
                {overview.enrolmentByClass.map((klass) => (
                  <li key={klass.classId} className="record record--compact">
                    <div className="record__main">
                      <span className="record__title">{klass.className}</span>
                    </div>
                    <div className="record__actions">
                      <Badge variant="info">{klass.count}</Badge>
                    </div>
                  </li>
                ))}
                <li className="record record--compact record--total">
                  <div className="record__main">
                    <span className="record__title">Total placed</span>
                  </div>
                  <div className="record__actions">
                    <Badge variant="neutral">
                      {overview.enrolmentByClass.reduce(
                        (sum, klass) => sum + klass.count,
                        0,
                      )}
                    </Badge>
                  </div>
                </li>
              </ul>
            )}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
