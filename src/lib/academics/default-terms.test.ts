import { describe, expect, it } from "vitest";

import { defaultTermsForYear } from "./default-terms";

function insideAndOrdered(terms: ReturnType<typeof defaultTermsForYear>, start: string, end: string) {
  expect(terms).toHaveLength(3);
  let previousEnd = "";
  for (const term of terms) {
    expect(term.startsOn >= start).toBe(true);
    expect(term.endsOn <= end).toBe(true);
    expect(term.startsOn <= term.endsOn).toBe(true);
    expect(term.startsOn > previousEnd).toBe(true);
    previousEnd = term.endsOn;
  }
}

describe("defaultTermsForYear", () => {
  it("uses the standard pattern for a September to July year", () => {
    const terms = defaultTermsForYear("2026-09-01", "2027-07-31");
    insideAndOrdered(terms, "2026-09-01", "2027-07-31");
    expect(terms[0]).toEqual({ name: "Term 1", startsOn: "2026-09-01", endsOn: "2026-12-18" });
    expect(terms[1].startsOn).toBe("2027-01-05");
    expect(terms[2].endsOn).toBe("2027-07-24");
  });
  it("keeps every term inside a calendar-year school year", () => {
    insideAndOrdered(defaultTermsForYear("2027-01-04", "2027-12-10"), "2027-01-04", "2027-12-10");
  });
  it("keeps every term inside a short or odd year", () => {
    insideAndOrdered(defaultTermsForYear("2026-10-15", "2027-05-20"), "2026-10-15", "2027-05-20");
    insideAndOrdered(defaultTermsForYear("2026-09-10", "2026-12-20"), "2026-09-10", "2026-12-20");
  });
  it("returns nothing for an invalid or tiny range", () => {
    expect(defaultTermsForYear("2026-09-10", "2026-09-01")).toEqual([]);
    expect(defaultTermsForYear("2026-09-01", "2026-09-02")).toEqual([]);
  });
});
