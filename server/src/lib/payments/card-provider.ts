import { env } from "../../config/env.js";
import { PIASTRES_PER_POUND } from "../money/pricing.js";

/**
 * The least XPay will charge: fifty pounds.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 *   THE ONE PLACE THE FIFTY IS WRITTEN DOWN.
 *
 *   The checkout refuses a card below it, the quote tells the page about it
 *   so the card button is never offered for an amount that cannot be
 *   charged, and the dashboard warns the owner while he is still writing the
 *   coupon. All three read this.
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * XPay refuses a session under EGP 50 outright. Before this existed, a coupon
 * generous enough to go under it produced a price the page showed, a button
 * the student pressed, and an error that said only that it had not gone
 * through — with nothing anywhere to say why, for the student or the owner.
 *
 * **InstaPay has no such floor.** A transfer is a transfer, so a price below
 * fifty is still payable that way, and the one method being unavailable must
 * never read as the course being unbuyable.
 */
export const CARD_MINIMUM_CENTS = 50 * PIASTRES_PER_POUND;

/** Whether an amount is one a card can actually be charged for. */
export function cardCanCharge(amountCents: number): boolean {
  return amountCents >= CARD_MINIMUM_CENTS;
}

/**
 * Whether the card provider is set up on this server.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 *   THE ONE PLACE THE CARD PAYMENT STAGE CONNECTS.
 *
 *   Nothing else in this codebase talks to a card provider, and nothing else
 *   decides whether card payment is on offer. When the provider is chosen,
 *   this function reads whatever its keys are called out of `env` and says
 *   true once they are all there — and the rest of the application follows,
 *   because every other part already asks here.
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * It is a function and not a constant so that the answer can come from the
 * environment later without a single caller changing.
 *
 * The distinction this draws matters, and is the reason it is not merged with
 * the owner's `isCardPaymentOn` switch: that switch is a *wish* — the owner
 * saying they would like to take cards — and this is a *fact* about the
 * server. A site offering a card button that no server can charge is worse
 * than one offering InstaPay alone: the student fills in the form, presses
 * the button and nothing happens, and they conclude the course is broken
 * rather than that a feature is unfinished.
 */
export function isCardProviderReady(): boolean {
  /*
   * XPay, and all three of its values.
   *
   * `env` has already refused to start with some but not all of them, so in
   * a running process this is really one question asked three ways. It is
   * still asked three ways: the check that matters is "can this server
   * actually complete a card payment", and that needs a key to create the
   * session, a webhook secret to be told it succeeded, and a public address
   * to send the student back to. Reading all three keeps this honest if the
   * refinement is ever relaxed.
   */
  return (
    env.XPAY_SECRET_KEY !== undefined &&
    env.XPAY_WEBHOOK_SECRET !== undefined &&
    env.PUBLIC_SITE_URL !== undefined
  );
}
