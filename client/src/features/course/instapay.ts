/**
 * Asking to pay by transfer.
 *
 * One call, and it is the thing that makes the WhatsApp message worth
 * sending: it creates the waiting payment on the server and comes back with
 * the order number. Before the payment stage this page opened WhatsApp with
 * an amount and an email and nothing the owner could match against — so a
 * student said "I paid" and the owner had a bank statement on one side and no
 * record at all on the other.
 *
 * No amount goes up. The figure in the message is the one the server just
 * answered with, not the one the page was showing.
 */

import { apiRequest } from "../../lib/api";

export type TransferAsked = {
  /** The short number the student quotes and the owner searches for. */
  orderNumber: number;
  /** Piastres, from the server. */
  amountCents: number;
  currency: string;
  /** True when this was already waiting from before, rather than made now. */
  existing: boolean;
};

export function askToTransfer(
  couponCode: string | null,
  lang: "ar" | "en",
): Promise<TransferAsked> {
  return apiRequest<TransferAsked>("/checkout/instapay", {
    method: "POST",
    body: { code: couponCode, lang },
  });
}
