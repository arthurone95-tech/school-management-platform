"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BookOpen, CalendarDays, ClipboardList, FileText, Menu, X } from "lucide-react";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";

import { SidebarAccount } from "@/components/sidebar-account";

interface PortalAccountSummary {
  readonly name: string;
  readonly email: string;
}

const emptySubscribe = () => () => {};

/**
 * Student-portal shell. Authentication pages keep their own centred layout;
 * signed-in portal pages share navigation for home, the Notice Board, and
 * results, plus the common account footer.
 */
export function PortalShell({ children }: { readonly children: ReactNode }) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [account, setAccount] = useState<PortalAccountSummary | null>(null);
  const mounted = useSyncExternalStore(emptySubscribe, () => true, () => false);
  const isAuthPage =
    pathname === "/portal/sign-in" || pathname === "/portal/activate";

  useEffect(() => {
    if (isAuthPage) return;
    let cancelled = false;
    fetch("/api/portal/account", { headers: { Accept: "application/json" } })
      .then((response) => response.json())
      .then(
        (data: {
          ok?: boolean;
          learner?: {
            firstName?: string;
            lastName?: string;
            username?: string;
          };
        }) => {
          if (cancelled || !data?.ok || !data.learner) return;
          const name = [data.learner.firstName, data.learner.lastName]
            .filter(Boolean)
            .join(" ")
            .trim();
          setAccount({
            name,
            email: data.learner.username ?? "",
          });
        },
      )
      .catch(() => {
        // Keep the generic label when the account cannot be loaded.
      });
    return () => {
      cancelled = true;
    };
  }, [isAuthPage]);

  if (isAuthPage) {
    return <>{children}</>;
  }

  const links = [
    { href: "/portal/home", label: "Home", icon: BookOpen },
    { href: "/portal/notice-board", label: "Notice Board", icon: ClipboardList },
    { href: "/portal/results", label: "Results", icon: FileText },
    { href: "/portal/timetable", label: "Timetable", icon: CalendarDays },
  ] as const;

  return (
    <div className="app-shell portal-shell">
      <button
        type="button"
        className="sidebar-mobile-toggle"
        aria-label="Toggle navigation"
        aria-expanded={mobileOpen}
        onClick={() => setMobileOpen((value) => !value)}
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
        onClick={(event) => {
          // Close the phone menu after any link or menu choice.
          if ((event.target as HTMLElement).closest("a, [role=menuitem]")) setMobileOpen(false);
        }}
        className={`sidebar portal-sidebar${mobileOpen ? " sidebar--open" : ""}`}
        aria-label="Student navigation"
      >
        <div className="sidebar__top">
          <span className="brand__name">Student portal</span>
        </div>
        <nav className="sidebar__nav">
          {links.map(({ href, label, icon: Icon }) => {
            const active = mounted && (pathname === href || pathname.startsWith(`${href}/`));
            return (
              <Link
                key={href}
                href={href}
                className={`sidebar__link${active ? " sidebar__link--active" : ""}`}
                onClick={() => setMobileOpen(false)}
                aria-current={active ? "page" : undefined}
              >
                <Icon className="sidebar__icon" />
                <span className="sidebar__label">{label}</span>
              </Link>
            );
          })}
        </nav>
        <div className="sidebar__footer">
          <SidebarAccount
            name={account?.name ?? "Student"}
            email={account?.email ?? ""}
            roleLabel="Student"
            accountHref="/portal/account"
            signOutHref="/api/staff/sign-out"
            signInHref="/portal/sign-in"
          />
        </div>
      </aside>
      <div className="app-main">
        <header className="mobile-topbar">Student portal</header>
        {children}
      </div>
    </div>
  );
}
