import type { Metadata } from "next";

import { AuthShell } from "@/components/ui/auth-shell";
import { AuthSwitch } from "@/components/ui/auth-switch";

import { SignInForm } from "./sign-in-form";

export const metadata: Metadata = {
  title: "Staff sign-in | School Management Platform",
};

/**
 * Staff sign-in page (D-024).
 *
 * A static, prerenderable shell around the client form. It reads no cookies,
 * so it stays prerenderable under Cache Components; the session is established
 * by the `/api/staff/sign-in` call, not by this page.
 */
export default function SignInPage() {
  return (
    <AuthShell
      title="Staff sign-in"
      description="Sign in with the email address your invitation was sent to, and the password you chose. School owners, administrators and teachers all use this page."
      nav={<AuthSwitch active="staff" />}
    >
      <SignInForm />
    </AuthShell>
  );
}
