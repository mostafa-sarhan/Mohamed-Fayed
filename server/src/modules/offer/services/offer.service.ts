/**
 * The price, the launch offer and the coupons, as the database holds them.
 *
 * The arithmetic is not here — it is in `lib/money/pricing.ts`, which is pure
 * and tested exhaustively. This file does the two things that need a
 * database: counting what has actually been sold, and reading and writing the
 * rows. Keeping the two apart is what makes it possible to be sure about the
 * money without standing up a database to ask.
 */

import { PaymentStatus, Prisma, type Coupon } from "@prisma/client";
import { prisma } from "../../../config/prisma.js";
import { endOfCairoDay } from "../../../lib/time/cairo.js";
import { AppError } from "../../../utils/app-error.js";
import {
  couponUsable,
  offerNow,
  quoteWith,
  quoteWithout,
  type CourseMoney,
  type Offer,
  type Quote,
} from "../../../lib/money/pricing.js";

/** The one course. Everything here is about it. */
async function theCourse(): Promise<
  CourseMoney & { id: string; currency: string; isEnrollmentOpen: boolean }
> {
  const course = await prisma.course.findFirst({
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      currency: true,
      isEnrollmentOpen: true,
      priceCents: true,
      offerPriceCents: true,
      offerSeats: true,
      offerIsOn: true,
      offerStartedAt: true,
    },
  });

  if (course === null) throw new AppError(404, "COURSE_NOT_FOUND", "There is no course yet.");
  return course;
}

/**
 * How many launch places have been taken.
 *
 * A place is a **paid** payment, since the offer started, belonging to a
 * student whose enrolment has not been revoked. Each of those three is a
 * decision:
 *
 * - **Paid**, not pending: an InstaPay transfer waiting to be approved has
 *   not taken a place, or a student could hold one open by never paying.
 * - **Since the offer started**: otherwise a second offer would open with
 *   its places already gone, and nobody would understand why.
 * - **Not revoked**: a refunded or withdrawn enrolment gives its place back.
 *
 * A free grant has no paid payment, so it takes nothing — giving somebody the
 * course should not cost a paying student their launch price.
 *
 * **And a place being held.** A student on XPay's page, or a transfer waiting
 * for the owner to look at it, has not paid yet and still must not be sold
 * the same place twice. So a PENDING payment whose `holdsUntil` has not
 * passed counts exactly as a paid one does, and stops counting the moment it
 * lapses — without anything having to run to make that happen. See
 * `lib/payments/holds.ts` for how long, and why the two waits differ.
 *
 * The count is deliberately one query over both: the page, the dashboard and
 * the checkout all come here, so there is no second definition of "taken"
 * anywhere that could drift from this one.
 *
 * `forBuyer` leaves one person's own unfinished attempts out. The last place
 * is held *for* him, so counting it *against* him would mean that going back
 * from XPay's page and pressing pay again finds the offer over, and asks him
 * the full price for the place he is standing in.
 */
export async function seatsTaken(
  courseId: string,
  since: Date | null,
  forBuyer: string | null = null,
): Promise<number> {
  const paid: Prisma.PaymentWhereInput = {
    status: PaymentStatus.PAID,
    enrollment: { is: { revokedAt: null } },
    ...(since === null ? {} : { paidAt: { gte: since } }),
  };

  const held: Prisma.PaymentWhereInput = {
    status: PaymentStatus.PENDING,
    holdsUntil: { gt: new Date() },
    ...(forBuyer === null ? {} : { userId: { not: forBuyer } }),
    // Held *since the offer started*, by when the attempt was made: a hold
    // has no paidAt to go by, and createdAt is the moment the place was
    // claimed, which is the thing being counted.
    ...(since === null ? {} : { createdAt: { gte: since } }),
  };

  return prisma.payment.count({ where: { courseId, OR: [paid, held] } });
}

/** What the course costs right now, and how many launch places are left. */
export async function currentOffer(
  forBuyer: string | null = null,
): Promise<Offer & { currency: string; isEnrollmentOpen: boolean }> {
  const course = await theCourse();
  const taken = course.offerIsOn
    ? await seatsTaken(course.id, course.offerStartedAt, forBuyer)
    : 0;

  return {
    ...offerNow(course, taken),
    currency: course.currency,
    isEnrollmentOpen: course.isEnrollmentOpen,
  };
}

/**
 * How many times a coupon has been used: counted from the payments.
 *
 * Paid uses and live holds together, for the same reason as the places above
 * — a coupon limited to ten uses must not be given to an eleventh student
 * while the tenth is on the provider's page paying with it. A hold that
 * lapses stops counting by itself. `forBuyer` as above.
 */
