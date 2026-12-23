import { Router } from "express";
import { authSessionRoutes } from "./routes/auth.routes.js";
import { deviceRoutes } from "./routes/devices.routes.js";
import { emailRoutes } from "./routes/email.routes.js";

/**
 * Everything under /api/auth.
 *
 * Only mounting, so that the one thing this file decides is plain to read:
 * the order the three routers are tried in.
 */
export const authRoutes = Router();

// Registering, signing in and out, /me: fixed paths, in routes/auth.routes.ts.
authRoutes.use(authSessionRoutes);

// Confirming an address and resetting a password: four fixed paths of their
// own, in email.routes.ts.
authRoutes.use(emailRoutes);

// Mounted last so the fixed paths above are matched first.
authRoutes.use("/devices", deviceRoutes);
