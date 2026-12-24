/**
 * The pricing rules, exhaustively.
 *
 * This is the one file in the project where a mistake costs real money in
 * both directions — a student overcharged, or a course given away — so the
 * rules are tested as rules rather than as a handful of examples. The
 * function is pure, so there is nothing to mock and no reason not to.
 */

import { describe, expect, it } from "vitest";
import {
  couponUsable,
  offerNow,
  PIASTRES_PER_POUND,
  quoteWith,
  quoteWithout,
  type CouponTerms,
  type CourseMoney,
} from "../src/lib/money/pricing.js";

/** EGP 6,000 full, EGP 4,000 for the first fifty. The real shape. */
const LAUNCH: CourseMoney = {
  priceCents: 600_000,
  offerPriceCents: 400_000,
  offerSeats: 50,
  offerIsOn: true,
  offerStartedAt: new Date("2026-12-01T00:00:00Z"),
};

const NO_OFFER: CourseMoney = {
  priceCents: 600_000,
  offerPriceCents: null,
  offerSeats: null,
  offerIsOn: false,
  offerStartedAt: null,
};

const pounds = (value: number) => value * PIASTRES_PER_POUND;

/** A coupon that is nothing but its discount: on, in date, unlimited. */
const percent = (off: number): CouponTerms => ({
  percentOff: off,
  amountCents: null,
  maxUses: null,
  endsAt: null,
  isActive: true,
});

const amount = (off: number): CouponTerms => ({
  percentOff: null,
  amountCents: off,
  maxUses: null,
  endsAt: null,
  isActive: true,
});

describe("the price today", () => {
  it("is the launch price while places are left", () => {
    const offer = offerNow(LAUNCH, 12);

    expect(offer.priceCents).toBe(pounds(4000));
    expect(offer.fullPriceCents).toBe(pounds(6000));
    expect(offer.offerIsRunning).toBe(true);
    expect(offer.seatsLeft).toBe(38);
    expect(offer.seatsTotal).toBe(50);
  });

  it("is the launch price for the very last place", () => {
    const offer = offerNow(LAUNCH, 49);
    expect(offer.seatsLeft).toBe(1);
    expect(offer.priceCents).toBe(pounds(4000));
  });

  it("returns to the full price by itself when the places run out", () => {
    // Nobody has to switch anything off, and nobody has to be awake.
    const offer = offerNow(LAUNCH, 50);

    expect(offer.priceCents).toBe(pounds(6000));
    expect(offer.offerIsRunning).toBe(false);
    expect(offer.seatsLeft).toBe(0);
  });

  it("stays at the full price if somehow more than the places were sold", () => {
    const offer = offerNow(LAUNCH, 73);
    expect(offer.priceCents).toBe(pounds(6000));
    expect(offer.seatsLeft).toBe(0);
  });

  it("is the full price when there is no offer", () => {
    const offer = offerNow(NO_OFFER, 0);

    expect(offer.priceCents).toBe(pounds(6000));
    expect(offer.offerIsRunning).toBe(false);
    expect(offer.seatsLeft).toBeNull();
    expect(offer.seatsTotal).toBeNull();
  });

  it("is the full price when the offer is paused", () => {
    // A pause keeps the price and the seats, so turning it back on resumes.
    const offer = offerNow({ ...LAUNCH, offerIsOn: false }, 3);
    expect(offer.priceCents).toBe(pounds(6000));
    expect(offer.offerIsRunning).toBe(false);
  });
});

describe("an offer that does not make sense", () => {
  it("is ignored when it is dearer than the full price", () => {
    // The service refuses to save one, but a row written by hand, or by a
    // migration, must not charge the people it was meant to reward more.
    const offer = offerNow({ ...LAUNCH, offerPriceCents: pounds(7000) }, 0);
    expect(offer.priceCents).toBe(pounds(6000));
    expect(offer.offerIsRunning).toBe(false);
  });

  it("is ignored when it is the same as the full price", () => {
    const offer = offerNow({ ...LAUNCH, offerPriceCents: pounds(6000) }, 0);
    expect(offer.offerIsRunning).toBe(false);
  });

  it("is ignored when it is zero or negative", () => {
    for (const price of [0, -1, -pounds(500)]) {
      expect(offerNow({ ...LAUNCH, offerPriceCents: price }, 0).offerIsRunning).toBe(false);
    }
  });

  it("is ignored when it covers no places", () => {
    for (const seats of [0, -3, null]) {
      expect(offerNow({ ...LAUNCH, offerSeats: seats }, 0).offerIsRunning).toBe(false);
    }
  });

  it("is ignored when it has a price but no seat count, or the other way round", () => {
    expect(offerNow({ ...LAUNCH, offerPriceCents: null }, 0).offerIsRunning).toBe(false);
    expect(offerNow({ ...LAUNCH, offerSeats: null }, 0).offerIsRunning).toBe(false);
  });
});

