import { Router } from "express";
import { adminRoutes } from "./modules/admin/admin.routes.js";
import { authRoutes } from "./modules/auth/auth.routes.js";
import { healthRoutes } from "./modules/health/routes/health.routes.js";
import { learnRoutes } from "./modules/learn/learn.routes.js";

/** Every module hangs off here; app.ts mounts it at /api. */
export const apiRoutes = Router();

apiRoutes.use("/health", healthRoutes);
apiRoutes.use("/auth", authRoutes);
apiRoutes.use("/admin", adminRoutes);
apiRoutes.use("/learn", learnRoutes);
