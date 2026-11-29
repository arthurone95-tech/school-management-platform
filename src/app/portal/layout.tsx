import { PortalShell } from "@/components/portal-shell";

/** Shared student-portal shell; sign-in and activation render without it. */
export default function PortalLayout({
  children,
}: {
  readonly children: React.ReactNode;
}) {
  return <PortalShell>{children}</PortalShell>;
}
