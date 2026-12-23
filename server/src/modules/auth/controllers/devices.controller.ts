import type { RequestHandler } from "express";
import { requestOrigin } from "../../../lib/audit.js";
import {
  clearDeviceChallengeCookie,
  DEVICE_CHALLENGE_COOKIE,
  readCookie,
  setAccessCookie,
  setRefreshCookie,
} from "../../../lib/auth/cookies.js";
import { identifyDevice, rememberDevice } from "../../../lib/auth/device.js";
import { getAuth } from "../../../types/request-auth.js";
import type { AuthContext } from "../services/auth/index.js";
import type { DeviceIdParams, ResolveDeviceInput } from "../schemas/devices.schema.js";
import * as devicesService from "../services/devices.service.js";

function contextFrom(req: Parameters<RequestHandler>[0]): AuthContext {
  return { device: identifyDevice(req), origin: requestOrigin(req) };
}

export const list: RequestHandler = async (req, res) => {
  const auth = getAuth(req);
  res.json(await devicesService.listDevices(auth.userId, auth.sessionId));
};

export const remove: RequestHandler = async (req, res) => {
  const auth = getAuth(req);
  const { id } = req.params as DeviceIdParams;
  await devicesService.removeDevice(auth.userId, id, auth.sessionId, contextFrom(req));
  res.status(204).end();
};

/**
 * Signs this device in by giving up another one. Answers exactly like a
 * sign-in, so the client has nothing special to handle on success.
 */
export const resolve: RequestHandler = async (req, res) => {
  const context = contextFrom(req);
  const { sessionId } = req.body as ResolveDeviceInput;

  const result = await devicesService.resolveDeviceLimit(
    readCookie(req.cookies, DEVICE_CHALLENGE_COOKIE),
    sessionId,
    context.device,
    context,
  );

  setAccessCookie(res, result.accessToken);
  setRefreshCookie(res, result.refreshToken);
  rememberDevice(res, context.device);
  // Spent. Leaving it would be a second chance at a cooldown-free swap.
  clearDeviceChallengeCookie(res);
  res.json(result.user);
};
