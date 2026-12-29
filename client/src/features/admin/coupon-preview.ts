import { parseEgp } from "./money";

/** A percentage off, or a flat amount off. */
export type CouponKind = "percent" | "amount";

/**
 * The same arithmetic the server does, for the line under the field.
 *
 * Deliberately a copy of three lines rather than a shared module: the server
 * is the only thing that decides a price, and a client that imported the real
 * one would look authoritative without being so. Three lines that say plainly
 * "this is a preview" are safer than a shared function that hides which side
 * is in charge. The tests check the two agree.
 */
export function previewOf(
  kind: CouponKind,
  percent: string,
  amount: string,
  currentPriceCents: number,
): number | null {
  let off: number;

  if (kind === "percent") {
    const asNumber = Number(percent.trim());
    if (!Number.isInteger(asNumber) || asNumber < 1 || asNumber > 99) return null;
    off = Math.round((currentPriceCents * asNumber) / 100);
  } else {
    const parsed = parseEgp(amount);
    if (!("piastres" in parsed)) return null;
    off = parsed.piastres;
  }

  const before = Math.max(0, currentPriceCents - off);
  return Math.max(100, Math.ceil(before / 100) * 100);
}
