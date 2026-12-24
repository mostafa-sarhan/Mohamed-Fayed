/**
 * The owner's price and coupons. Behind `requireAdmin`, like everything else
 * the dashboard reaches.
 */

import { Router } from "express";
import { validate } from "../../../middlewares/validate.js";
import {
  couponStateSchema,
  newCouponSchema,
  priceSchema,
} from "../../offer/schemas/offer.schema.js";
import * as pricing from "../controllers/pricing.controller.js";

export const adminPricingRoutes = Router();

adminPricingRoutes.get("/", pricing.readPricing);
adminPricingRoutes.put("/", validate({ body: priceSchema }), pricing.writePricing);

export const adminCouponRoutes = Router();

adminCouponRoutes.get("/", pricing.readCoupons);
adminCouponRoutes.post("/", validate({ body: newCouponSchema }), pricing.addCoupon);
// No DELETE. Switching one off is what removing it means — see the controller.
adminCouponRoutes.patch(
  "/:id",
  validate({ body: couponStateSchema }),
  pricing.changeCoupon,
);
