import type { Request, RequestHandler } from "express";
import { requestOrigin } from "../../../lib/audit.js";
import { clearAuthCookies, clearDeviceChallengeCookie } from "../../../lib/auth/cookies.js";
import { identifyDevice } from "../../../lib/auth/device.js";
import { mailLangFrom } from "../../../lib/mail/mail-language.js";
import { getAuth } from "../../../types/request-auth.js";
import type { AuthContext } from "../services/auth/index.js";
import type {
  ChangeEmailInput,
  ForgotPasswordInput,
  ResetPasswordInput,
  VerifyEmailInput,
} from "../schemas/email.schema.js";
import * as emailService from "../services/email.service.js";

function contextFrom(req: Request): AuthContext {
  return { device: identifyDevice(req), origin: requestOrigin(req) };
}

export const verifyEmail: RequestHandler = async (req, res) => {
  const { token } = req.body as VerifyEmailInput;
  res.json(await emailService.verifyEmail(token, contextFrom(req)));
};

/*
 * The requests that lead to an email, and so the ones that read the
 * language header. Nothing else about any of them changes: same body,
 * same answer, same rate limits, same tokens — only the words the message is
 * written in, and the language in the link it carries.
 */

export const resendVerification: RequestHandler = async (req, res) => {
  res.json(await emailService.resendVerification(getAuth(req).userId, mailLangFrom(req)));
};

export const changeEmail: RequestHandler = async (req, res) => {
  res.json(
    await emailService.changeUnconfirmedEmail(
      getAuth(req).userId,
      req.body as ChangeEmailInput,
      contextFrom(req),
      mailLangFrom(req),
    ),
  );
};

export const forgotPassword: RequestHandler = async (req, res) => {
  const { email } = req.body as ForgotPasswordInput;
  res.json(await emailService.forgotPassword(email, mailLangFrom(req)));
};

/**
 * Sets the new password and leaves the browser signed out.
 *
 * The service has just revoked every session, so the cookies this request
 * arrived with — if it arrived with any — now point at nothing. Clearing them
 * is what stops the page sitting there looking signed in until the next call
 * fails. The device challenge goes too: it is a five-minute licence to sign
 * another device out, and whoever is resetting a password should not inherit
 * one that was issued before it.
 */
export const resetPassword: RequestHandler = async (req, res) => {
  const { token, password } = req.body as ResetPasswordInput;
  const result = await emailService.resetPassword(token, password, contextFrom(req));

  clearAuthCookies(res);
  clearDeviceChallengeCookie(res);

  res.json(result);
};
