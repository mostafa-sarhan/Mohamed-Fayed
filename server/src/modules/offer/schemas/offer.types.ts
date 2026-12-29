/** The shapes the offer routes parse into. */
import type { z } from "zod";
import type {
  couponStateSchema,
  newCouponSchema,
  priceSchema,
  quoteSchema,
} from "./offer.schema.js";

export type QuoteInput = z.infer<typeof quoteSchema>;
export type PriceInput = z.infer<typeof priceSchema>;
export type NewCouponInput = z.infer<typeof newCouponSchema>;
export type CouponStateInput = z.infer<typeof couponStateSchema>;
