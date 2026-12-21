import Link from "next/link";

/**
 * Copyright bar with links to the public legal pages.
 *
 * Shown on the landing page and on the unauthenticated auth pages, so Terms
 * and Privacy can be read without signing in. Those pages are public and do
 * not expose any school or account data.
 */
export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="site-footer__inner">
        <span>© 2026 School Management Platform. All rights reserved.</span>
        <nav className="site-footer__links" aria-label="Legal">
          <Link href="/terms">Terms</Link>
          <Link href="/privacy">Privacy</Link>
        </nav>
      </div>
    </footer>
  );
}
