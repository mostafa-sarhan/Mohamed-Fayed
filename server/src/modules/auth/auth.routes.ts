import { Router } from "express";
import {
  googleLimiter,
  loginEmailLimiter,
  loginIpLimiter,
  refreshIpLimiter,
  refreshSessionLimiter,
  registerEmailLimiter,
  registerIpLimiter,
} from "../../middlewares/rate-limit.js";
import { identifyRefreshSession } from "../../middlewares/rate-subject.js";
import { requireAuth } from "../../middlewares/require-auth.js";
import { validate } from "../../middlewares/validate.js";
import * as authController from "./auth.controller.js";
import { deviceRoutes } from "./devices.routes.js";
import { emailRoutes } from "./email.routes.js";
import { googleSchema, loginSchema, registerSchema } from "./auth.schema.js";

export const authRoutes = Router();

// The limiters run before validation on purpose: a malformed body is still an
// attempt, and should cost the caller one of its tries.
// Per IP first because it is free, then per email, which is the one that
// actually protects an address from being hammered.
authRoutes.post(
  "/register",
  registerIpLimiter,
  registerEmailLimiter,
  validate({ body: registerSchema }),
  authController.register,
);

authRoutes.post(
  "/login",
  loginIpLimiter,
  loginEmailLimiter,
  validate({ body: loginSchema }),
  authController.login,
);

authRoutes.post("/google", googleLimiter, validate({ body: googleSchema }), authController.google);

// The flood guard runs before the lookup, so a flood costs no queries. Then
// the session is identified once and the tight per-session limit applies.
authRoutes.post(
  "/refresh",
  refreshIpLimiter,
  identifyRefreshSession,
  refreshSessionLimiter,
  authController.refresh,
);

// No requireAuth: signing out has to work once the access token has expired.
authRoutes.post("/logout", authController.logout);

authRoutes.get("/me", requireAuth, authController.me);

// Confirming an address and resetting a password: four fixed paths of their
// own, in email.routes.ts.
authRoutes.use(emailRoutes);

// Mounted last so the fixed paths above are matched first.
authRoutes.use("/devices", deviceRoutes);
