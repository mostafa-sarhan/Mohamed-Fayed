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
  // No provider is wired up yet, so no card button is drawn anywhere.
  return false;
}
