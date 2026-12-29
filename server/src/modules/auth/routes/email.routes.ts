import { Router } from "express";
import {
  changeEmailLimiter,
  emailSendEmailLimiter,
  emailSendIpLimiter,
  passwordResetIpLimiter,
  resendVerificationLimiter,
} from "../../../middlewares/rate-limit.js";
import { identifyAuthUser } from "../../../middlewares/rate-subject.js";
import { requireAuth } from "../../../middlewares/require-auth.js";
import { validate } from "../../../middlewares/validate.js";
import * as emailController from "../controllers/email.controller.js";
import {
  changeEmailSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  verifyEmailSchema,
} from "../schemas/email.schema.js";

/**
 * Confirming an address and resetting a password.
 *
 * Its own file rather than four more lines in auth.routes.ts, because these
 * four share a shape: they are reached from a link in an inbox or by someone
 * who cannot sign in, so none of them except the resend can require a session,
 * and all of them can cause mail to be sent.
 */
export const emailRoutes = Router();

/**
 * No requireAuth, and none is possible: the usual case is opening the link on
 * a different device from the one that signed up. The token is the proof.
 *
 * No per-address limit either — there is no address in the body to key on, and
 * guessing a 32-byte token is not a thing that happens. The per-IP guard is
 * there so a flood still costs something.
 */
emailRoutes.post(
  "/verify-email",
  emailSendIpLimiter,
  validate({ body: verifyEmailSchema }),
  emailController.verifyEmail,
);

// requireAuth first, because the tight limit is per user and the user comes
// from the session. The cheap per-IP guard still runs in front of both.
emailRoutes.post(
  "/resend-verification",
  emailSendIpLimiter,
  requireAuth,
  identifyAuthUser,
  resendVerificationLimiter,
  emailController.resendVerification,
);

/**
 * Correcting an address that was typed wrong, while it is still unconfirmed.
 *
 * Counted three ways, because it does three things: per user, for the
 * password it checks; per address, for the letter it sends there; and per IP
 * in front of both.
 */
emailRoutes.post(
  "/change-email",
  emailSendIpLimiter,
  requireAuth,
  identifyAuthUser,
  changeEmailLimiter,
  emailSendEmailLimiter,
  validate({ body: changeEmailSchema }),
  emailController.changeEmail,
);

// Per IP first because it is free, then per address — the one that stops
// anybody using our mail server to bother a particular person.
emailRoutes.post(
  "/forgot-password",
  emailSendIpLimiter,
  emailSendEmailLimiter,
  validate({ body: forgotPasswordSchema }),
  emailController.forgotPassword,
);

// The limiter is in front of validation on purpose: a malformed body has still
// spent an attempt, and the thing being protected here is the argon2 hash
// behind it rather than any account.
emailRoutes.post(
  "/reset-password",
  passwordResetIpLimiter,
  validate({ body: resetPasswordSchema }),
  emailController.resetPassword,
);
