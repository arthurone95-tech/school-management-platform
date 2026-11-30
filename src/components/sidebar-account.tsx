"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ChevronUp,
  LogOut,
  Settings,
  User,
  type LucideIcon,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";

export interface SidebarAccountProps {
  readonly name: string;
  readonly email: string;
  readonly roleLabel: string;
  readonly avatarUrl?: string | null;
  readonly collapsed?: boolean;
  /** Account page link shown in the menu. */
  readonly accountHref: string;
  /** Optional school settings link; omitted when the user cannot view it. */
  readonly settingsHref?: string | null;
  /** Server endpoint that clears the current session. */
  readonly signOutHref: string;
  /** Destination after sign out. */
  readonly signInHref: string;
}

export interface MenuPosition {
  readonly left: number;
  readonly top: number;
  readonly width: number;
}

const VIEWPORT_GAP = 8;
const MIN_MENU_WIDTH = 240;

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/**
 * Anchor the menu to the trigger's viewport rectangle. Measuring the trigger
 * at open time (and again on scroll/resize) avoids inheriting the sidebar's
 * scroll position or mobile transform when the menu is portalled to the body.
 */
export function positionMenu(
  trigger: DOMRect,
  menuHeight: number,
  viewportWidth: number,
  viewportHeight: number,
): MenuPosition {
  const maxWidth = Math.max(1, viewportWidth - VIEWPORT_GAP * 2);
  const width = Math.min(Math.max(trigger.width, MIN_MENU_WIDTH), maxWidth);
  const left = clamp(
    trigger.left,
    VIEWPORT_GAP,
    Math.max(VIEWPORT_GAP, viewportWidth - width - VIEWPORT_GAP),
  );

  // Prefer opening above the footer button. Flip below it only when there is
  // not enough room above (for example on a short landscape viewport).
  const aboveTop = trigger.top - menuHeight - VIEWPORT_GAP;
  const top =
    aboveTop >= VIEWPORT_GAP
      ? aboveTop
      : clamp(
          trigger.bottom + VIEWPORT_GAP,
          VIEWPORT_GAP,
          Math.max(VIEWPORT_GAP, viewportHeight - menuHeight - VIEWPORT_GAP),
        );

  return { left, top, width };
}

interface MenuLinkProps {
  readonly href: string;
  readonly icon: LucideIcon;
  readonly label: string;
  readonly onSelect: () => void;
  readonly danger?: boolean;
}

function MenuLink({
  href,
  icon: Icon,
  label,
  onSelect,
  danger = false,
}: MenuLinkProps) {
  return (
    <Link
      href={href}
      className={`sidebar__account-menu-item${
        danger ? " sidebar__account-menu-item--danger" : ""
      }`}
      role="menuitem"
      onClick={onSelect}
    >
      <Icon className="sidebar__account-menu-icon" />
      {label}
    </Link>
  );
}

/**
 * Shared sidebar account footer and dropdown. The dropdown is rendered in a
 * body portal so its fixed positioning is always relative to the viewport,
 * including when the sidebar itself scrolls or is translated on mobile.
 */
