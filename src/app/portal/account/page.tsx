import type { Metadata } from "next";

import { PortalAccountClient } from "./account-client";

export const metadata: Metadata = {
  title: "My account | School Management Platform",
};

export default function PortalAccountPage() {
  return <PortalAccountClient />;
}