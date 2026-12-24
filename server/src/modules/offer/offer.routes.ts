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
} from "../../middlewares/rate-limit.js";
import { identifyOptionalAuthUser } from "../../middlewares/rate-subject.js";
import { validate } from "../../middlewares/validate.js";
import * as offerController from "./controllers/offer.controller.js";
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