export function SidebarAccount({
  name,
  email,
  roleLabel,
  avatarUrl,
  collapsed = false,
  accountHref,
  settingsHref,
  signOutHref,
  signInHref,
}: SidebarAccountProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [position, setPosition] = useState<MenuPosition | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const menuId = "sidebar-account-menu";
  const displayName = name || "Account";
  const initial = displayName.charAt(0).toUpperCase();
  // The display name falls back to the email address when no real name has
  // loaded yet, so only render the email in the menu when it differs from the
  // display name. This keeps the email visible exactly once.
  const menuEmail =
    email && displayName.trim().toLowerCase() !== email.trim().toLowerCase()
      ? email
      : null;

  const updatePosition = useCallback(() => {
    const trigger = buttonRef.current;
    if (!trigger) return;
    const triggerRect = trigger.getBoundingClientRect();
    const menuHeight = menuRef.current?.offsetHeight ?? 0;
    setPosition(
      positionMenu(
        triggerRect,
        menuHeight,
        window.innerWidth,
        window.innerHeight,
      ),
    );
  }, []);

  // Layout effect (not useEffect) measures and positions the menu before the
  // browser paints, so the first click never shows an unanchored menu.
  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
  }, [open, updatePosition, displayName, email, roleLabel, avatarUrl]);

  useEffect(() => {
    if (!open) return;

    function handlePointerDown(event: MouseEvent) {
      const target = event.target as Node;
      if (
        !buttonRef.current?.contains(target) &&
        !menuRef.current?.contains(target)
      ) {
        setOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    // Capture scrolls from the sidebar's own scroll container as well.
    window.addEventListener("scroll", updatePosition, true);
    window.addEventListener("resize", updatePosition);

    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("scroll", updatePosition, true);
      window.removeEventListener("resize", updatePosition);
    };
  }, [open, updatePosition]);

  useEffect(() => {
    function handleNavigation() {
      setOpen(false);
    }
    window.addEventListener("popstate", handleNavigation);
    return () => window.removeEventListener("popstate", handleNavigation);
  }, []);

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await fetch(signOutHref, { method: "POST" });
    } catch {
      // Clear the client session even if the server call cannot be reached.
    }
    router.replace(signInHref);
    router.refresh();
  }

  const avatar = avatarUrl ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={avatarUrl}
      alt=""
      className="sidebar__account-avatar sidebar__account-avatar--image"
    />
  ) : (
    <span className="sidebar__account-avatar" aria-hidden="true">
      {initial}
    </span>
  );

  const menu =
    open && typeof document !== "undefined"
      ? createPortal(
          <div
            ref={menuRef}
            className="sidebar__account-menu"
            role="menu"
            id={menuId}
            aria-label="Account menu"
            style={
              position
                ? {
                    position: "fixed",
                    left: position.left,
                    top: position.top,
                    width: position.width,
                    visibility: "visible",
                  }
                : {
                    position: "fixed",
                    left: 0,
                    top: 0,
                    width: MIN_MENU_WIDTH,
                    visibility: "hidden",
                  }
            }
          >
            <div className="sidebar__account-menu-header">
              {avatar}
              <div className="sidebar__account-menu-identity">
                <span className="sidebar__account-menu-name">
                  {displayName}
                </span>
                {menuEmail ? (
                  <span className="sidebar__account-menu-email">
                    {menuEmail}
                  </span>
                ) : null}
              </div>
            </div>
            <div className="sidebar__account-menu-divider" />
            <MenuLink
              href={accountHref}
              icon={User}
              label="Account"
              onSelect={() => setOpen(false)}
            />
            {settingsHref ? (
              <>
                <div className="sidebar__account-menu-divider" />
                <MenuLink
                  href={settingsHref}
                  icon={Settings}
                  label="Settings"
                  onSelect={() => setOpen(false)}
                />
              </>
            ) : null}
            <div className="sidebar__account-menu-divider" />
            <button
              type="button"
              className="sidebar__account-menu-item sidebar__account-menu-item--danger"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                void handleSignOut();
              }}
              disabled={signingOut}
            >
              <LogOut className="sidebar__account-menu-icon" />
              {signingOut ? "Signing out…" : "Sign out"}
            </button>
          </div>,
          document.body,
        )
      : null;

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className="sidebar__account-button"
        onClick={() => {
          // Clear the previous anchor so a reopening menu is hidden until the
          // layout effect has measured the trigger again.
          setPosition(null);
          setOpen((value) => !value);
        }}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        title={collapsed ? displayName : undefined}
      >
        {avatar}
        {!collapsed ? (
          <span className="sidebar__account-text">
            <span className="sidebar__account-name">{displayName}</span>
            <span className="sidebar__account-role">{roleLabel}</span>
          </span>
        ) : null}
        <ChevronUp className="sidebar__account-caret" />
      </button>
      {menu}
    </>
  );
}
