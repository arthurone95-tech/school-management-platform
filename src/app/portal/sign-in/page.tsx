import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";

import { AuthShell } from "@/components/ui/auth-shell";
import {
  normaliseRememberedSchoolCode,
  PORTAL_SCHOOL_CODE_COOKIE,
} from "@/lib/portal/school-code-cookie";

import { PortalSignInForm } from "./sign-in-form";

export const metadata: Metadata = {
  title: "Student sign-in | School Management Platform",
};

// This page reads a cookie and an optional bookmark parameter to pre-fill the
// school code, so it must be rendered at request time under Cache Components.
export const instant = false;

interface PortalSignInPageProps {
  readonly searchParams: Promise<{ school?: string | string[] | undefined }>;
}

/**
 * Student sign-in page (D-020).
 *
 * The school code can be pre-filled by a shared `?school=CODE` bookmark or by
 * the cookie written after a previous successful sign-in. Only a valid code is
 * passed to the form; the server still validates every credential on submit.
 */
export default async function PortalSignInPage({
  searchParams,
}: PortalSignInPageProps) {
  const params = await searchParams;
  const queryCode =
    typeof params.school === "string" ? params.school : undefined;

  const cookieStore = await cookies();
  const rememberedCode = cookieStore.get(PORTAL_SCHOOL_CODE_COOKIE)?.value;

  const initialSchoolCode =
    normaliseRememberedSchoolCode(queryCode) ??
    normaliseRememberedSchoolCode(rememberedCode) ??
    "";

  return (
    <AuthShell
      brand="Student portal"
      title="Student sign-in"
      description="Enter your school code, username and password to sign in."
      footer={
        <>
          <Link href="/portal/activate" className="link">
            Activate your account
          </Link>
          {" · "}
          <Link href="/sign-in" className="link">
            Staff sign-in
          </Link>
        </>
      }
    >
      <PortalSignInForm initialSchoolCode={initialSchoolCode} />
    </AuthShell>
  );
}
