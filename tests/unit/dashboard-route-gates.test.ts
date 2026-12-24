import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Route-access matrix as a source guard.
 *
 * Server components are hard to render in isolation, so this checks the thing
 * that actually regressed before: every dashboard gate must contain a
 * server-side redirect, and the key routes must check their permission.
 * A new page that forgets its gate fails here.
 */

const DASHBOARD = join(process.cwd(), "src/app/dashboard");

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

const gateFiles = walk(DASHBOARD).filter((file) => /-gate\.tsx$/.test(file));

/** Gates whose destination is not /dashboard by design. */
const WITHOUT_DASHBOARD_REDIRECT = new Set([
  "dashboard-gate.tsx", // the dashboard home itself
  "account-gate.tsx", // the caller's own account
  "invitations-gate.tsx", // legacy dashboard surface, redirects to sign-in
]);

function source(relativePath: string): string {
  return readFileSync(join(DASHBOARD, relativePath), "utf8");
}

describe("dashboard route access matrix", () => {
  it("finds the gate files", () => {
    expect(gateFiles.length).toBeGreaterThan(10);
  });

  it("every gate redirects on the server (except the documented ones)", () => {
    for (const file of gateFiles) {
      const path = relative(DASHBOARD, file).replaceAll("\\", "/");
      const name = path.split("/").pop() ?? path;
      if (WITHOUT_DASHBOARD_REDIRECT.has(name)) continue;
      expect(source(path), `${path} must redirect`).toContain(
        'redirect("/dashboard")',
      );
    }
  });

  it("each administration route checks the expected permission", () => {
    const matrix: Array<{ path: string; permission: string }> = [
      { path: "attendance/attendance-gate.tsx", permission: "attendance.record" },
      { path: "classes/classes-gate.tsx", permission: "class.read" },
      { path: "learners/learners-gate.tsx", permission: "learner.read" },
      { path: "learners/profile/profile-gate.tsx", permission: "learner.read" },
      { path: "staff/staff-gate.tsx", permission: "member.manage" },
      { path: "staff/profile/profile-gate.tsx", permission: "member.manage" },
      { path: "school/school-gate.tsx", permission: "school.manage" },
      { path: "history/history-gate.tsx", permission: "audit.read" },
      { path: "results/results-gate.tsx", permission: "report.read" },
      { path: "results/learner/learner-gate.tsx", permission: "result.record" },
      { path: "academics/academics-gate.tsx", permission: "academic.read" },
      { path: "events/events-gate.tsx", permission: "academic.read" },
    ];
    for (const entry of matrix) {
      expect(source(entry.path), entry.path).toContain(entry.permission);
    }
  });

  it("the plan page is owner/administrator only", () => {
    const plan = readFileSync(join(DASHBOARD, "plan/page.tsx"), "utf8");
    expect(plan).toContain('redirect("/dashboard")');
    expect(plan).toContain('"report.read"');
  });

  it("the school page cannot be reached by a teacher", () => {
    const school = source("school/school-gate.tsx");
    expect(school).toContain('redirect("/dashboard")');
    expect(school).toContain("school.manage");
  });
});
