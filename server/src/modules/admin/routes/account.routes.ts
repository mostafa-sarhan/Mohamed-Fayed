import { Router } from "express";
import { validate } from "../../../middlewares/validate.js";
import * as account from "../controllers/account.controller.js";
import {
  changePasswordSchema,
  confirmTotpRotationSchema,
  regenerateRecoveryCodesSchema,
  sessionIdSchema,
  startTotpRotationSchema,
} from "../schemas/account.schema.js";

/**
 * Mounted at /api/admin/account, behind `requireAdmin` — the router that
 * mounts this one applies the guard, so nothing here can be reached without
 * it.
 *
 * No rate limiters. The routes that change a credential — the password, the
 * recovery codes, both halves of moving to a new phone — are behind both a
 * session and an authenticator code, and the five-wrong-codes lock is a far
 * tighter limit than counting requests could be. The rest of this router is
 * the session list and the two ways to end a session: those take no code,
 * because ending a session is the safe direction to be wrong in and asking
 * for the app before signing a lost laptop out would be a reason not to.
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
