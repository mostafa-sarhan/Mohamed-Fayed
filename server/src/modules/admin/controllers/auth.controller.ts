import type { RequestHandler } from "express";
import { requestOrigin } from "../../../lib/audit.js";
import {
  ADMIN_CHALLENGE_COOKIE,
  ADMIN_REFRESH_COOKIE,
  clearAdminAuthCookies,
  clearAdminChallengeCookie,
  readCookie,
  setAdminAccessCookie,
  setAdminChallengeCookie,
  setAdminRefreshCookie,
} from "../../../lib/auth/cookies.js";
import { identifyDevice, rememberDevice } from "../../../lib/auth/device.js";
import { sessionEnded } from "../../auth/services/auth/index.js";
import type { AdminLoginInput, AdminVerifyInput } from "../schemas/auth.schema.js";
import {
  logoutAdmin,
  refreshAdminSession,
  startAdminLogin,
  verifyAdminLogin,
} from "../services/auth.service.js";

export const login: RequestHandler = async (req, res) => {
  const input = req.body as AdminLoginInput;
  const device = identifyDevice(req);

  const { result, challengeToken } = await startAdminLogin(input, {
    device,
    origin: requestOrigin(req),
  });

  // The device cookie is written here, not at the end: the code step checks
  // that it came from the same browser, so this browser needs the id now.
  rememberDevice(res, device);
  setAdminChallengeCookie(res, challengeToken);

  // No session, no access token, nothing that can read anything. Just "now
  // send me a code".
  res.json(result);
};

export const verify: RequestHandler = async (req, res) => {
  const { code } = req.body as AdminVerifyInput;
  const device = identifyDevice(req);

  const { result, tokens } = await verifyAdminLogin(
    readCookie(req.cookies, ADMIN_CHALLENGE_COOKIE),
    code,
    { device, origin: requestOrigin(req) },
  );

  clearAdminChallengeCookie(res);
  rememberDevice(res, device);
  setAdminAccessCookie(res, tokens.accessToken);
  setAdminRefreshCookie(res, tokens.refreshToken);

  res.json(result);
};

export const refresh: RequestHandler = async (req, res) => {
  const token = readCookie(req.cookies, ADMIN_REFRESH_COOKIE);
  if (!token) throw sessionEnded();

  const result = await refreshAdminSession(token, {
    device: identifyDevice(req),
    origin: requestOrigin(req),
  });

  setAdminAccessCookie(res, result.accessToken);
  // Absent during the grace window: the browser already holds the current one.
  if (result.refreshToken) setAdminRefreshCookie(res, result.refreshToken);

  res.json({ ok: true });
};

export const logout: RequestHandler = async (req, res) => {
  await logoutAdmin(readCookie(req.cookies, ADMIN_REFRESH_COOKIE), {
    device: identifyDevice(req),
    origin: requestOrigin(req),
  });

  // Cleared whatever happened, including when there was no session to end:
  // pressing sign out must leave the browser signed out, not report why it
  // could not.
  clearAdminAuthCookies(res);
  clearAdminChallengeCookie(res);

  res.json({ ok: true });
};
