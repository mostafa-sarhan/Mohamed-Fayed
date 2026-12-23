import { Router } from "express";
import { adminSetupIpLimiter, adminSetupTokenLimiter } from "../../../middlewares/rate-limit.js";
import { validate } from "../../../middlewares/validate.js";
import * as setup from "../controllers/setup.controller.js";
import {
  setupCheckSchema,
  setupPasswordSchema,
  setupTotpConfirmSchema,
  setupTotpStartSchema,
} from "../schemas/setup.schema.js";

/**
 * Mounted at /api/admin/setup, with no guard: the setup link is the
 * credential, and anyone holding it has no session to be checked.
 *
 * The per-IP guard runs first on each route — it is a counter in memory and
 * costs nothing — then the per-token limit, then validation.
 */
export const adminSetupRoutes = Router();

adminSetupRoutes.post(
  "/check",
  adminSetupIpLimiter,
  adminSetupTokenLimiter,
  validate({ body: setupCheckSchema }),
  setup.check,
);

adminSetupRoutes.post(
  "/password",
  adminSetupIpLimiter,
  adminSetupTokenLimiter,
  validate({ body: setupPasswordSchema }),
  setup.setPassword,
);

adminSetupRoutes.post(
  "/totp/start",
  adminSetupIpLimiter,
  adminSetupTokenLimiter,
  validate({ body: setupTotpStartSchema }),
  setup.startTotp,
);

adminSetupRoutes.post(
  "/totp/confirm",
  adminSetupIpLimiter,
  adminSetupTokenLimiter,
  validate({ body: setupTotpConfirmSchema }),
  setup.confirmTotp,
);
