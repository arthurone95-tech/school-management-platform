import { describe, expect, it } from "vitest";

import { positionMenu } from "./sidebar-account";

function triggerRect(
  top: number,
  left: number,
  width = 200,
  height = 40,
): DOMRect {
  return {
    top,
    left,
    width,
    height,
    bottom: top + height,
    right: left + width,
  } as DOMRect;
}

describe("sidebar account menu positioning", () => {
  it("anchors above the first-click trigger without requiring a second open", () => {
    expect(positionMenu(triggerRect(700, 10), 200, 1280, 800)).toEqual({
      left: 10,
      top: 492,
      width: 240,
    });
  });

  it("keeps the menu inside the viewport when the trigger is near the right edge", () => {
    expect(positionMenu(triggerRect(700, 1250), 200, 1280, 800).left).toBe(
      1280 - 240 - 8,
    );
  });

  it("opens below the trigger when there is not enough room above", () => {
    expect(positionMenu(triggerRect(40, 10), 200, 1280, 800).top).toBe(88);
  });

  it("clamps the menu on a short viewport", () => {
    expect(positionMenu(triggerRect(205, 10), 200, 1280, 240).top).toBe(32);
  });

  it("shrinks the menu on a narrow phone viewport", () => {
    expect(positionMenu(triggerRect(500, 8), 200, 200, 720)).toEqual({
      left: 8,
      top: 292,
      width: 184,
    });
  });
});
