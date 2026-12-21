import { Router } from "express";
import {
  adminLoginAccountLimiter,
  adminLoginIpLimiter,
  adminVerifyAccountLimiter,
  adminVerifyIpLimiter,
  refreshIpLimiter,
} from "../../middlewares/rate-limit.js";
import { identifyAdminChallenge } from "../../middlewares/rate-subject.js";
import { validate } from "../../middlewares/validate.js";
import * as auth from "./auth.controller.js";
import { adminLoginSchema, adminVerifySchema } from "./auth.schema.js";

/**
 * Mounted at /api/admin/auth. Unguarded, because these are the routes that
 * produce the thing the guard checks for.
 *
 * The per-IP flood guard runs first everywhere; the limit that matters is
 * keyed on the account behind the request.
 */
export const adminAuthRoutes = Router();

adminAuthRoutes.post(
  "/login",
  adminLoginIpLimiter,
  adminLoginAccountLimiter,
  validate({ body: adminLoginSchema }),
  auth.login,
);

adminAuthRoutes.post(
  "/verify",
  adminVerifyIpLimiter,
  identifyAdminChallenge,
  adminVerifyAccountLimiter,
  validate({ body: adminVerifySchema }),
  auth.verify,
);

// The student per-IP refresh guard, reused: it is sized for a whole carrier's
// worth of tabs refreshing, which is far above anything one dashboard does.
adminAuthRoutes.post("/refresh", refreshIpLimiter, auth.refresh);

adminAuthRoutes.post("/logout", auth.logout);
