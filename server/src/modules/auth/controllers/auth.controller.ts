import type { Request, RequestHandler, Response } from "express";
import { requestOrigin } from "../../../lib/audit.js";
import {
  clearAuthCookies,
  readCookie,
  REFRESH_COOKIE,
  setAccessCookie,
  setDeviceChallengeCookie,
  setRefreshCookie,
} from "../../../lib/auth/cookies.js";
import { identifyDevice, rememberDevice } from "../../../lib/auth/device.js";
import { DeviceLimitError } from "../../../lib/auth/devices.js";
import { signDeviceChallenge } from "../../../lib/auth/tokens.js";
import { mailLangFrom } from "../../../lib/mail/mail-language.js";
import { getAuth } from "../../../types/request-auth.js";
import type { GoogleInput, LoginInput, RegisterInput } from "../schemas/auth.schema.js";
import * as authService from "../services/auth/index.js";

/** The request's device and origin, which every service call here wants. */
function contextFrom(req: Request): authService.AuthContext {
  return { device: identifyDevice(req), origin: requestOrigin(req) };
}

/**
 * The tokens leave in cookies and nowhere else: not in the body, not in a
 * header the page can read. The response says who you are, never how you
 * proved it.
 */
function sendSession(
  res: Response,
  context: authService.AuthContext,
  result: authService.RefreshResult,
  status = 200,
): void {
  setAccessCookie(res, result.accessToken);
  // Absent only on a concurrent refresh, where the browser already holds the
  // current one and re-sending would undo the rotation that just happened.
  if (result.refreshToken !== undefined) setRefreshCookie(res, result.refreshToken);
  rememberDevice(res, context.device);
  res.status(status).json(result.user);
}

/**
 * Runs a sign-in, and turns a device-limit refusal into something the browser
 * can act on.
 *
 * The 409 body names the devices; this adds the challenge cookie that lets
 * this browser — and only this browser — sign one of them out. It rides on
 * the refusal rather than being handed back in the body so that a script on
 * the page can never read it.
 */
async function signIn(
  req: Request,
  res: Response,
  // Takes the context rather than closing over its own: identifyDevice mints
  // a fresh id when the browser has no did cookie, so calling it twice would
  // issue a challenge bound to a device that never signed in.
  run: (context: authService.AuthContext) => Promise<authService.AuthResult>,
  status = 200,
): Promise<void> {
  const context = contextFrom(req);
  try {
    sendSession(res, context, await run(context), status);
  } catch (error) {
    if (error instanceof DeviceLimitError) {
      // The device cookie goes out too: a browser signing in for the first
      // time has no did yet, and the challenge is bound to one.
      rememberDevice(res, context.device);
      setDeviceChallengeCookie(
        res,
        await signDeviceChallenge({ sub: error.userId, did: context.device.id }),
      );
    }
    throw error;
  }
}

export const register: RequestHandler = async (req, res) => {
  await signIn(
    req,
    res,
    (context) => authService.register(req.body as RegisterInput, context, mailLangFrom(req)),
    201,
  );
};

export const login: RequestHandler = async (req, res) => {
  await signIn(req, res, (context) => authService.login(req.body as LoginInput, context));
};

/**
 * Google hands the browser an ID token; the browser hands it here. The
 * response is the same as any other sign-in — cookies and the user — so the
 * client has one success path, not two.
 */
export const google: RequestHandler = async (req, res) => {
  // The language the visitor is reading, for the one message this route may
  // send: the notice that a password has been removed. Read here rather than
  // in the service, like every other message on this route.
  const lang = mailLangFrom(req);
  await signIn(req, res, (context) =>
    authService.signInWithGoogle(req.body as GoogleInput, context, lang),
  );
};

export const refresh: RequestHandler = async (req, res, next) => {
  const context = contextFrom(req);
  const presented = readCookie(req.cookies, REFRESH_COOKIE);

  if (!presented) {
    clearAuthCookies(res);
    return next(authService.sessionEnded());
  }

  sendSession(res, context, await authService.refresh(presented, context));
};

/**
 * Always 204, whether or not there was a session to end. Signing out is not a
 * place to tell the caller whether their token was real, and the browser ends
 * up in the same state either way.
 */
export const logout: RequestHandler = async (req, res) => {
  await authService.logout(readCookie(req.cookies, REFRESH_COOKIE), contextFrom(req));
  clearAuthCookies(res);
  res.status(204).end();
};

export const me: RequestHandler = async (req, res) => {
  res.json(await authService.currentUser(getAuth(req).userId));
};
