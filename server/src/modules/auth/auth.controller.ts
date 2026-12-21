import type { Request, RequestHandler, Response } from "express";
import { requestOrigin } from "../../lib/audit.js";
import {
  clearAuthCookies,
  readCookie,
  REFRESH_COOKIE,
  setAccessCookie,
  setRefreshCookie,
} from "../../lib/cookies.js";
import { identifyDevice, rememberDevice } from "../../lib/device.js";
import { getAuth } from "../../types/request-auth.js";
import type { GoogleInput, LoginInput, RegisterInput } from "./auth.schema.js";
import * as authService from "./auth.service.js";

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

export const register: RequestHandler = async (req, res) => {
  const context = contextFrom(req);
  sendSession(res, context, await authService.register(req.body as RegisterInput, context), 201);
};

export const login: RequestHandler = async (req, res) => {
  const context = contextFrom(req);
  sendSession(res, context, await authService.login(req.body as LoginInput, context));
};

/**
 * Google hands the browser an ID token; the browser hands it here. The
 * response is the same as any other sign-in — cookies and the user — so the
 * client has one success path, not two.
 */
export const google: RequestHandler = async (req, res) => {
  const context = contextFrom(req);
  sendSession(res, context, await authService.signInWithGoogle(req.body as GoogleInput, context));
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
