/**
 * The arithmetic behind the home page's motion.
 *
 * Small functions, but every transform and opacity on that page comes out of
 * them, and their failures are the quiet kind: a NaN reaching a style draws
 * nothing and says so only in the console, on every animation frame.
 */

import { describe, expect, it } from "vitest";
import { clamp, smoothstep, strobe } from "../src/features/home/use-scroll";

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

describe("easing", () => {
  it("holds still outside its range and meets both ends", () => {
    expect(smoothstep(0.1, 0.2, 0.8)).toBe(0);
    expect(smoothstep(0.5, 0.2, 0.8)).toBeCloseTo(0.5);
    expect(smoothstep(0.9, 0.2, 0.8)).toBe(1);
  });
});

describe("the studio strobe", () => {
  it("flashes once, goes nearly dark, and ends fully lit", () => {
    expect(strobe(0)).toBe(0);
    expect(strobe(0.36)).toBeCloseTo(0.5);
    expect(strobe(0.42)).toBeCloseTo(0.1);
    expect(strobe(1)).toBe(1);
  });

  it("never jumps", () => {
    for (let at = 0; at < 1; at += 0.002) {
      expect(Math.abs(strobe(at + 0.002) - strobe(at))).toBeLessThan(0.05);
    }
  });
});
