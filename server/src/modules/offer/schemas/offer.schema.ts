/**
 * What the offer and coupon routes accept.
 *
 * Note what is missing: no route anywhere takes a price from a student. The
 * quote route takes a coupon code and nothing else, and the amount comes back
 * from the server. A route that accepted `payCents` would let anybody buy the
 * course for one pound, however carefully the rest was written.
 */

import { z } from "zod";

/** Upper case, 3–20 letters and digits. Case is normalised before storing. */
export const COUPON_CODE = z
  .string()
  .trim()
  .min(3, "A code is at least 3 characters.")
  .max(20, "A code is at most 20 characters.")
  .regex(/^[A-Za-z0-9]+$/u, "A code is letters and digits only.");

/** A student asking what they would pay. A code, or nothing at all. */
export const quoteSchema = z.object({
  code: COUPON_CODE.nullish().transform((value) => value ?? null),
});

/** Whole pounds from the dashboard, turned into the piastres we store. */
const POUNDS = z
  .number()
  .int("A price is a whole number of pounds.")
  .positive("A price is more than nothing.")
  .max(10_000_000, "That is not a price.");

export const priceSchema = z
  .object({
    pricePounds: POUNDS,
    offerPricePounds: POUNDS.nullish().transform((value) => value ?? null),
    offerSeats: z.number().int().positive().max(1_000_000).nullish().transform((v) => v ?? null),
    offerIsOn: z.boolean(),
  })
  .strict();

export const newCouponSchema = z
  .object({
    code: COUPON_CODE,
    /** Exactly one of these two. The service says so plainly if not. */
    percentOff: z.number().int().min(1).max(99).nullish().transform((v) => v ?? null),
    amountPounds: POUNDS.nullish().transform((v) => v ?? null),
    maxUses: z.number().int().positive().max(1_000_000).nullish().transform((v) => v ?? null),
    endsOn: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/u, "A last day looks like 2027-01-31.")
      .nullish()
      .transform((v) => v ?? null),
  })
  .strict();

export const couponStateSchema = z.object({ isActive: z.boolean() }).strict();
