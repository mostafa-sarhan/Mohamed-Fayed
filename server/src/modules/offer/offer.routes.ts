/**
 * The public price, and the student's quote.
 *
 * Two routes, mounted at the top level rather than under /api/admin, because
 * one is read by a signed-out visitor on the home page and the other by a
 * student. The owner's side of the same subject lives under
 * /api/admin/pricing and /api/admin/coupons.
 */

import { Router } from "express";
import { optionalAuth } from "../../middlewares/optional-auth.js";
import {
  checkoutQuoteIpLimiter,
  checkoutQuoteLimiter,
  checkoutStartLimiter,
} from "../../middlewares/rate-limit.js";
import { identifyOptionalAuthUser } from "../../middlewares/rate-subject.js";
import { requireAuth } from "../../middlewares/require-auth.js";
import { requireVerifiedEmail } from "../../middlewares/require-verified-email.js";
import { validate } from "../../middlewares/validate.js";
import * as checkoutController from "./controllers/checkout.controller.js";
import * as offerController from "./controllers/offer.controller.js";
import {
  cardCheckoutSchema,
  instapayCheckoutSchema,
} from "./schemas/checkout.schema.js";
import { quoteSchema } from "./schemas/offer.schema.js";

/** GET /api/offer — what the course costs today. Public. */
export const offerRoutes = Router();

offerRoutes.get("/", offerController.publicOffer);

/**
 * POST /api/checkout/quote — what the course would cost with this code.
 *
 * **Open to a visitor**, which is a change from when it was first written.
 * The course page lets somebody try a coupon before they have an account, and
 * refusing them here would mean the page could only promise that the code
 * might work — so the one moment a discount is worth anything, the moment
 * somebody decides whether to buy, would be the one moment it could not be
 * shown.
 *
 * Nothing is given away by opening it. The answer depends on the code and on
 * the database, never on who asked; every code that does not work — unknown,
 * switched off, out of date, used up — produces one identical answer; and no
 * route here has ever accepted an amount, so a quote is a statement about the
 * price and not a step towards paying one.
 *
 * `requireVerifiedEmail` went with the sign-in requirement, and had to: it
 * guarded the step before a payment, and this is no longer that step. The
 * confirmed address is still proved where it is actually needed, at the point
 * a payment is taken.
 *
 * Counted twice over: per account for a student, per address for a visitor.
 * See the two limiters, which divide the traffic rather than doubling up.
 */
export const checkoutRoutes = Router();

checkoutRoutes.post(
  "/quote",
  optionalAuth,
  identifyOptionalAuthUser,
  checkoutQuoteLimiter,
  checkoutQuoteIpLimiter,
  validate({ body: quoteSchema }),
  offerController.quote,
);

/*
 * The two routes that start a payment, and the one the return page asks.
 *
 * `requireAuth` and `requireVerifiedEmail` both, and the service checks the
 * same two facts again from the database. That is not belt and braces for its
 * own sake: the guard proves who is asking, and the service's own read is
 * what makes a suspension applied one second ago count against a request that
 * was already in flight. Money is the one place that distinction is worth the
 * second query.
 *
 * Neither route accepts an amount. See `checkout.schema.ts` for the `.strict()`
 * that turns an attempt to send one into a 400 rather than a silent drop.
 */
checkoutRoutes.post(
  "/card",
  requireAuth,
  requireVerifiedEmail,
  checkoutStartLimiter,
  validate({ body: cardCheckoutSchema }),
  checkoutController.card,
);

checkoutRoutes.post(
  "/instapay",
  requireAuth,
  requireVerifiedEmail,
  checkoutStartLimiter,
  validate({ body: instapayCheckoutSchema }),
  checkoutController.instapay,
);

/**
 * How is my payment going?
 *
 * Signed in, and a student only ever sees his own — the owner is part of the
 * query rather than a comparison after it, so another student's session id is
 * indistinguishable from one that never existed.
 */
checkoutRoutes.get(
  "/payment/:sessionId",
  requireAuth,
  checkoutController.paymentStatus,
);

/** The transfer this student is waiting on, for the course page. */
checkoutRoutes.get("/waiting", requireAuth, checkoutController.waiting);
