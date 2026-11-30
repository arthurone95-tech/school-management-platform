import type { Metadata } from "next";

import { PortalHomeClient } from "./home-client";

export const metadata: Metadata = {
  title: "Student home | School Management Platform",
};

export default function PortalHomePage() {
  return <PortalHomeClient />;
}