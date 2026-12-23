import type { Request, RequestHandler } from "express";
import { requestOrigin } from "../../../lib/audit.js";
import { identifyDevice } from "../../../lib/auth/device.js";
import { type AdminActionContext } from "../services/admin.service.js";
import { getAdmin } from "../../../types/request-admin.js";
import type {
  ChangePasswordInput,
  ConfirmTotpRotationInput,
  RegenerateRecoveryCodesInput,
  SessionIdParams,
  StartTotpRotationInput,
} from "../schemas/account.schema.js";
import {
  adminAccount,
  changeAdminPassword,
  confirmTotpRotation,
  listAdminSessions,
  regenerateRecoveryCodes,
  revokeAdminSession,
  revokeOtherAdminSessions,
  startTotpRotation,
} from "../services/account.service.js";

/** Who is calling, from the guard — never from the body. */
function contextOf(req: Request): AdminActionContext {
  const { userId, sessionId } = getAdmin(req);
  return { userId, sessionId, device: identifyDevice(req), origin: requestOrigin(req) };
}

export const overview: RequestHandler = async (req, res) => {
  res.json(await adminAccount(getAdmin(req).userId));
};

export const changePassword: RequestHandler = async (req, res) => {
  const input = req.body as ChangePasswordInput;
  const context = contextOf(req);
  res.json(await changeAdminPassword(context.userId, input, context));
};

export const newRecoveryCodes: RequestHandler = async (req, res) => {
  const { code } = req.body as RegenerateRecoveryCodesInput;
  const context = contextOf(req);
  res.json(await regenerateRecoveryCodes(context.userId, code, context));
};

export const startTotp: RequestHandler = async (req, res) => {
  const input = req.body as StartTotpRotationInput;
  const context = contextOf(req);
  res.json(await startTotpRotation(context.userId, input, context));
};

export const confirmTotp: RequestHandler = async (req, res) => {
  const { code } = req.body as ConfirmTotpRotationInput;
  const context = contextOf(req);
  res.json(await confirmTotpRotation(context.userId, code, context));
};

export const sessions: RequestHandler = async (req, res) => {
  const { userId, sessionId } = getAdmin(req);
  res.json({ sessions: await listAdminSessions(userId, sessionId) });
};

export const revokeSession: RequestHandler = async (req, res) => {
  const context = contextOf(req);
  // The schema has already parsed this into a string; Express's own type for
  // params is wider than what reaches the handler.
  const { id } = req.params as unknown as SessionIdParams;
  res.json(await revokeAdminSession(context.userId, id, context));
};

export const revokeOtherSessions: RequestHandler = async (req, res) => {
  const context = contextOf(req);
  res.json(await revokeOtherAdminSessions(context.userId, context));
};
