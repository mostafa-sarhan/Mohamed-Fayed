import { Router } from "express";
import {
  googleLimiter,
  loginEmailLimiter,
  loginIpLimiter,
  refreshIpLimiter,
  refreshSessionLimiter,
  registerEmailLimiter,
  registerIpLimiter,
} from "../../../middlewares/rate-limit.js";
import { identifyRefreshSession } from "../../../middlewares/rate-subject.js";
import { requireAuth } from "../../../middlewares/require-auth.js";
import { validate } from "../../../middlewares/validate.js";
import * as authController from "../controllers/auth.controller.js";
import { googleSchema, loginSchema, registerSchema } from "../schemas/auth.schema.js";

/**
 * Registering, signing in and out, and who the caller is.
 *
 * Mounted at the module root by auth.routes.ts, which is also where the
 * device and email routers are mounted — the order of the three matters and
 * is stated there.
 */
export const authSessionRoutes = Router();

// The limiters run before validation on purpose: a malformed body is still an
// attempt, and should cost the caller one of its tries.
// Per IP first because it is free, then per email, which is the one that
// actually protects an address from being hammered.
authSessionRoutes.post(
  "/register",
  registerIpLimiter,
  registerEmailLimiter,
  validate({ body: registerSchema }),
  authController.register,
);

authSessionRoutes.post(
  "/login",
  loginIpLimiter,
  loginEmailLimiter,
  validate({ body: loginSchema }),
  authController.login,
);

authSessionRoutes.post("/google", googleLimiter, validate({ body: googleSchema }), authController.google);

// The flood guard runs before the lookup, so a flood costs no queries. Then
// the session is identified once and the tight per-session limit applies.
authSessionRoutes.post(
  "/refresh",
  refreshIpLimiter,
  identifyRefreshSession,
  refreshSessionLimiter,
  authController.refresh,
);

// No requireAuth: signing out has to work once the access token has expired.
authSessionRoutes.post("/logout", authController.logout);

authSessionRoutes.get("/me", requireAuth, authController.me);

/**
 * What this student has paid, for their own account page.
 *
 * Here rather than in `learn` because it is not about the course — somebody
 * whose access was revoked still has a right to see what they paid.
 */
authSessionRoutes.get("/payments", requireAuth, authController.payments);
