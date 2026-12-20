import { Router } from "express";
import { healthRoutes } from "./modules/health/health.routes.js";

/** Every module hangs off here; app.ts mounts it at /api. */
export const apiRoutes = Router();

apiRoutes.use("/health", healthRoutes);
