"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BookOpen, ClipboardList, Menu, User, X } from "lucide-react";
import { useState, type ReactNode } from "react";

/**
 * Minimal student-portal shell. Authentication pages keep their own centred
 * layout; signed-in portal pages share one navigation entry for the Notice
 * Board alongside the learner's home and account.
 */
export function PortalShell({ children }: { readonly children: ReactNode }) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const isAuthPage =
    pathname === "/portal/sign-in" || pathname === "/portal/activate";

  if (isAuthPage) {
    return <>{children}</>;
  }

  const links = [
    { href: "/portal/home", label: "Home", icon: BookOpen },
    { href: "/portal/notice-board", label: "Notice Board", icon: ClipboardList },
    { href: "/portal/account", label: "My account", icon: User },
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
        className={`sidebar portal-sidebar${mobileOpen ? " sidebar--open" : ""}`}
        aria-label="Student navigation"
      >
        <div className="sidebar__top">
          <span className="brand__name">Student portal</span>
        </div>
        <nav className="sidebar__nav">
          {links.map(({ href, label, icon: Icon }) => {
            const active = pathname === href || pathname.startsWith(`${href}/`);
            return (
              <Link
                key={href}
                href={href}
                className={`sidebar__link${active ? " sidebar__link--active" : ""}`}
                onClick={() => setMobileOpen(false)}
              >
                <Icon className="sidebar__icon" />
                <span className="sidebar__label">{label}</span>
              </Link>
            );
          })}
        </nav>
      </aside>
      <div className="app-main">{children}</div>
    </div>
  );
}
