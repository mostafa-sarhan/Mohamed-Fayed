/**
 * How long an unfinished payment keeps a launch place and a coupon use.
 *
 * A hold is what makes it honest to show somebody a price and then charge
 * it. Without one, two students on the provider's page at the same moment are
 * both told there is one place left, both pay, and one of them has bought
 * something that no longer exists. With one, the place is theirs while they
 * are actually paying, and goes back when they wander off.
 *
 * The two windows are different because the two waits are different. A card
 * student is on XPay's page now: thirty minutes is longer than anybody takes,
 * and short enough that a place left behind comes back the same morning. An
 * InstaPay student has to open their banking app and the owner has to look at
 * his statement, which realistically means tomorrow — so the place is held
 * over a night and a working day, and after that the transfer is still
 * reviewable but is no longer keeping a place from anyone.
 */

/** A card attempt holds its place for half an hour. */
export const CARD_HOLD_MS = 30 * 60 * 1000;

/** A transfer waiting on the owner holds its place for two days. */
export const INSTAPAY_HOLD_MS = 48 * 60 * 60 * 1000;

export function cardHoldUntil(now: Date = new Date()): Date {
  return new Date(now.getTime() + CARD_HOLD_MS);
}

export function instapayHoldUntil(now: Date = new Date()): Date {
  return new Date(now.getTime() + INSTAPAY_HOLD_MS);
}
