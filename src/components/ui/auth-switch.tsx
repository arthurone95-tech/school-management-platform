import Link from "next/link";

/**
 * Segmented switch between the staff and student sign-in pages.
 *
 * This is navigation, not a form control: each segment is a link to its page
 * and the current side is marked with `aria-current`, so it keeps working
 * without JavaScript and stays operable by keyboard.
 */
export function AuthSwitch({
  active,
}: {
  readonly active: "staff" | "student";
}) {
  return (
    <nav className="auth-switch" aria-label="Sign in as">
      <Link
        href="/sign-in"
        replace
        className="auth-switch__option"
        aria-current={active === "staff" ? "page" : undefined}
      >
        Staff
      </Link>
      <Link
        href="/portal/sign-in"
        replace
        className="auth-switch__option"
        aria-current={active === "student" ? "page" : undefined}
      >
        Student
      </Link>
    </nav>
  );
}
