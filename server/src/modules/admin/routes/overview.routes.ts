import { Router } from "express";
import { validate } from "../../../middlewares/validate.js";
import * as overview from "../controllers/overview.controller.js";
import { paymentListQuerySchema } from "../schemas/overview.schema.js";

/**
 * Mounted at /api/admin/overview and /api/admin/payments, behind
 * `requireAdmin` — the router that mounts these applies the guard.
 *
 * Read only, both of them, and that is not an accident of what the pages
 * happen to need yet: approving a transfer arrives with the payment stage,
 * and until it does there is nothing here that writes.
 */
export const adminOverviewRoutes = Router();

adminOverviewRoutes.get("/", overview.overview);

export const adminPaymentRoutes = Router();

adminPaymentRoutes.get("/", validate({ query: paymentListQuerySchema }), overview.payments);
