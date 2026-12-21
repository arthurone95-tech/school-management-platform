"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import {
  BarChart3,
  BookOpen,
  CalendarCheck,
  CircleHelp,
  CalendarDays,
  CalendarRange,
  ClipboardList,
  CreditCard,
  FileText,
  GraduationCap,
  History,
  LayoutDashboard,
  Mail,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  ShieldCheck,
  Upload,
  Users,
  X,
} from "lucide-react";

import { SidebarAccount } from "@/components/sidebar-account";
import { roleLabel } from "@/lib/staff/roles";

export interface SidebarProps {
  readonly schoolName: string | null;
  readonly role: string;
  readonly email: string;
  readonly canManageMembers: boolean;
  readonly canViewStudents: boolean;
  readonly canManageClasses: boolean;
  readonly canViewSettings: boolean;
  readonly canViewAttendance: boolean;
  readonly canViewResults: boolean;
  readonly canViewData: boolean;
  readonly canViewAcademics: boolean;
  readonly canViewNotices: boolean;
  readonly canManageNotices: boolean;
  readonly canReadAudit: boolean;
}

interface NavItem {
  readonly href: string;
  readonly label: string;
  readonly icon: React.ComponentType<{ className?: string }>;
  readonly show: boolean;
  /** Query value that identifies this shortcut on a shared path. */
  readonly activeQuery?: string;
}

