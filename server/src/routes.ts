import { Router } from "express";
import { adminRoutes } from "./modules/admin/admin.routes.js";
import { authRoutes } from "./modules/auth/auth.routes.js";
import { courseRoutes } from "./modules/course/course.routes.js";
import { healthRoutes } from "./modules/health/routes/health.routes.js";
import { learnRoutes } from "./modules/learn/learn.routes.js";
import { checkoutRoutes, offerRoutes } from "./modules/offer/offer.routes.js";
import { siteRoutes } from "./modules/site/site.routes.js";

/** Every module hangs off here; app.ts mounts it at /api. */
export const apiRoutes = Router();

apiRoutes.use("/health", healthRoutes);
apiRoutes.use("/auth", authRoutes);
apiRoutes.use("/admin", adminRoutes);
apiRoutes.use("/course", courseRoutes);
apiRoutes.use("/learn", learnRoutes);
apiRoutes.use("/offer", offerRoutes);
apiRoutes.use("/checkout", checkoutRoutes);
apiRoutes.use("/site", siteRoutes);
