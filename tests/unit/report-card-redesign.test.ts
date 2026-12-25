import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import {
  isJuniorHigh,
  normalizeKgRubric,
  normalizeNurseryRubric,
  PRIMARY_BANDS,
  JHS_BANDS,
} from "@/lib/school/ges-calculator";
import {
  isKindergartenClass,
  isKindergartenLevel,
  isNurseryOrKgClass,
  isNurseryOrKgLevel,
  nextClassName,
} from "@/lib/school/subjects";

const source = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

describe("KG Gold/Silver/Bronze rubric mapping", () => {
  it("maps legacy KG ratings to Gold, Silver and Bronze", () => {
    expect(normalizeKgRubric("VG")).toBe("GOLD");
    expect(normalizeKgRubric("G")).toBe("SILVER");
    expect(normalizeKgRubric("NH")).toBe("BRONZE");
    expect(normalizeKgRubric("GOLD")).toBe("GOLD");
    expect(normalizeKgRubric("SILVER")).toBe("SILVER");
    expect(normalizeKgRubric("BRONZE")).toBe("BRONZE");
    expect(normalizeKgRubric("OTHER")).toBeNull();
  });

  it("keeps Creche and Nursery on VG/G/NH while accepting legacy KG values", () => {
    expect(normalizeNurseryRubric("VG")).toBe("VG");
    expect(normalizeNurseryRubric("G")).toBe("G");
    expect(normalizeNurseryRubric("NH")).toBe("NH");
    expect(normalizeNurseryRubric("GOLD")).toBe("VG");
    expect(normalizeNurseryRubric("SILVER")).toBe("G");
    expect(normalizeNurseryRubric("BRONZE")).toBe("NH");
  });

  it("identifies only KG 1-2 for the Gold/Silver/Bronze scale", () => {
    expect(isKindergartenLevel("kg1")).toBe(true);
    expect(isKindergartenLevel("kg2")).toBe(true);
    expect(isKindergartenLevel("nursery1")).toBe(false);
    expect(isKindergartenLevel("creche")).toBe(false);

    expect(isKindergartenClass("KG 1")).toBe(true);
    expect(isKindergartenClass("Kindergarten 2")).toBe(true);
    expect(isKindergartenClass("Nursery 2")).toBe(false);
    expect(isKindergartenClass("Basic 1")).toBe(false);

    expect(isNurseryOrKgLevel("nursery1")).toBe(true);
    expect(isNurseryOrKgLevel("kg2")).toBe(true);
    expect(isNurseryOrKgLevel("creche")).toBe(false);
    expect(isNurseryOrKgClass("Nursery 1")).toBe(true);
    expect(isNurseryOrKgClass("KG 2")).toBe(true);
    expect(isNurseryOrKgClass("Creche")).toBe(false);
  });

  it("keeps Basic 1-6 and Basic 7-9 proficiency bands unchanged", () => {
    expect(PRIMARY_BANDS.map((band) => band.range)).toEqual([
      "80% +",
      "66–79%",
      "50–65%",
      "49% and below",
    ]);
    expect(JHS_BANDS.map((band) => band.range)).toEqual([
      "80% +",
      "68–79%",
      "54–67%",
      "40–53%",
      "39% and below",
    ]);
    expect(isJuniorHigh(null, "Basic 6")).toBe(false);
    expect(isJuniorHigh(null, "Basic 7")).toBe(true);
  });
});

