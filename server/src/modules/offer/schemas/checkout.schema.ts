/**
 * What the paying routes accept.
 *
 * A coupon code, or nothing. That is the entire surface.
 *
 * `.strict()` is the load-bearing word in this file. Zod would otherwise drop
 * unknown keys quietly, which is the wrong failure: a client sending
 * `{ code: "X", payCents: 100 }` would be charged correctly and told nothing,
 * and the next person to read the route would have no way to know that the
 * field had ever been sent. Strict turns it into a refusal with the offending
 * key named — so an attempt to send an amount, a price or "paid" is a 400 that
 * shows up in the logs, and the tests can prove it.
 */

import { z } from "zod";
import { COUPON_CODE } from "./offer.schema.js";

export const cardCheckoutSchema = z
  .object({
    code: COUPON_CODE.nullish().transform((value) => value ?? null),
    /** Which language XPay's own page should be in. Not a price. */
    lang: z.enum(["ar", "en"]).default("ar"),
  })
  .strict();

export const instapayCheckoutSchema = z
  .object({
    code: COUPON_CODE.nullish().transform((value) => value ?? null),
    /** Which language the receipt and any refusal are written in. */
    lang: z.enum(["ar", "en"]).default("ar"),
  })
  .strict();
