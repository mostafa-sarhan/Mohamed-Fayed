import { z } from "zod";

/**
 * What the two read-only dashboard routes accept.
 *
 * Overview takes nothing: it is always "this month, in Cairo", and a month
 * in the query would be a second way of being wrong about which month the
 * owner is in. Payments takes the three things its page can change.
 *
 * Strict objects, like the rest of the admin schemas: an unknown key is a
 * mistake worth hearing about rather than something to ignore.
 */

/**
 * Text Postgres can actually hold.
 *
 * A `text` column cannot store `\u0000`, and sending one raises a driver
 * error that arrives as a 500 — a server fault for what is plainly a bad
 * request.
 */
const storableText = z
  .string()
  .refine((value) => !value.includes("\u0000"), "That text contains a character we cannot store.");

/**
 * The views along the top of the payments list.
 *
 * Four, and every payment is in exactly one of them, so the counts beside
 * them add up to the total. `failed` is therefore everything that is not
 * waiting and did not end with the money kept: refused, cancelled and
 * refunded alike.
 */
export const PAYMENT_TABS = ["all", "pending", "paid", "failed"] as const;
export type PaymentTab = (typeof PAYMENT_TABS)[number];

/** How many rows one page holds. The same 25 the students list uses. */
export const PAYMENTS_PAGE_SIZE = 25;

const search = storableText
  .trim()
  .max(120, "That search is too long.")
  // Collapse runs of whitespace, so "sara  ali" and "sara ali" are one query.
  .transform((value) => value.replaceAll(/\s+/g, " "));

export const paymentListQuerySchema = z.strictObject({
  tab: z.enum(PAYMENT_TABS).default("all"),
  q: search.optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});

export type PaymentListQuery = z.infer<typeof paymentListQuerySchema>;

/**
 * **Open course**: an optional transfer reference, and nothing else.
 *
 * No amount. What the student is charged was settled when they asked for the
 * transfer, and is stored on the row — the owner is confirming that the money
 * arrived, not deciding how much it was. A dashboard that could change the
 * figure at this point would be a dashboard where the receipt and the bank
 * statement can disagree.
 */
export const approveTransferSchema = z
  .object({
    reference: z
      .string()
      .trim()
      .min(3, "A reference is at least 3 characters.")
      .max(64, "A reference is at most 64 characters.")
      .nullish()
      .transform((value) => value ?? null),
  })
  .strict();

/** **Did not arrive**: a reason, which the student is told. */
export const refuseTransferSchema = z
  .object({
    reason: z
      .string()
      .trim()
      .min(3, "Say why, so the student knows what to do.")
      .max(300, "Keep the reason short."),
  })
  .strict();