export async function couponUses(
  couponId: string,
  forBuyer: string | null = null,
): Promise<number> {
  return prisma.payment.count({
    where: {
      couponId,
      OR: [
        { status: PaymentStatus.PAID },
        {
          status: PaymentStatus.PENDING,
          holdsUntil: { gt: new Date() },
          ...(forBuyer === null ? {} : { userId: { not: forBuyer } }),
        },
      ],
    },
  });
}

/**
 * What a student would pay, with a coupon or without one.
 *
 * `code` is whatever the student typed. A code that does not work — unknown,
 * switched off, out of date, used up — is not an error: the price without it
 * is still the answer, and `couponApplied` says plainly that it was not used.
 * One shape, one answer, nothing to tell apart.
 */
export async function quoteFor(
  code: string | null,
  forBuyer: string | null = null,
): Promise<
  Quote & { couponApplied: boolean; couponCode: string | null; couponId: string | null }
> {
  const offer = await currentOffer(forBuyer);

  if (code === null || code.trim() === "") {
    return {
      ...quoteWithout(offer.priceCents),
      couponApplied: false,
      couponCode: null,
      couponId: null,
    };
  }

  const coupon = await prisma.coupon.findUnique({ where: { code: normalizeCode(code) } });
  if (coupon === null) {
    return {
      ...quoteWithout(offer.priceCents),
      couponApplied: false,
      couponCode: null,
      couponId: null,
    };
  }

  const uses = await couponUses(coupon.id, forBuyer);
  if (couponUsable(coupon, uses, new Date()) !== true) {
    return {
      ...quoteWithout(offer.priceCents),
      couponApplied: false,
      couponCode: null,
      couponId: null,
    };
  }

  return {
    ...quoteWith(offer.priceCents, coupon),
    couponApplied: true,
    couponCode: coupon.code,
    couponId: coupon.id,
  };
}

/* -- the owner's side ------------------------------------------------------ */

export type PriceChange = {
  priceCents: number;
  offerPriceCents: number | null;
  offerSeats: number | null;
  offerIsOn: boolean;
};

/**
 * Change the price, or the offer, or both.
 *
 * The checks here are the ones the database cannot make. An offer dearer than
 * the full price, or free, or for nobody, is refused rather than quietly
 * ignored — the owner typed it, and silence would leave them believing it had
 * been saved.
 *
 * `offerStartedAt` is set the first time an offer is switched on and left
 * alone afterwards, so pausing and resuming keeps the places already sold.
 * Changing the offer's price or its number of places starts it afresh: those
 * are a different offer, and counting the old sales against it would end it
 * before anybody saw it.
 */
export async function changePrice(change: PriceChange): Promise<Offer> {
  const course = await theCourse();

  if (!Number.isInteger(change.priceCents) || change.priceCents <= 0) {
    throw new AppError(422, "VALIDATION_FAILED", "The full price must be more than nothing.");
  }

  if (change.offerIsOn) {
    if (change.offerPriceCents === null || change.offerSeats === null) {
      throw new AppError(
        422,
        "VALIDATION_FAILED",
        "An offer needs a price and a number of places.",
      );
    }
    if (change.offerPriceCents <= 0) {
      throw new AppError(422, "VALIDATION_FAILED", "The offer price must be more than nothing.");
    }
    if (change.offerPriceCents >= change.priceCents) {
      throw new AppError(
        422,
        "VALIDATION_FAILED",
        "The offer price must be lower than the full price.",
      );
    }
    if (change.offerSeats <= 0) {
      throw new AppError(422, "VALIDATION_FAILED", "An offer needs at least one place.");
    }
  }

  const sameTerms =
    change.offerPriceCents === course.offerPriceCents && change.offerSeats === course.offerSeats;

  /*
   * Resuming, not relaunching.
   *
   * What matters is that this offer has run before on these terms, not that
   * it is running at this instant — a paused offer has `offerIsOn: false` by
   * definition, so asking that question here would restart the clock on every
   * resume and hand back every place already sold.
   */
  const ranBefore = course.offerStartedAt !== null && sameTerms;

  const startedAt = !change.offerIsOn
    ? course.offerStartedAt
    : ranBefore
      ? course.offerStartedAt
      : new Date();

  await prisma.course.update({
    where: { id: course.id },
    data: {
      priceCents: change.priceCents,
      offerPriceCents: change.offerPriceCents,
      offerSeats: change.offerSeats,
      offerIsOn: change.offerIsOn,
      offerStartedAt: startedAt,
    },
  });

  return currentOffer();
}

/** A coupon with the one thing the row does not hold: how often it was used. */
export type CouponWithUses = Coupon & { uses: number; payCents: number };

