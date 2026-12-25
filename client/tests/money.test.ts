import { describe, expect, it } from "vitest";
import { formatEgp, parseEgp } from "../src/features/admin/money";
import { ADMIN_WORDS } from "../src/i18n/admin-words";

/** The words that go round the digits. English here; Arabic has its own test. */
const words = ADMIN_WORDS.en.common;

/**
 * Money, read from what the owner typed.
 *
 * The one thing this file exists to prove: `2500.50` never becomes
 * `250049.99999999997`. Every amount here is checked as an exact integer,
 * because that is what is sent and that is what is stored.
 */

const piastresOf = (input: string): number | string => {
  const result = parseEgp(input);
  return "piastres" in result ? result.piastres : result.problem;
};

describe("reading an amount", () => {
  it("takes whole pounds", () => {
    expect(piastresOf("2500")).toBe(250_000);
  });

  it("takes thousands separators, because the phone screen has them", () => {
    expect(piastresOf("2,500")).toBe(250_000);
    expect(piastresOf("999,999")).toBe(99_999_900);
  });

  it("takes piastres, exactly", () => {
    // The whole point. In floating point, 2500.50 * 100 is 250049.99999999997.
    expect(piastresOf("2500.50")).toBe(250_050);
    expect(piastresOf("0.07")).toBe(7);
    expect(piastresOf("19.99")).toBe(1999);
    expect(piastresOf("8.11")).toBe(811);
  });

  it("pads a single decimal digit", () => {
    expect(piastresOf("2500.5")).toBe(250_050);
  });

  it("ignores the spaces around it", () => {
    expect(piastresOf("  2500  ")).toBe(250_000);
  });

  it("takes Arabic-Indic digits, which is what the keyboard types", () => {
    expect(piastresOf("٢٥٠٠")).toBe(250_000);
    expect(piastresOf("٢٥٠٠٫٥٠")).toBe(250_050);
  });

  for (const [input, problem] of [
    ["", "empty"],
    ["   ", "empty"],
    ["abc", "shape"],
    ["25.001", "shape"],
    ["2500.50.25", "shape"],
    ["-100", "shape"],
    ["1e5", "shape"],
    ["0", "zero"],
    ["0.00", "zero"],
    ["99999999999", "huge"],
  ] as const) {
    it(`refuses ${JSON.stringify(input)} as ${problem}`, () => {
      expect(piastresOf(input)).toBe(problem);
    });
  }

  /** Whatever is typed, what leaves is a whole number. */
  it("never produces a fraction", () => {
    for (const input of ["1", "1.1", "1.01", "999.99", "123456.78"]) {
      const result = parseEgp(input);
      expect("piastres" in result && Number.isInteger(result.piastres)).toBe(true);
    }
  });
});

describe("showing an amount", () => {
  it("drops the piastres when there are none", () => {
    expect(formatEgp(250_000, words)).toBe("EGP 2,500");
  });

  it("keeps them when there are", () => {
    expect(formatEgp(250_050, words)).toBe("EGP 2,500.50");
    expect(formatEgp(7, words)).toBe("EGP 0.07");
  });

  it("round-trips what was typed", () => {
    for (const input of ["2500", "2500.50", "0.07", "19.99"]) {
      const parsed = parseEgp(input);
      expect("piastres" in parsed).toBe(true);
      if (!("piastres" in parsed)) continue;
      expect(piastresOf(formatEgp(parsed.piastres, words).replace("EGP ", ""))).toBe(parsed.piastres);
    }
  });
});
