import { Router } from "express";
import { validate } from "../../../middlewares/validate.js";
import * as overview from "../controllers/overview.controller.js";
import {
  approveTransferSchema,
  paymentListQuerySchema,
  refuseTransferSchema,
} from "../schemas/overview.schema.js";

/**
 * Mounted at /api/admin/overview and /api/admin/payments, behind
 * `requireAdmin` — the router that mounts these applies the guard.
 *
 * The overview is read only. Payments is not, any more: the two decisions the
 * owner makes about a waiting transfer — **Open course** and **Did not
 * arrive** — are the writes this page grew with the payment stage. Both are
 * POSTs on one payment, both behind `requireAdmin`, and both safe to press
 * twice.
 */
export const adminOverviewRoutes = Router();

adminOverviewRoutes.get("/", overview.overview);

export const adminPaymentRoutes = Router();

adminPaymentRoutes.get("/", validate({ query: paymentListQuerySchema }), overview.payments);

adminPaymentRoutes.post(
  "/:id/approve",
  validate({ body: approveTransferSchema }),
  overview.approvePayment,
);

adminPaymentRoutes.post(
  "/:id/refuse",
  validate({ body: refuseTransferSchema }),
  overview.refusePayment,
);