describe("whether a coupon may be used", () => {
  const TEN_PERCENT: CouponTerms = {
    percentOff: 10,
    amountCents: null,
    maxUses: null,
    endsAt: null,
    isActive: true,
  };
  const now = new Date("2026-12-24T12:00:00Z");

  it("may be, when it is on, in date and not used up", () => {
    expect(couponUsable(TEN_PERCENT, 0, now)).toBe(true);
  });

  it("may not be, when it is switched off", () => {
    expect(couponUsable({ ...TEN_PERCENT, isActive: false }, 0, now)).toBe("unusable");
  });

  it("may not be, after its last day has passed", () => {
    const ended = { ...TEN_PERCENT, endsAt: new Date("2026-12-23T21:59:59Z") };
    expect(couponUsable(ended, 0, now)).toBe("unusable");
  });

  it("may be, right up to the last moment of its last day", () => {
    const ending = { ...TEN_PERCENT, endsAt: new Date("2026-12-24T12:00:01Z") };
    expect(couponUsable(ending, 0, now)).toBe(true);
  });

  it("may not be, once its uses are gone", () => {
    const limited = { ...TEN_PERCENT, maxUses: 10 };
    expect(couponUsable(limited, 9, now)).toBe(true);
    expect(couponUsable(limited, 10, now)).toBe("unusable");
    expect(couponUsable(limited, 11, now)).toBe("unusable");
  });

  it("may not be, when it is neither a percentage nor an amount", () => {
    expect(couponUsable({ ...TEN_PERCENT, percentOff: null }, 0, now)).toBe("unusable");
  });

  it("may not be, when it is both", () => {
    // One or the other. Both is a row nobody can read, and whichever the
    // code happened to prefer would be a surprise.
    expect(couponUsable({ ...TEN_PERCENT, amountCents: pounds(500) }, 0, now)).toBe("unusable");
  });

  it("may not be, outside 1–99 percent", () => {
    for (const percent of [0, -5, 100, 150]) {
      expect(couponUsable({ ...TEN_PERCENT, percentOff: percent }, 0, now)).toBe("unusable");
    }
  });

  it("may not be, for an amount of nothing", () => {
    for (const amount of [0, -1]) {
      expect(
        couponUsable({ ...TEN_PERCENT, percentOff: null, amountCents: amount }, 0, now),
      ).toBe("unusable");
    }
  });

  it("gives one identical answer however it fails", () => {
    // Nobody can map out which codes exist, or how popular one is, by
    // reading which refusal they got.
    const ways = [
      { ...TEN_PERCENT, isActive: false },
      { ...TEN_PERCENT, endsAt: new Date("2020-01-01T00:00:00Z") },
      { ...TEN_PERCENT, maxUses: 1 },
      { ...TEN_PERCENT, percentOff: 0 },
    ];
    for (const way of ways) expect(couponUsable(way, 99, now)).toBe("unusable");
  });
});

