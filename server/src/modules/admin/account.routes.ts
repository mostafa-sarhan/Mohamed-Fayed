import { Router } from "express";
import { validate } from "../../middlewares/validate.js";
import * as account from "./account.controller.js";
import {
  changePasswordSchema,
  confirmTotpRotationSchema,
  regenerateRecoveryCodesSchema,
  sessionIdSchema,
  startTotpRotationSchema,
} from "./account.schema.js";

/**
 * Mounted at /api/admin/account, behind `requireAdmin` — the router that
 * mounts this one applies the guard, so nothing here can be reached without
 * it.
 *
 * No rate limiters: every route is behind both a session and an
 * authenticator code, which is a far tighter limit than counting requests,
 * and the owner is one person.
 */
export const adminAccountRoutes = Router();

adminAccountRoutes.get("/", account.overview);

adminAccountRoutes.post(
  "/password",
  validate({ body: changePasswordSchema }),
  account.changePassword,
);

adminAccountRoutes.post(
  "/recovery-codes",
  validate({ body: regenerateRecoveryCodesSchema }),
  account.newRecoveryCodes,
);

adminAccountRoutes.post(
  "/totp/start",
  validate({ body: startTotpRotationSchema }),
  account.startTotp,
);

adminAccountRoutes.post(
  "/totp/confirm",
  validate({ body: confirmTotpRotationSchema }),
  account.confirmTotp,
);

adminAccountRoutes.get("/sessions", account.sessions);

// Before the `:id` route, or "revoke-others" would be read as a session id.
adminAccountRoutes.post("/sessions/revoke-others", account.revokeOtherSessions);

adminAccountRoutes.delete(
  "/sessions/:id",
  validate({ params: sessionIdSchema }),
  account.revokeSession,
);
