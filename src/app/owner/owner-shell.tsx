"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Building2,
  LayoutDashboard,
  Menu,
  PlusCircle,
  ReceiptText,
  X,
} from "lucide-react";

import { SidebarAccount } from "@/components/sidebar-account";
import "@/app/owner/owner.css";

const NAV = [
  { href: "/owner", label: "Overview", icon: LayoutDashboard, exact: true },
  { href: "/owner/schools", label: "Schools", icon: Building2, exact: false },
  { href: "/owner/schools/new", label: "Create school", icon: PlusCircle, exact: true },
  { href: "/owner/licences", label: "Licence history", icon: ReceiptText, exact: false },
] as const;

function matches(pathname: string, href: string, exact: boolean): boolean {
  if (exact) return pathname === href;
  return pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * Owner-console shell: the same sidebar vocabulary as the staff dashboard, but
 * with platform-level navigation. It is rendered only after OwnerGate has
 * verified the owner session.
 */
export function OwnerShell({
  email,
  children,
}: {
  readonly email: string;
  readonly children: ReactNode;
}) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  // Highlight only the most specific matching entry (Schools vs Create school).
  const activeHref = NAV.filter((item) => matches(pathname, item.href, item.exact))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;

  return (
    <div className="app-shell">
      <button
        type="button"
        className="sidebar-mobile-toggle"
        onClick={() => setMobileOpen((value) => !value)}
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
        className={`sidebar owner-sidebar${mobileOpen ? " sidebar--open" : ""}`}
        aria-label="Owner navigation"
      >
        <div className="sidebar__top">
          <div className="sidebar__brand">
            <span className="owner-sidebar__eyebrow">Platform</span>
            <span className="brand__name">Owner console</span>
          </div>
        </div>
        <nav className="sidebar__nav">
          {NAV.map((item) => {
            const Icon = item.icon;
            const active = item.href === activeHref;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`sidebar__link${active ? " sidebar__link--active" : ""}`}
                aria-current={active ? "page" : undefined}
                onClick={() => setMobileOpen(false)}
              >
                <Icon className="sidebar__icon" />
                <span className="sidebar__label">{item.label}</span>
              </Link>
            );
          })}
        </nav>
        <div className="sidebar__footer">
          <SidebarAccount
            name="Platform owner"
            email={email}
            roleLabel="Platform owner"
            accountHref="/owner"
            signOutHref="/api/staff/sign-out"
            signInHref="/sign-in"
          />
        </div>
      </aside>

      <div className="app-main owner-main">{children}</div>
    </div>
  );
}
