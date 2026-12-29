/**
 * Egyptian pounds as the owner types them, piastres as the server stores them.
 *
 * Read as text, digit by digit, and never through `Number`. `2500.50 * 100` is
 * `250049.99999999997` in binary floating point, and `Math.round` hides that
 * for small numbers right up until it does not. Splitting the string on the
 * decimal point and padding the fraction is exact for every input, because no
 * arithmetic happens at all.
 */
import type { AdminDictionary } from "../../i18n/types";

/** The wording, in whichever language the page is being read in. */
type MoneyWords = AdminDictionary["admin"]["common"];

/** What was wrong with it, for the field to say. */
export type MoneyProblem = "empty" | "shape" | "zero" | "huge";

const MAX_PIASTRES = 100_000_000;

/**
 * Accepts "2500", "2,500", "2500.50", "٢٥٠٠" and the spaces around them.
 *
 * Thousands separators are stripped rather than rejected: the owner is
 * reading an amount off a phone screen that put them there, and refusing
 * their own notation would be pedantry. Arabic-Indic digits are folded for
 * the same reason — the keyboard on an Egyptian phone types them.
 */
export function parseEgp(input: string): { piastres: number } | { problem: MoneyProblem } {
  const folded = foldDigits(input).replaceAll(/[\s,\u00A0\u066C]/gu, "");
  if (folded === "") return { problem: "empty" };

  // One optional decimal point, at most two digits after it. Anything else is
  // not an amount of money, whatever else it might be.
  const match = /^(\d+)(?:[.\u066B](\d{1,2}))?$/u.exec(folded);
  if (!match) return { problem: "shape" };

  const pounds = match[1] ?? "0";
  const fraction = (match[2] ?? "").padEnd(2, "0");

  // Built as a string and parsed once, so the only number that ever exists is
  // the final integer.
  const piastres = Number.parseInt(`${pounds}${fraction}`, 10);

  if (!Number.isSafeInteger(piastres) || piastres > MAX_PIASTRES) return { problem: "huge" };
  if (piastres <= 0) return { problem: "zero" };

  return { piastres };
}

/** Arabic-Indic and extended Arabic-Indic digits, as their ASCII selves. */
function foldDigits(input: string): string {
  return input.replaceAll(/[\u0660-\u0669\u06F0-\u06F9]/gu, (digit) => {
    const code = digit.codePointAt(0)!;
    const base = code >= 0x06f0 ? 0x06f0 : 0x0660;
    return String(code - base);
  });
}

/**
 * Piastres as "2,500" or "2,500.50" — exact, never a division.
 *
 * Grouped as `en` in both languages, deliberately. The design writes "4,000
 * جنيه" with a comma and Western digits, and `ar-EG` would give neither:
 * its own thousands separator is U+066C and its default digits are
 * Arabic-Indic. Prices are read off a bank app and typed back into one, so
 * they are the same digits whichever language the page is in.
 */
export function amountOf(piastres: number): string {
  const absolute = Math.abs(piastres);
  const pounds = Math.trunc(absolute / 100);
  const fraction = absolute % 100;

  const grouped = pounds.toLocaleString("en", { useGrouping: true });
  const tail = fraction === 0 ? "" : `.${String(fraction).padStart(2, "0")}`;

  return `${grouped}${tail}`;
}

/** The amount with its currency: "EGP 2,500", or "2,500 جنيه" in Arabic. */
export function formatEgp(piastres: number, words: MoneyWords, currency = "EGP"): string {
  const sign = piastres < 0 ? "-" : "";
  const named = currency === "EGP" ? words.egp : currency;

  return `${sign}${words.money(amountOf(piastres), named)}`;
}
