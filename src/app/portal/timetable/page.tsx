import type { Metadata } from "next";

import { PortalTimetableClient } from "./timetable-client";

export const metadata: Metadata = {
  title: "Timetable | School Management Platform",
};

export default function PortalTimetablePage() {
  return <PortalTimetableClient />;
}
