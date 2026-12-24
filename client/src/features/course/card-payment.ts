/**
 * ═══════════════════════════════════════════════════════════════════════════
 *   THE ONE PLACE THE CARD PAYMENT STAGE CONNECTS, ON THE CLIENT.
 *
 *   `server/src/lib/payments/card-provider.ts` is its other half: that one
 *   decides whether a card may be offered at all, this one is what happens
 *   when somebody chooses it and presses the button.
 *
 *   When a provider is chosen, the body of `startCardPayment` becomes the
 *   call that opens its checkout — and nothing else on the course page
 *   changes, because the button already comes here and the price it is about
 *   to charge already comes from the server.
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * **No provider is called today, and the button cannot be reached today.**
 * The card option is only drawn when the server reports it available, and
 * the server reports it available only when a provider is set up — which it
 * is not. So this is a seam, kept honest by being typed and called rather
 * than described in a comment somewhere.
 *
 * Two rules for whoever fills it in:
 *
 * 1. **The amount is not a parameter here, and must not become one.** What
 *    is charged is decided by the server from the coupon code, at the moment
 *    of charging. Passing an amount from the browser into a provider call is
 *    how a course gets sold for one pound.
 * 2. **It returns a promise and may reject.** The button shows its spinner
 *    until this settles and says so plainly if it fails. It must not leave
 *    somebody looking at a spinner because a provider never answered.
 */

/** What the page knows about the attempt. Never an amount. */
export type CardPayment = {
  /** The code the server accepted, so the charge can be made with it. */
  couponCode: string | null;
};

export class CardNotReady extends Error {
  constructor() {
    super("Card payment is not connected yet.");
    this.name = "CardNotReady";
  }
}

export function startCardPayment(payment: CardPayment): Promise<never> {
  // ── The next stage replaces the body, and only the body. ────────────────
  void payment;
  return Promise.reject(new CardNotReady());
}