/** Every coupon, newest first, each with its real use count and its price. */
export async function listCoupons(): Promise<CouponWithUses[]> {
  const [coupons, offer] = await Promise.all([
    prisma.coupon.findMany({ orderBy: { createdAt: "desc" } }),
    currentOffer(),
  ]);

  /*
   * Counted the same way the limit is enforced: paid uses **and** live holds.
   *
   * This used to count PAID alone, which meant the owner could read "3 of 5
   * used" in the table while the sixth student was being refused — because
   * `couponUses`, the count `holdAndCreate` actually checks `maxUses`
   * against, includes a student who is on XPay's page with the code right
   * now. Two numbers for one thing, and the one on the screen was the one
   * that was not true.
   */
  const counts = await prisma.payment.groupBy({
    by: ["couponId"],
    where: {
      couponId: { not: null },
      OR: [
        { status: PaymentStatus.PAID },
        { status: PaymentStatus.PENDING, holdsUntil: { gt: new Date() } },
      ],
    },
    _count: { _all: true },
  });
  const used = new Map(counts.map((row) => [row.couponId, row._count._all]));

  return coupons.map((coupon) => ({
    ...coupon,
    uses: used.get(coupon.id) ?? 0,
    // What a student would pay with it today, which is the figure the owner
    // actually cares about and the one the design puts in the table.
    payCents: quoteWith(offer.priceCents, coupon).payCents,
  }));
}

export type NewCoupon = {
  code: string;
  percentOff: number | null;
  amountCents: number | null;
  maxUses: number | null;
  /** The last day it works, as a plain date, e.g. "2027-01-31". */
  endsOn: string | null;
};

/** Make a coupon. The code is stored upper case, so case cannot divide it. */
export async function createCoupon(input: NewCoupon, byUserId: string): Promise<CouponWithUses> {
  const code = normalizeCode(input.code);

  const onePercent = input.percentOff !== null && input.amountCents === null;
  const oneAmount = input.amountCents !== null && input.percentOff === null;
  if (!onePercent && !oneAmount) {
    throw new AppError(
      422,
      "VALIDATION_FAILED",
      "A coupon is either a percentage or an amount, not both and not neither.",
    );
  }

  const existing = await prisma.coupon.findUnique({ where: { code } });
  if (existing !== null) {
    throw new AppError(409, "COUPON_EXISTS", "There is already a coupon with that code.");
  }

  const coupon = await prisma.coupon.create({
    data: {
      code,
      percentOff: input.percentOff,
      amountCents: input.amountCents,
      maxUses: input.maxUses,
      endsAt: endOfDayInCairo(input.endsOn),
      createdById: byUserId,
    },
  });

  const offer = await currentOffer();
  return { ...coupon, uses: 0, payCents: quoteWith(offer.priceCents, coupon).payCents };
}

/**
 * Switch a coupon on or off.
 *
 * This is what "removing" a coupon means. A coupon is never deleted: it is
 * part of the record of what a student was charged and why, and deleting one
 * turns every payment behind it into an unexplained amount.
 */
export async function setCouponActive(id: string, isActive: boolean): Promise<CouponWithUses> {
  const existing = await prisma.coupon.findUnique({ where: { id } });
  if (existing === null) throw new AppError(404, "NOT_FOUND", "There is no such coupon.");

  const coupon = await prisma.coupon.update({ where: { id }, data: { isActive } });
  const [uses, offer] = await Promise.all([couponUses(id), currentOffer()]);

  return { ...coupon, uses, payCents: quoteWith(offer.priceCents, coupon).payCents };
}

/* -- small shared pieces --------------------------------------------------- */

/** Upper case and trimmed: one code, however it was typed. */
export function normalizeCode(code: string): string {
  return code.trim().toUpperCase();
}

/**
 * The instant a given day ends in Cairo.
 *
 * A coupon that "ends on 31 January" has to work all through the 31st for the
 * student holding it, who is in Cairo — not until midnight UTC, which is 2am
 * on the 1st there, nor until midnight on the server, which is wherever the
 * server happens to be.
 *
 * The offset used to be written in here as a flat two hours, on the grounds
 * that Egypt had not observed summer time since 2023. It was reinstated in
 * 2023, and is kept from the last Friday of April to the last Thursday of
 * October — so for six months of the year every coupon went on working for
 * an hour into the next day. It now comes from the Africa/Cairo zone data,
 * where the answer is maintained by people who follow these decisions; see
 * lib/time/cairo.ts.
 */
export function endOfDayInCairo(day: string | null): Date | null {
  if (day === null || day.trim() === "") return null;

  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day.trim());
  if (match === null) {
    throw new AppError(422, "VALIDATION_FAILED", "A last day looks like 2027-01-31.");
  }

  const [, year, month, date] = match;
  return endOfCairoDay(Number(year), Number(month), Number(date));
}
