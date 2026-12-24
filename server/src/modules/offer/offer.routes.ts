/**
 * The public price, and the student's quote.
 *
 * Two routes, mounted at the top level rather than under /api/admin, because
 * one is read by a signed-out visitor on the home page and the other by a
 * student. The owner's side of the same subject lives under
 * /api/admin/pricing and /api/admin/coupons.
 */

import { Router } from "express";
import { checkoutQuoteLimiter } from "../../middlewares/rate-limit.js";
import { identifyAuthUser } from "../../middlewares/rate-subject.js";
import { requireAuth } from "../../middlewares/require-auth.js";
import { requireVerifiedEmail } from "../../middlewares/require-verified-email.js";
import { validate } from "../../middlewares/validate.js";
import * as offerController from "./controllers/offer.controller.js";
import { quoteSchema } from "./schemas/offer.schema.js";

/** GET /api/offer — what the course costs today. Public. */
export const offerRoutes = Router();

offerRoutes.get("/", offerController.publicOffer);

/** POST /api/checkout/quote — what this student would pay. */
export const checkoutRoutes = Router();

checkoutRoutes.post(
  "/quote",
  requireAuth,
  requireVerifiedEmail,
  identifyAuthUser,
  checkoutQuoteLimiter,
  validate({ body: quoteSchema }),
  offerController.quote,
);