describe("promotion destination names", () => {
  it("maps Creche through Basic 8 to the next class", () => {
    expect(nextClassName("Creche")).toBe("Nursery 1");
    expect(nextClassName("Crèche")).toBe("Nursery 1");
    expect(nextClassName("Nursery 1")).toBe("Nursery 2");
    expect(nextClassName("Nursery 2")).toBe("Kindergarten 1");
    expect(nextClassName("KG 1")).toBe("Kindergarten 2");
    expect(nextClassName("Kindergarten 1")).toBe("Kindergarten 2");
    expect(nextClassName("KG 2")).toBe("Basic 1");
    expect(nextClassName("Kindergarten 2")).toBe("Basic 1");
    expect(nextClassName("Basic 1")).toBe("Basic 2");
    expect(nextClassName("Basic 6")).toBe("Basic 7");
    expect(nextClassName("Basic 7")).toBe("Basic 8");
    expect(nextClassName("Basic 8")).toBe("Basic 9");
  });

  it("does not invent a destination for Basic 9", () => {
    expect(nextClassName("Basic 9")).toBe("Basic 9");
  });
});

describe("report redesign contracts", () => {
  it("removes Graduate from promotion options and preview/action logic", () => {
    const workspace = source(
      "src/app/dashboard/results/learner/learner-workspace.tsx",
    );
    const promotions = source("src/lib/server/promotions.ts");
    const modal = source("src/app/dashboard/results/promotion-preview-modal.tsx");
    const route = source("src/app/api/staff/results/ges/report/route.ts");

    expect(workspace).not.toMatch(/["']graduate["']/i);
    expect(promotions).not.toMatch(/["']graduate["']/i);
    expect(modal).not.toMatch(/graduate/i);
    expect(route).not.toContain('"graduate"');
    expect(promotions).toContain('"promote" | "repeat" | "pending"');
    expect(route).toContain('["promote", "repeat", "pending"]');
  });

  it("adds the Pending decision and shows a dash in Promoted to", () => {
    const workspace = source(
      "src/app/dashboard/results/learner/learner-workspace.tsx",
    );
    const termReport = source("src/lib/server/term-report.ts");

    expect(workspace).toContain('<option value="pending">Pending</option>');
    expect(workspace).toContain(
      'reportDetails.promotionDecision === "pending"',
    );
    expect(workspace).toContain('? "-"');
    expect(termReport).toContain(
      'reportCard?.promotion_decision === "pending"',
    );
    expect(termReport).toContain('? "-"');
  });

  it("uppercases student names and computes bill totals with positive arrears", () => {
    const card = source("src/components/reports/TerminalReportCard.tsx");
    expect(card).toContain("studentName.toUpperCase()");
    expect(card).toContain("Math.abs(bills?.arrears ?? 0)");
    expect(card).toContain("optionalItems");
    for (const field of [
      "bills?.arrears",
      "bills?.nextTermFee",
      "optionalItems",
    ]) {
      expect(card).toContain(field);
    }
  });

  it("keeps KG headers on one word per line with only the code on line two", () => {
    const card = source("src/components/reports/TerminalReportCard.tsx");
    expect(card).toContain("<th>GOLD<br />(G)</th>");
    expect(card).toContain("<th>SILVER<br />(S)</th>");
    expect(card).toContain("<th>BRONZE<br />(B)</th>");
    expect(card).toContain("<th>VG</th>");
    expect(card).toContain("<th>NH</th>");
  });

  it("renders the two-column LEVEL OF PROFICIENCY SCALE with KG descriptors", () => {
    const card = source("src/components/reports/TerminalReportCard.tsx");
    expect(card).toContain("LEVEL OF PROFICIENCY SCALE");
    expect(card).toContain("<th>PROFICIENCY</th>");
    expect(card).toContain('<th>{earlyYears ? "DESCRIPTOR" : "SCORE"}</th>');
    const keyTable = card.slice(card.indexOf("LEVEL OF PROFICIENCY SCALE"));
    expect(keyTable).not.toContain("SKILL");
    expect(keyTable).not.toContain("RATING");
    expect(card).toContain(
      "Demonstrates excellent mastery and flexible application of knowledge, skills, attitudes and values.",
    );
    expect(card).toContain(
      "Demonstrates adequate mastery and independent application of fundamental knowledge, skills, attitudes and values.",
    );
    expect(card).toContain(
      "Demonstrates developing proficiency in knowledge, skills, attitudes and values, requiring some or continuous guidance to apply learning independently.",
    );
    expect(card).toContain("rc-sheet--nursery-kg");
  });

  it("uses match-sized proficiency font and print-copy Nursery/KG spacing", () => {
    const css = source("src/components/reports/report-card.css");
    expect(css).toContain("font-size: 10.5pt;");
    expect(css).toContain("@media print");
    expect(css).toContain(".rc-sheet.rc-sheet--nursery-kg .rc-row");
    expect(css).toContain(".rc-sheet.rc-sheet--nursery-kg .rc-subjects td");
    expect(css).toContain("height: 8.5mm;");
  });

  it("uses colgroups for class-specific proficiency widths and safe box borders", () => {
    const card = source("src/components/reports/TerminalReportCard.tsx");
    const css = source("src/components/reports/report-card.css");
    expect(card).toContain("<colgroup>");
    expect(card).toContain('<col className="rc-key-col-level" />');
    expect(card).toContain('<col className="rc-key-col-detail" />');
    expect(card).toContain('"rc-table rc-key " +');
    expect(card).toContain('rc-sheet--print');
    expect(card).toContain('rc-sheet--creche');
    expect(css).toContain("grid-template-columns: minmax(0, 52fr) minmax(0, 48fr)");
    expect(css).toContain("width: 100%;");
    expect(css).toContain(".rc-sheet .rc-key--basic .rc-key-col-level { width: 68%; }");
    expect(css).toContain(".rc-sheet .rc-key--basic .rc-key-col-detail { width: 32%; }");
    expect(css).toContain(".rc-sheet .rc-key--early .rc-key-col-level { width: 30%; }");
    expect(css).toContain(".rc-sheet .rc-key--early .rc-key-col-detail { width: 70%; }");
    expect(css).toContain(".rc-sheet .rc-key--basic .rc-key-level { white-space: nowrap; }");
    expect(css).toContain(".rc-sheet .rc-key--early .rc-key-level,");
    expect(css).toContain(".rc-sheet .rc-key--kg .rc-key-detail { text-align: left; }");
    expect(css).toContain(".rc-sheet--creche { --rc-row: 4.2mm; }");
    expect(css).not.toMatch(/calc\(100% \+/);
    expect(css).not.toMatch(/margin-left: -|margin-right: -/);
  });

  it("shrinks long reports to one A4 page without stretching or clipping", () => {
    const card = source("src/components/reports/TerminalReportCard.tsx");
    const css = source("src/components/reports/report-card.css");
    expect(card).toContain("SHEET_MAX_HEIGHT = 268 * PX_PER_MM");
    expect(card).toContain("function fitToPage(");
    expect(card).not.toContain("MAX_EXTRA_ROW_MM");
    expect(css.slice(css.indexOf("@media print"))).not.toContain("overflow: hidden");
  });

  it("calculates live totals, auto-saves on Next, and keeps warning actions visible", () => {
    const workspace = source(
      "src/app/dashboard/results/learner/learner-workspace.tsx",
    );
    expect(workspace).toContain("function liveSubjectTotal(");
    expect(workspace).toContain("const liveTotal = liveSubjectTotal(");
    expect(workspace).toContain("await persistScores(false);");
    expect(workspace).toContain("goToReport()");
    expect(workspace).toContain("await saveReportDetails(reportDetailsPayload());");
    expect(workspace).toContain("footer={");
    expect(workspace).toContain('className="score-skip-list"');
    expect(workspace).toMatch(/>\s*Cancel\s*<\/Button>/);
    expect(workspace).toMatch(/>\s*Continue\s*<\/Button>/);
  });

  it("scrolls only the incomplete-fields list in the warning modal", () => {
    const css = source("src/app/globals.css");
    const index = css.indexOf(".score-skip-list {");
    expect(index).toBeGreaterThan(-1);
    expect(css.slice(index, index + 220)).toContain("overflow-y: auto");
    expect(css.slice(index, index + 220)).toContain("max-height:");
  });
});
