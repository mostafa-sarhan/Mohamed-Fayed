import { env } from "../../config/env.js";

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
