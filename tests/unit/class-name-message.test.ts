import { describe, expect, it } from "vitest";

import { classNameTakenMessage } from "@/lib/server/enrolment";

describe("classNameTakenMessage", () => {
  it("names the class and asks for a different name", () => {
    expect(classNameTakenMessage("Basic 4")).toBe(
      "You already have a class called Basic 4. Please choose a different name.",
    );
  });

  it("trims the name and never mentions another school", () => {
    const message = classNameTakenMessage("  Silver  ");
    expect(message).toBe(
      "You already have a class called Silver. Please choose a different name.",
    );
    expect(message.toLowerCase()).not.toContain("school");
  });
});
