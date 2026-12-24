import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const source = (path: string) =>
  readFileSync(join(process.cwd(), "src/app/dashboard/results", path), "utf8");

/**
 * Source guards for the teacher's dedicated three-step report workspace.
 * React Testing Library is not installed, so these check the structural
 * contracts that keep the workspace from regressing into stacked modals.
 */
describe("dedicated learner report workspace", () => {
  it("opens from the whole learner row on the class results list", () => {
    const list = source("ges-results.tsx");
    expect(list).toContain('href={`/dashboard/results/learner?');
    expect(list).toContain('className="learner-row"');
    expect(list).not.toContain("openLearner(");
    expect(list).not.toContain("selectedLearnerId");
    expect(list).not.toContain("submitMissing");
  });

  it("uses three horizontal tabs and a sticky feedback bar", () => {
    const workspace = source("learner/learner-workspace.tsx");
    expect(workspace).toContain('role="tablist"');
    expect(workspace).toContain('label: "Scores"');
    expect(workspace).toContain('label: "Report details"');
    expect(workspace).toContain('label: "Report card"');
    expect(workspace).toContain("learner-sticky-bar");
    expect(workspace).toContain('className="learner-feedback__item"');
    expect(workspace).toContain('jumpToField(field)');
  });

  it("places Next on tabs 1 and 2, and Submit at the bottom of tab 3", () => {
    const workspace = source("learner/learner-workspace.tsx");
    const scoresTab = workspace.indexOf('id="learner-panel-scores"');
    const detailsTab = workspace.indexOf('id="learner-panel-details"');
    const reportTab = workspace.indexOf('id="learner-panel-report"');
    expect(scoresTab).toBeGreaterThan(-1);
    expect(detailsTab).toBeGreaterThan(scoresTab);
    expect(reportTab).toBeGreaterThan(detailsTab);

    const scoresSection = workspace.slice(scoresTab, detailsTab);
    const detailsSection = workspace.slice(detailsTab, reportTab);
    const reportSection = workspace.slice(reportTab);
    expect(scoresSection).toContain("goToDetails");
    expect(detailsSection).toContain("goToReport()");
    expect(reportSection).toMatch(/>\s*Submit\s*</);
    expect(reportSection).not.toContain("Submit to administrator");
  });

  it("keeps the dashboard deep link pointing to the dedicated page", () => {
    const gate = readFileSync(
      join(process.cwd(), "src/app/dashboard/dashboard-gate.tsx"),
      "utf8",
    );
    expect(gate).toContain("/dashboard/results/learner?");
    expect(gate).toContain("resultsHref = `/dashboard/results?");
  });
});