describe("what a coupon takes off", () => {
  it("comes off the current price, not the full one", () => {
    // 10% off the EGP 4,000 being charged today, not off the 6,000 nobody is
    // paying — which would charge the launch buyer more than a stranger.
    const quote = quoteWith(pounds(4000), percent(10));

    expect(quote.listPriceCents).toBe(pounds(4000));
    expect(quote.payCents).toBe(pounds(3600));
    expect(quote.discountCents).toBe(pounds(400));
  });

  it("takes a flat amount off", () => {
    const quote = quoteWith(pounds(4000), amount(pounds(500)));
    expect(quote.payCents).toBe(pounds(3500));
    expect(quote.discountCents).toBe(pounds(500));
  });

  it("leaves a whole number of pounds", () => {
    // 10% off EGP 3,333 is EGP 2,999.70, which nobody can hand over.
    const quote = quoteWith(pounds(3333), percent(10));

    expect(quote.payCents % PIASTRES_PER_POUND).toBe(0);
    expect(quote.payCents).toBe(pounds(3000));
    // And the discount and the price still agree, exactly.
    expect(quote.listPriceCents - quote.discountCents).toBe(quote.payCents);
  });

  it("rounds the payable up, never the discount", () => {
    // Advertising 10% off and charging 10.01% off is the only direction of
    // this error anybody would ever write in about.
    for (const price of [3333, 1111, 777, 4567, 9999]) {
      const quote = quoteWith(pounds(price), percent(33));
      expect(quote.payCents).toBeGreaterThanOrEqual(
        Math.floor((pounds(price) * 67) / 100 / PIASTRES_PER_POUND) * PIASTRES_PER_POUND,
      );
      expect(quote.payCents % PIASTRES_PER_POUND).toBe(0);
    }
  });

  it("never reaches zero, however large the discount", () => {
    // A free enrolment that looks like a purchase is a hole in the records
    // and in the launch seat count at the same time.
    expect(quoteWith(pounds(4000), percent(99)).payCents).toBeGreaterThan(0);
    expect(quoteWith(pounds(4000), amount(pounds(99_999))).payCents).toBe(pounds(1));
    expect(quoteWith(pounds(1), amount(pounds(500))).payCents).toBe(pounds(1));
  });

  it("agrees with itself for every percentage, at every sensible price", () => {
    for (const price of [1000, 2500, 3333, 4000, 6000, 12_345]) {
      for (let off = 1; off <= 99; off += 1) {
        const quote = quoteWith(pounds(price), percent(off));

        expect(quote.payCents).toBeGreaterThan(0);
        expect(quote.payCents % PIASTRES_PER_POUND).toBe(0);
        expect(quote.payCents).toBeLessThanOrEqual(quote.listPriceCents);
        expect(quote.listPriceCents - quote.discountCents).toBe(quote.payCents);
      }
    }
  });

  it("charges the whole price when there is no coupon", () => {
    const quote = quoteWithout(pounds(4000));
    expect(quote.payCents).toBe(pounds(4000));
    expect(quote.discountCents).toBe(0);
  });
});

/**
 * No price set at all.
 *
 * The owner starts with the price at zero and fills it in later, and until
 * then there is nothing to sell. A coupon applied to nothing used to produce
 * a price of one pound and a discount of minus one pound — the floor that
 * stops a 100% coupon giving the course away was being applied to a course
 * that had no price to discount, so the page offered to sell it for a pound
 * and the bill showed a discount that added to the total.
 */
describe("a course with no price", () => {
  it("cannot be paid for, with a coupon or without one", () => {
    expect(quoteWithout(0).payable).toBe(false);
    expect(quoteWith(0, percent(10)).payable).toBe(false);
    expect(quoteWith(0, amount(pounds(500))).payable).toBe(false);
  });

  it("costs nothing rather than one pound", () => {
    expect(quoteWithout(0).payCents).toBe(0);
    expect(quoteWith(0, percent(10)).payCents).toBe(0);
    expect(quoteWith(0, amount(pounds(500))).payCents).toBe(0);
  });

  it("takes nothing off nothing", () => {
    expect(quoteWith(0, percent(10)).discountCents).toBe(0);
    expect(quoteWith(0, amount(pounds(500))).discountCents).toBe(0);
  });
});

describe("a discount that is never below zero", () => {
  /**
   * The floor is a floor, not a markup. A price under a pound cannot be
   * rounded *up* to one: that charges more than the price on the page.
   */
  it("never charges more than the price it is discounting", () => {
    for (const price of [1, 25, 50, 99, 100, 101, 150]) {
      for (const coupon of [percent(10), percent(99), amount(pounds(500))]) {
        const quote = quoteWith(price, coupon);

        expect(quote.payCents).toBeLessThanOrEqual(quote.listPriceCents);
        expect(quote.discountCents).toBeGreaterThanOrEqual(0);
        expect(quote.listPriceCents - quote.discountCents).toBe(quote.payCents);
      }
    }
  });

  it("is still a price somebody can pay, once there is a price", () => {
    // The floor still does its job wherever there is a pound to floor to.
    expect(quoteWith(pounds(4000), percent(99)).payCents).toBe(pounds(40));
    expect(quoteWith(pounds(4000), amount(pounds(99_999))).payCents).toBe(pounds(1));
    expect(quoteWith(pounds(4000), amount(pounds(99_999))).payable).toBe(true);
  });
});

describe("nonsense that must not become a price", () => {
  it("treats an impossible figure as nothing rather than as NaN", () => {
    const broken = { ...NO_OFFER, priceCents: Number.NaN };
    expect(offerNow(broken, 0).priceCents).toBe(0);

    const quote = quoteWithout(Number.POSITIVE_INFINITY);
    expect(Number.isFinite(quote.payCents)).toBe(true);
  });

  it("ignores a fraction of a piastre", () => {
    expect(offerNow({ ...NO_OFFER, priceCents: 600_000.9 }, 0).priceCents).toBe(600_000);
  });
});
