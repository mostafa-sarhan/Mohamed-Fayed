import { Router } from "express";
import { requireAdmin } from "../../middlewares/require-admin.js";
import { adminAccountRoutes } from "./account.routes.js";
import { adminAuthRoutes } from "./auth.routes.js";
import { adminSetupRoutes } from "./setup.routes.js";

/**
 * Everything under /api/admin.
 *
 * Two of the three groups are unguarded, and they are the only two that ever
 * will be: setup is reached with a link and no account, sign-in is reached
 * with a password and no session. Everything else goes behind `requireAdmin`
 * here, so adding a dashboard route cannot accidentally add an open one.
 */
export const adminRoutes = Router();

adminRoutes.use("/setup", adminSetupRoutes);
adminRoutes.use("/auth", adminAuthRoutes);
adminRoutes.use("/account", requireAdmin, adminAccountRoutes);
