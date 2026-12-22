import type { ReactNode } from "react";

import { SiteFooter } from "./site-footer";

/**
 * Shared shell for the unauthenticated pages (staff sign-in, school sign-up
 * and the student portal) so they share one centred, flat layout
 * (docs/UI_UX_DOCUMENTATION.md 10).
 *
 * It renders the page's single `<main id="main">` and `<h1>`. The form or
 * content goes in `children`; `nav` holds an optional switch above the card
 * (for example staff/student sign-in); `footer` holds the small links beneath.
 * The copyright bar with the public Terms and Privacy links sits at the bottom.
 */
export function AuthShell({
  brand = "School Management Platform",
  title,
  description,
  nav,
  children,
  footer,
}: {
  readonly brand?: ReactNode;
  readonly title: ReactNode;
  readonly description?: ReactNode;
  readonly nav?: ReactNode;
  readonly children: ReactNode;
  readonly footer?: ReactNode;
}) {
  return (
    <main className="auth-shell" id="main">
      <div className="auth-shell__center">
        <div className={nav ? "auth-card auth-card--switch" : "auth-card"}>
          {brand ? <p className="auth-shell__brand-name">{brand}</p> : null}

          {nav}

          <section className="card">
            <div className="card__header">
              <div>
                <h1 className="auth-shell__title">{title}</h1>
                {description ? (
                  <p className="card__description">{description}</p>
                ) : null}
              </div>
            </div>
            <div className="card__body">{children}</div>
          </section>

          {footer || nav ? (
            <div className="auth-shell__footer">{footer}</div>
          ) : null}
        </div>
      </div>

      <SiteFooter />
    </main>
  );
}
