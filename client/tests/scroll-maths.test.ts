/**
 * The arithmetic behind the home page's motion.
 *
 * Small functions, but every transform and opacity on that page comes out of
 * them, and their failures are the quiet kind: a NaN reaching a style draws
 * nothing and says so only in the console, on every animation frame.
 */

import { describe, expect, it } from "vitest";
import { clamp, progressPinned, progressThrough } from "../src/features/home/use-scroll";

const box = (top: number, height: number): DOMRect => ({
  top,
  height,
  bottom: top + height,
  left: 0,
  right: 0,
  width: 0,
  x: 0,
  y: top,
  toJSON: () => ({}),
});

describe("clamping", () => {
  it("keeps what is already in range", () => {
    expect(clamp(0)).toBe(0);
    expect(clamp(0.4)).toBeCloseTo(0.4);
    expect(clamp(1)).toBe(1);
  });

  it("pulls what is outside it in", () => {
    expect(clamp(-3)).toBe(0);
    expect(clamp(9)).toBe(1);
  });

  it("turns NaN into the low end rather than passing it on", () => {
    // The comparisons alone would let it through: `NaN < 0` and `NaN > 1`
    // are both false. It becomes `opacity: NaN` if it gets past here.
    expect(clamp(Number.NaN)).toBe(0);
    expect(clamp(Number.NaN, 0.5, 1)).toBe(0.5);
  });

  it("handles infinities", () => {
    expect(clamp(Number.POSITIVE_INFINITY)).toBe(1);
    expect(clamp(Number.NEGATIVE_INFINITY)).toBe(0);
  });
});

describe("travelling through the viewport", () => {
  const screen = 800;

  it("is 0 when the top edge is at the bottom of the screen", () => {
    expect(progressThrough(box(screen, 400), screen)).toBe(0);
  });

  it("is 1 once the bottom edge has reached the top", () => {
    expect(progressThrough(box(-400, 400), screen)).toBe(1);
  });

  it("is half way when it is half way", () => {
    // total travel is height + screen = 1200; half of that is 600.
    expect(progressThrough(box(screen - 600, 400), screen)).toBeCloseTo(0.5);
  });

  it("gives 0 rather than NaN when there is nothing to measure", () => {
    // A page rendered in a frame that is `display: none` measures zero.
    expect(progressThrough(box(0, 0), 0)).toBe(0);
  });
});

describe("scrolling past a pinned section", () => {
  const screen = 800;

  it("is 0 before it has been reached", () => {
    expect(progressPinned(box(200, 2000), screen)).toBe(0);
  });

  it("is 1 at the end of its travel", () => {
    expect(progressPinned(box(-1200, 2000), screen)).toBe(1);
  });

  it("is sensible for a section shorter than the screen", () => {
    // Nothing to scroll through, so it is either coming or gone.
    expect(progressPinned(box(100, 200), screen)).toBe(0);
    expect(progressPinned(box(-10, 200), screen)).toBe(1);
  });

  it("gives a number, not NaN, when there is nothing to measure", () => {
    expect(progressPinned(box(0, 0), 0)).toBe(1);
    expect(Number.isNaN(progressPinned(box(0, 0), 0))).toBe(false);
  });
});
