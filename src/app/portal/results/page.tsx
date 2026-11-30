import type { Metadata } from "next";

import { PortalResultsClient } from "./results-client";

export const metadata: Metadata = {
  title: "My results | School Management Platform",
};

export default function PortalResultsPage() {
  return <PortalResultsClient />;
}