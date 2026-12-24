/**
 * ═══════════════════════════════════════════════════════════════════════════
 *   THE ONE PLACE THE CARD PAYMENT STAGE CONNECTS, ON THE CLIENT.
 *
 *   `server/src/lib/payments/card-provider.ts` is its other half: that one
 *   decides whether a card may be offered at all, this one is what happens
 *   when somebody chooses it and presses the button.
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * Now filled in, and the two rules it was written under still hold — they are
 * the reason it looks the way it does:
 *
 * 1. **The amount is not a parameter here, and has not become one.** What is
 *    charged is decided by the server from the coupon code, at the moment of
 *    charging. The body this sends is a code and a language. The server's
 *    schema is `.strict()`, so an amount added here later would be a 422
 *    rather than a sale.
 * 2. **It returns a promise and may reject.** The button shows its spinner
 *    until this settles and says so plainly if it fails.
 *
 * What it does *not* do is decide anything. It asks the server to start a
 * payment and hands back the address the server vouched for — the server has
 * already checked that address is https on XPay's own host, because a
 * redirect target is the one field that turns a compromised provider answer
 * into our students landing on somebody else's payment page.
 */

import { apiRequest } from "../../lib/api";

/** What the page knows about the attempt. Never an amount. */
export type CardPayment = {
  /** The code the server accepted, so the charge can be made with it. */
  couponCode: string | null;
  /** Which language XPay's own page should be in. */
  lang: "ar" | "en";
};

/** What the server answers: where to go, and the number to quote. */
export type CardStarted = {
  url: string;
  orderNumber: number;
};

export class CardNotReady extends Error {
  constructor() {
    super("Card payment is not connected yet.");
    this.name = "CardNotReady";
  }
}

/**
 * Starts a card payment and sends the browser to XPay.
 *
 * The navigation is a plain assignment rather than a new tab. A payment is
 * not a side errand: the student should come back to the return page in the
 * same tab they left from, with their history intact, and a popup blocker
 * must not be able to swallow the one step that takes the money.
 */
export async function startCardPayment(payment: CardPayment): Promise<void> {
  const started = await apiRequest<CardStarted>("/checkout/card", {
    method: "POST",
    body: { code: payment.couponCode, lang: payment.lang },
  });

  if (typeof started.url !== "string" || !started.url.startsWith("https://")) {
    // The server vouches for this address; this is the belt to that braces.
    // Never navigate to something we were handed and cannot recognise.
    throw new CardNotReady();
  }

  window.location.assign(started.url);
}
