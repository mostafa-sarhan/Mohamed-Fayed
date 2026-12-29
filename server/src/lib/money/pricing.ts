/**
 * What a student pays, decided in one pure function.
 *
 * Everything about money in this application comes through here: the public
 * offer, the quote a coupon produces, the amount a payment is created for,
 * and the figure the owner's dashboard shows. One function, no database, no
 * clock of its own — the facts go in and the price comes out, which is what
 * makes it possible to test every rule exhaustively rather than hoping the
 * four callers agree.
 *
 * **Piastres, always, and whole numbers.** A price in pounds as a float is
 * how 4000 becomes 3999.9999999999995 and a receipt becomes an argument.
 */

/** One hundred piastres to the pound. */
export const PIASTRES_PER_POUND = 100;

/** What the course costs and whether a launch offer is running. */
export type CourseMoney = {
  /** The full price, in piastres. */
  priceCents: number;
  offerPriceCents: number | null;
  offerSeats: number | null;
  offerIsOn: boolean;
  offerStartedAt: Date | null;
};

/** A coupon, as the rules below need it. */
export type CouponTerms = {
  percentOff: number | null;
  amountCents: number | null;
  maxUses: number | null;
  endsAt: Date | null;
  isActive: boolean;
};

export type Offer = {
  /** What the course costs right now, in piastres. */
  priceCents: number;
  /** The full price, shown struck through when an offer is running. */
  fullPriceCents: number;
  /** True when the launch price is what is being charged. */
  offerIsRunning: boolean;
  /** How many launch places are left, or null when there is no offer. */
  seatsLeft: number | null;
  /** How many there were. */
  seatsTotal: number | null;
};

/**
 * The price today, and why.
 *
 * `seatsTaken` is counted by the caller — a non-revoked enrolment with a paid
 * payment behind it, made since the offer started. Free grants are not among
 * them: giving somebody the course is not selling a launch place, and a
 * generous owner should not find the offer gone because of it.
 *
 * When the places run out the full price returns **by itself**. Nothing has
 * to be switched off and nobody has to remember: the arithmetic below is the
 * whole mechanism, so an offer cannot outlive its seats because somebody was
 * asleep.
 */
export function offerNow(course: CourseMoney, seatsTaken: number): Offer {
  const full = whole(course.priceCents);

  const usable =
    course.offerIsOn &&
    course.offerPriceCents !== null &&
    course.offerPriceCents > 0 &&
    course.offerPriceCents < full &&
    course.offerSeats !== null &&
    course.offerSeats > 0;

  if (!usable) {
    return {
      priceCents: full,
      fullPriceCents: full,
      offerIsRunning: false,
      seatsLeft: null,
      seatsTotal: null,
    };
  }

  const total = whole(course.offerSeats as number);
  const left = Math.max(0, total - Math.max(0, whole(seatsTaken)));

  return {
    priceCents: left > 0 ? whole(course.offerPriceCents as number) : full,
    fullPriceCents: full,
    offerIsRunning: left > 0,
    seatsLeft: left,
    seatsTotal: total,
  };
}

/** Why a coupon cannot be used. One word, for one identical answer. */
export type CouponRefusal = "unusable";

export type Quote = {
  /** What the price would have been without the coupon. */
  listPriceCents: number;
  /** What the coupon takes off, in piastres. Never below zero. */
  discountCents: number;
  /**
   * What the student pays, in piastres.
   *
   * Above zero whenever there is a price at all, and never more than
   * `listPriceCents`. Zero means the course has no price set, which is not a
   * price of nothing — see `payable`.
   */
  payCents: number;
  /**
   * Whether this quote is something a student can actually be charged.
   *
   * False while the owner has not set a price. The two have to be told
   * apart: a course with no price is not a free course, and a quote that
   * cannot be paid must never reach a till. The page already draws nothing
   * in that state; this is the same fact said where the money is worked out,
   * so a payment route added later cannot miss it.
   */
  payable: boolean;
};

