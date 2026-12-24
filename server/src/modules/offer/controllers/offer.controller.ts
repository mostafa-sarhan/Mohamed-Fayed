/**
 * The price a student is shown, and the quote a coupon produces.
 *
 * Both answers are built by the server from the database. Neither route
 * accepts an amount: the only thing a student may send is a coupon code.
 */

import type { RequestHandler } from "express";
import { PIASTRES_PER_POUND } from "../../../lib/money/pricing.js";
import { CARD_MINIMUM_CENTS, cardCanCharge } from "../../../lib/payments/card-provider.js";
import type { QuoteInput } from "../schemas/offer.types.js";
import { currentOffer, quoteFor } from "../services/offer.service.js";

/**
 * What the course costs today. Public, and deliberately dull.
 *
 * The home page reads this, so it is the one place where the price on the
 * site and the price at the till cannot disagree.
 */
export const publicOffer: RequestHandler = async (_req, res) => {
  const offer = await currentOffer();

  res.json({
    priceCents: offer.priceCents,
    fullPriceCents: offer.fullPriceCents,
    currency: offer.currency,
    offerIsRunning: offer.offerIsRunning,
    seatsLeft: offer.seatsLeft,
    seatsTotal: offer.seatsTotal,
    isEnrollmentOpen: offer.isEnrollmentOpen,
  });
};

/**
 * What this student would pay, with the code they typed.
 *
 * Open to a visitor: somebody tries a code before deciding whether to buy, so
 * before there is any reason to have an account. A code that does not work is not an error — the answer is the price without it, and
 * `couponApplied: false`. One shape for every outcome, so nobody can map the
 * coupons by reading the refusals.
 */
export const quote: RequestHandler = async (req, res) => {
  const { code } = req.body as QuoteInput;
  const answer = await quoteFor(code, req.auth?.userId ?? null);

  res.json({
    listPriceCents: answer.listPriceCents,
    discountCents: answer.discountCents,
    payCents: answer.payCents,
    // False while the owner has not set a price. The page draws no figures
    // and no button in that state; this says so rather than leaving it to be
    // inferred from a zero.
    payable: answer.payable,
    couponApplied: answer.couponApplied,
    couponCode: answer.couponCode,
    pounds: answer.payCents / PIASTRES_PER_POUND,
    /*
     * Whether a card could take this amount, and the floor it is measured
     * against.
     *
     * A coupon can take the price under what XPay will charge. The server
     * refuses the card in that case, so the page has to know before it draws
     * the button — otherwise the student presses it and is told only that it
     * did not go through. The figure travels with the answer so the page can
     * name it in either language without writing a fifty of its own.
     */
    cardPayable: answer.payable && cardCanCharge(answer.payCents),
    cardMinimumCents: CARD_MINIMUM_CENTS,
  });
};
