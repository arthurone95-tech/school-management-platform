"use client";

import Link from "next/link";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  BarChart3,
  BookOpen,
  CalendarCheck,
  CalendarDays,
  CalendarRange,
  ChevronUp,
  ClipboardList,
  GraduationCap,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  ShieldCheck,
  Upload,
  User,
  Users,
  Wallet,
  X,
} from "lucide-react";

import { Button } from "@/components/ui/button";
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
  readonly enableAttendance?: boolean;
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
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [collapsed, setCollapsed] = useState(() => {
    if (typeof window === "undefined") return false;
    const stored = window.localStorage.getItem("sidebar-collapsed") === "1";
    document.body.classList.toggle("sidebar-collapsed", stored);
    return stored;
  });
  const [mobileOpen, setMobileOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [accountName, setAccountName] = useState<string | null>(null);
  const [accountImage, setAccountImage] = useState<string | null>(null);
  const accountButtonRef = useRef<HTMLButtonElement>(null);
  const accountMenuRef = useRef<HTMLDivElement>(null);
  const [accountMenuStyle, setAccountMenuStyle] = useState<React.CSSProperties>({});

  useEffect(() => {
    let cancelled = false;
    fetch("/api/staff/account", { headers: { Accept: "application/json" } })
      .then((response) => response.json())
      .then((data: { ok?: boolean; member?: { firstName?: string | null; lastName?: string | null; email?: string | null; profileImageUrl?: string | null } }) => {
        if (cancelled || !data?.ok || !data.member) return;
        const name = [data.member.firstName, data.member.lastName]
          .filter(Boolean)
          .join(" ")
          .trim();
        setAccountName(name || data.member.email || props.email || null);
        setAccountImage(data.member.profileImageUrl ?? null);
      })
      .catch(() => {
        // Keep the email-derived fallback.
      });
    return () => {
      cancelled = true;
    };
  }, [props.email]);

  useEffect(() => {
    if (!accountOpen) return;
    function handlePointerDown(event: MouseEvent) {
      if (
        !accountButtonRef.current?.contains(event.target as Node) &&
        !accountMenuRef.current?.contains(event.target as Node)
      ) {
        setAccountOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setAccountOpen(false);
    }
    const rect = accountButtonRef.current?.getBoundingClientRect();
    if (rect) {
      setAccountMenuStyle({
        position: "fixed",
        left: rect.left,
        bottom: window.innerHeight - rect.top + 8,
        width: Math.max(rect.width, 240),
        zIndex: 1000,
      });
    }
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [accountOpen]);

  function toggleCollapsed() {
    setCollapsed((value) => {
      const next = !value;
      window.localStorage.setItem("sidebar-collapsed", next ? "1" : "0");
      document.body.classList.toggle("sidebar-collapsed", next);
      return next;
    });
  }

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await fetch("/api/staff/sign-out", { method: "POST" });
    } catch {
      // best effort
    }
    router.replace("/sign-in");
    router.refresh();
  }

  const showAttendance =
    props.canViewAttendance &&
    props.role !== "school_administrator" &&
    (props.enableAttendance ?? true);

  const items: NavItem[] = [
    { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard, show: true },
    { href: "/dashboard/learners", label: "Students", icon: GraduationCap, show: props.canViewStudents },
    { href: "/dashboard/classes", label: "Classes", icon: BookOpen, show: props.canManageClasses },
    { href: "/dashboard/staff", label: "Staff", icon: Users, show: props.canManageMembers },
    { href: "/dashboard/attendance", label: "Attendance", icon: CalendarCheck, show: showAttendance },
    { href: "/dashboard/results", label: "Results", icon: BarChart3, show: props.canViewResults },
    { href: "/dashboard/history", label: "History", icon: History, show: props.canReadAudit },
    { href: "/dashboard/academics", label: "Academics", icon: CalendarDays, show: props.canViewAcademics },
    {
      href: "/dashboard/academics?tab=exams",
      label: "Examinations",
      icon: ClipboardList,
      show: props.canViewAcademics,
      activeQuery: "exams",
    },
    {
      href: "/dashboard/notice-board",
      label: "Notice Board",
      icon: CalendarRange,
      show: props.canViewNotices || props.canManageNotices,
    },
    { href: "/dashboard/data", label: "Import / export", icon: Upload, show: props.canViewData },
    { href: "/dashboard/school", label: "Settings", icon: Settings, show: props.canViewSettings },
    { href: "/dashboard/account", label: "Account", icon: User, show: true },
  ];

  // Modules that are designed but not built yet. They are listed so the
  // navigation reflects the full product, but they are not clickable.
  const comingSoon: ReadonlyArray<{
    readonly label: string;
    readonly icon: React.ComponentType<{ className?: string }>;
  }> = [
    { label: "Security", icon: ShieldCheck },
  ];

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
              <span className="brand__name">{props.schoolName ?? "Your school"}</span>
              <span className="brand__context">
                {roleLabel(props.role)}
                {props.email ? ` · ${props.email}` : ""}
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
                  : pathname === itemPath || pathname.startsWith(itemPath + "/");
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
        </nav>
        <div className="sidebar__soon">
          {collapsed ? (
            <hr className="sidebar__divider" />
          ) : (
            <p className="sidebar__section-label">Coming soon</p>
          )}
          {comingSoon.map((item) => {
            const Icon = item.icon;
            return (
              <span
                key={item.label}
                className="sidebar__link sidebar__link--soon"
                aria-disabled="true"
                title={collapsed ? `${item.label} (coming soon)` : undefined}
              >
                <Icon className="sidebar__icon" />
                {collapsed ? (
                  <span className="sidebar__tooltip" role="tooltip">
                    {item.label} (coming soon)
                  </span>
                ) : (
                  <>
                    <span className="sidebar__label">{item.label}</span>
                    <span className="badge badge--neutral sidebar__soon-badge">
                      Soon
                    </span>
                  </>
                )}
              </span>
            );
          })}
        </div>
        <div className="sidebar__footer">
          <button
            ref={accountButtonRef}
            type="button"
            className="sidebar__account-button"
            onClick={() => setAccountOpen((value) => !value)}
            aria-haspopup="menu"
            aria-expanded={accountOpen}
            title={collapsed ? (accountName ?? props.email ?? "Account") : undefined}
          >
            {accountImage ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={accountImage}
                alt=""
                className="sidebar__account-avatar sidebar__account-avatar--image"
              />
            ) : (
              <span className="sidebar__account-avatar" aria-hidden="true">
                {(accountName ?? props.email ?? "?").charAt(0).toUpperCase()}
              </span>
            )}
            {!collapsed ? (
              <span className="sidebar__account-text">
                <span className="sidebar__account-name">
                  {accountName ?? props.email ?? "Account"}
                </span>
                <span className="sidebar__account-role">
                  {roleLabel(props.role)}
                </span>
              </span>
            ) : null}
            <ChevronUp className="sidebar__account-caret" />
          </button>
        </div>
        {accountOpen ? (
          <div
            ref={accountMenuRef}
            className="sidebar__account-menu"
            style={accountMenuStyle}
            role="menu"
          >
            <div className="sidebar__account-menu-header">
              {accountImage ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={accountImage}
                  alt=""
                  className="sidebar__account-avatar sidebar__account-avatar--image"
                />
              ) : (
                <span className="sidebar__account-avatar" aria-hidden="true">
                  {(accountName ?? props.email ?? "?").charAt(0).toUpperCase()}
                </span>
              )}
              <div className="sidebar__account-menu-identity">
                <span className="sidebar__account-menu-name">
                  {accountName ?? props.email ?? "Account"}
                </span>
                <span className="sidebar__account-menu-email">
                  {props.email || accountName || ""}
                </span>
              </div>
            </div>
            <div className="sidebar__account-menu-divider" />
            <Link
              href="/dashboard/account"
              className="sidebar__account-menu-item"
              role="menuitem"
              onClick={() => setAccountOpen(false)}
            >
              <User className="sidebar__account-menu-icon" />
              Account
            </Link>
            {props.canViewSettings ? (
              <Link
                href="/dashboard/school"
                className="sidebar__account-menu-item"
                role="menuitem"
                onClick={() => setAccountOpen(false)}
              >
                <Settings className="sidebar__account-menu-icon" />
                Settings
              </Link>
            ) : null}
            <div className="sidebar__account-menu-divider" />
            <button
              type="button"
              className="sidebar__account-menu-item sidebar__account-menu-item--danger"
              role="menuitem"
              onClick={() => {
                setAccountOpen(false);
                void handleSignOut();
              }}
              disabled={signingOut}
            >
              <LogOut className="sidebar__account-menu-icon" />
              {signingOut ? "Signing out…" : "Sign out"}
            </button>
          </div>
        ) : null}
      </aside>
    </>
  );
}