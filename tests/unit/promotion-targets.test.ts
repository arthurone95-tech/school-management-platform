import { describe, expect, it } from "vitest";

import {
  choosePromotionTarget,
  type PromotionCandidate,
} from "@/lib/school/promotion-target";

const main: PromotionCandidate = { id: "main", name: "Basic 6", stream: null };
const streamB: PromotionCandidate = { id: "b", name: "Basic 6B", stream: "B" };
const streamC: PromotionCandidate = { id: "c", name: "Basic 6C", stream: "C" };

function targetId(result: ReturnType<typeof choosePromotionTarget>) {
  return result.kind === "target" ? result.candidate.id : result.kind;
}

describe("choosePromotionTarget", () => {
  it("sends stream B to stream B", () => {
    expect(targetId(choosePromotionTarget("B", [main, streamB]))).toBe("b");
  });

  it("normalises case and spaces in the stream letter", () => {
    expect(targetId(choosePromotionTarget(" b ", [main, streamB]))).toBe("b");
  });

  it("falls back to the main class when the next stream does not exist", () => {
    expect(targetId(choosePromotionTarget("B", [main]))).toBe("main");
  });

  it("flags an ambiguous target instead of guessing", () => {
    expect(targetId(choosePromotionTarget("D", [streamB, streamC]))).toBe(
      "needs_choice",
    );
  });

  it("uses the administrator's chosen class when one is supplied", () => {
    expect(targetId(choosePromotionTarget("D", [streamB, streamC], "c"))).toBe(
      "c",
    );
  });

  it("rejects a chosen class that is not a candidate", () => {
    expect(targetId(choosePromotionTarget("D", [streamB], "missing"))).toBe(
      "none",
    );
  });

  it("reports no target when the next level has no class", () => {
    expect(targetId(choosePromotionTarget("B", []))).toBe("none");
  });

  it("uses the main class for a source with no stream", () => {
    expect(targetId(choosePromotionTarget(null, [main, streamB]))).toBe("main");
  });
});
