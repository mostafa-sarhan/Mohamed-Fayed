import { Router } from "express";
import {
  googleLimiter,
  loginEmailLimiter,
  loginIpLimiter,
  refreshLimiter,
  registerLimiter,
} from "../../middlewares/rate-limit.js";
import { requireAuth } from "../../middlewares/require-auth.js";
import { validate } from "../../middlewares/validate.js";
import * as authController from "./auth.controller.js";
import { googleSchema, loginSchema, registerSchema } from "./auth.schema.js";

export const authRoutes = Router();

// The limiters run before validation on purpose: a malformed body is still an
// attempt, and should cost the caller one of its tries.
authRoutes.post(
  "/register",
  registerLimiter,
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

authRoutes.post("/refresh", refreshLimiter, authController.refresh);

// No requireAuth: signing out has to work once the access token has expired.
authRoutes.post("/logout", authController.logout);

authRoutes.get("/me", requireAuth, authController.me);