export function Sidebar(props: SidebarProps) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [collapsed, setCollapsed] = useState(() => {
    if (typeof window === "undefined") return false;
    const stored = window.localStorage.getItem("sidebar-collapsed") === "1";
    document.body.classList.toggle("sidebar-collapsed", stored);
    return stored;
  });
  const [mobileOpen, setMobileOpen] = useState(false);
  const [accountName, setAccountName] = useState<string | null>(null);
  const [accountImage, setAccountImage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/staff/account", { headers: { Accept: "application/json" } })
      .then((response) => response.json())
      .then(
        (data: {
          ok?: boolean;
          member?: {
            firstName?: string | null;
            lastName?: string | null;
            email?: string | null;
            profileImageUrl?: string | null;
          };
        }) => {
          if (cancelled || !data?.ok || !data.member) return;
          const name = [data.member.firstName, data.member.lastName]
            .filter(Boolean)
            .join(" ")
            .trim();
          setAccountName(name || null);
          setAccountImage(data.member.profileImageUrl ?? null);
        },
      )
      .catch(() => {
        // Keep the email-derived fallback.
      });
    return () => {
      cancelled = true;
    };
  }, [props.email]);

  function toggleCollapsed() {
    setCollapsed((value) => {
      const next = !value;
      window.localStorage.setItem("sidebar-collapsed", next ? "1" : "0");
      document.body.classList.toggle("sidebar-collapsed", next);
      return next;
    });
  }

  // Teachers do their attendance on /dashboard/attendance, so the tab is always
  // visible for them, independent of the context flags. This only controls
  // navigation; the attendance page, APIs and RLS still enforce who may read or
  // record registers.
  const showAttendance =
    props.role === "teacher" ||
    (props.canViewAttendance && props.role !== "school_administrator");

  const items: NavItem[] = [
    {
      href: "/dashboard",
      label: "Dashboard",
      icon: LayoutDashboard,
      show: true,
    },
    {
      href: "/dashboard/learners",
      label: "Students",
      icon: GraduationCap,
      show: props.canViewStudents,
    },
    {
      href: "/dashboard/classes",
      label: "Classes",
      icon: BookOpen,
      show: props.canManageClasses,
    },
    {
      href: "/dashboard/staff",
      label: "Staff",
      icon: Users,
      show: props.canManageMembers,
    },
    {
      href: "/dashboard/attendance",
      label: "Attendance",
      icon: CalendarCheck,
      show: showAttendance,
    },
    {
      href: "/dashboard/results",
      label: "Results",
      icon: BarChart3,
      show: props.canViewResults,
    },
    {
      href: "/dashboard/history",
      label: "History",
      icon: History,
      show: props.canReadAudit,
    },
    {
      href: "/dashboard/academics",
      label: "Academics",
      icon: CalendarDays,
      show: props.canViewAcademics,
    },
    {
      href: "/dashboard/notice-board",
      label: "Notice Board",
      icon: CalendarRange,
      show: props.canViewNotices || props.canManageNotices,
    },
    {
      href: "/dashboard/data",
      label: "Import / export",
      icon: Upload,
      show: props.canViewData,
    },
    {
      href: "/dashboard/school",
      label: "Settings",
      icon: Settings,
      show: props.canViewSettings,
    },
    {
      href: "/dashboard/scheme",
      label: "Scheme",
      icon: BookOpen,
      // Scheme of Work is teacher-only; the page itself redirects every other
      // role to the dashboard.
      show: props.role === "teacher",
    },
    {
      // Administrators and owners only: teachers do not need licence details.
      href: "/dashboard/plan",
      label: "Plan & usage",
      icon: CreditCard,
      show: props.role !== "teacher",
    },
    {
      href: "/dashboard/privacy",
      label: "Privacy & Terms",
      icon: ShieldCheck,
      show: true,
    },
    {
      href: "/terms",
      label: "Terms of use",
      icon: FileText,
      show: true,
    },
    {
      // Inside the dashboard so the sidebar stays visible while reading it.
      href: "/dashboard/contact",
      label: "Contact us",
      icon: Mail,
      show: props.role !== "teacher",
    },
    // Administrator-only reporting (D-048)
    {
      href: "/dashboard/report-issue",
      label: "Help & Support",
      icon: CircleHelp,
      show: props.role === "school_administrator",
    },
  ];

  // Teacher-only modules that are planned but not built yet. They are listed
  // as empty, non-clickable entries so the sidebar reflects the roadmap.
  const teacherPlaceholders: ReadonlyArray<{
    readonly label: string;
    readonly icon: React.ComponentType<{ className?: string }>;
  }> = [{ label: "Lesson Plan", icon: ClipboardList }];

  return (
    <>
      <button
        type="button"
        className="sidebar-mobile-toggle"
        onClick={() => setMobileOpen((v) => !v)}
        aria-label="Toggle navigation"
        aria-expanded={mobileOpen}
      >
        {mobileOpen ? (
          <X className="sidebar-mobile-toggle__icon" />
        ) : (
          <Menu className="sidebar-mobile-toggle__icon" />
        )}
      </button>
      {mobileOpen ? (
        <button
          type="button"
          className="sidebar-backdrop"
          aria-label="Close navigation"
          onClick={() => setMobileOpen(false)}
        />
      ) : null}
      <aside
        className={`sidebar${collapsed ? " sidebar--collapsed" : ""}${
          mobileOpen ? " sidebar--open" : ""
        }`}
        aria-label="Primary navigation"
      >
        <div className="sidebar__top">
          <button
            type="button"
            className="sidebar__toggle"
            onClick={toggleCollapsed}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? (
              <PanelLeftOpen className="sidebar__icon" />
            ) : (
              <PanelLeftClose className="sidebar__icon" />
            )}
          </button>
          {!collapsed ? (
            <div className="sidebar__brand">
              <span className="brand__name">
                {props.schoolName ?? "Your school"}
              </span>
            </div>
          ) : null}
        </div>
        <nav className="sidebar__nav">
          {items
            .filter((item) => item.show)
            .map((item) => {
              // Links with a query string are shortcuts into another page.
              // Match the path first, then use the query to distinguish the
              // shortcut from the base page it opens.
              const itemPath = item.href.split("?")[0];
              const pathActive =
                itemPath === "/dashboard"
                  ? pathname === itemPath
                  : pathname === itemPath ||
                    pathname.startsWith(itemPath + "/");
              const currentQuery = searchParams.get("tab");
              const siblingQueries = items
                .filter((other) => other.href.split("?")[0] === itemPath)
                .map((other) => other.activeQuery)
                .filter((value): value is string => Boolean(value));
              const queryActive = item.activeQuery
                ? currentQuery === item.activeQuery
                : !(currentQuery && siblingQueries.includes(currentQuery));
              const active = pathActive && queryActive;
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`sidebar__link${active ? " sidebar__link--active" : ""}`}
                  title={collapsed ? item.label : undefined}
                  onClick={() => setMobileOpen(false)}
                >
                  <Icon className="sidebar__icon" />
                  {!collapsed ? (
                    <span className="sidebar__label">{item.label}</span>
                  ) : (
                    <span className="sidebar__tooltip" role="tooltip">
                      {item.label}
                    </span>
                  )}
                </Link>
              );
            })}
          {props.role === "teacher" ? (
            <>
              {teacherPlaceholders.map((item) => {
                const Icon = item.icon;
                return (
                  <span
                    key={item.label}
                    className="sidebar__link sidebar__link--soon"
                    aria-disabled="true"
                  >
                    <Icon className="sidebar__icon" />
                    {collapsed ? (
                      <span className="sidebar__tooltip" role="tooltip">
                        {item.label}
                      </span>
                    ) : (
                      <span className="sidebar__label">{item.label}</span>
                    )}
                  </span>
                );
              })}
            </>
          ) : null}
        </nav>
        <div className="sidebar__footer">
          <SidebarAccount
            name={accountName ?? "Account"}
            email={props.email}
            roleLabel={roleLabel(props.role)}
            avatarUrl={accountImage}
            collapsed={collapsed}
            accountHref="/dashboard/account"
            settingsHref={props.canViewSettings ? "/dashboard/school" : null}
            signOutHref="/api/staff/sign-out"
            signInHref="/sign-in"
          />
        </div>
      </aside>
    </>
  );
}