/**
 * Whether a coupon may be used at all.
 *
 * Every "no" is the same "no". Switched off, past its last day, used up,
 * never existed — a caller who could tell them apart could map out which
 * codes exist and how popular they are by trying them, and the honest answer
 * to a student is identical in all four cases anyway: this code does not
 * work.
 */
export function couponUsable(
  coupon: CouponTerms,
  usesSoFar: number,
  now: Date,
): true | CouponRefusal {
  if (!coupon.isActive) return "unusable";
  if (coupon.endsAt !== null && coupon.endsAt.getTime() < now.getTime()) return "unusable";
  if (coupon.maxUses !== null && usesSoFar >= coupon.maxUses) return "unusable";

  const percent = coupon.percentOff;
  const amount = coupon.amountCents;
  const onePercent = percent !== null && amount === null;
  const oneAmount = amount !== null && percent === null;
  if (!onePercent && !oneAmount) return "unusable";
  if (percent !== null && (percent < 1 || percent > 99)) return "unusable";
  if (amount !== null && amount <= 0) return "unusable";

  return true;
}

/**
 * The price with a coupon applied to it.
 *
 * Three rules, in this order:
 *
 * 1. **It comes off the current price**, not off the full one. A launch
 *    offer and a coupon together take the student to the lower of the two
 *    discounts applied in sequence, which is what somebody reading "EGP 4,000,
 *    10% off" expects — and the alternative, taking 10% off 6,000 and then
 *    comparing, charges the loyal buyer more than the stranger.
 * 2. **Rounded to a whole pound.** 10% off EGP 3,333 is EGP 2,999.70, and a
 *    price with piastres in it is a price nobody can hand over in cash.
 *    Rounding is on the amount payable, not on the discount, so the figure a
 *    student is shown is exactly the figure they pay.
 * 3. **The result is above zero, and never above the list price.** A 100%
 *    coupon, or an amount larger than the price, would otherwise create a
 *    free enrolment that looks like a purchase, so the floor is one pound —
 *    but a floor is not a markup. With no price set the floor used to raise
 *    nothing to one pound and hand back a discount of minus one pound: the
 *    page offered to sell a course that had no price for a pound, and showed
 *    a discount that added to the total. So the floor cannot lift a price
 *    above the price it is discounting, and a course with no price produces
 *    a quote that says plainly it cannot be paid.
 */
export function quoteWith(currentPriceCents: number, coupon: CouponTerms): Quote {
  const list = whole(currentPriceCents);

  const off =
    coupon.percentOff !== null
      ? Math.round((list * coupon.percentOff) / 100)
      : whole(coupon.amountCents ?? 0);

  const beforeRounding = Math.max(0, list - Math.max(0, off));
  // The floor, and then the ceiling: never below a pound, never above what
  // is being discounted. With `list` at zero both collapse to zero.
  const pay = Math.min(list, Math.max(PIASTRES_PER_POUND, toWholePounds(beforeRounding)));

  return {
    listPriceCents: list,
    discountCents: list - pay,
    payCents: pay,
    payable: pay > 0,
  };
}

/** The price with no coupon: the same shape, so one type travels everywhere. */
export function quoteWithout(currentPriceCents: number): Quote {
  const list = whole(currentPriceCents);
  return { listPriceCents: list, discountCents: 0, payCents: list, payable: list > 0 };
}

/* -- the arithmetic -------------------------------------------------------- */

/**
 * Up to the nearest whole pound.
 *
 * Up rather than to-nearest, and deliberately in the house's favour by at
 * most 99 piastres: rounding a discount down would mean advertising "10% off"
 * and charging 10.01% off, which is the only direction of this error anybody
 * would ever complain about.
 */
function toWholePounds(cents: number): number {
  return Math.ceil(cents / PIASTRES_PER_POUND) * PIASTRES_PER_POUND;
}

/**
 * A whole, finite, non-negative number of piastres.
 *
 * Guards the whole file against NaN and Infinity arriving from a column that
 * should never hold them but is only an `Int` away from a bad migration.
 */
function whole(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.trunc(value));
}
