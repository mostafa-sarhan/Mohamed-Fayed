import { Router } from "express";
import { requireAdmin } from "../../middlewares/require-admin.js";
import { adminAccountRoutes } from "./routes/account.routes.js";
import { adminAuthRoutes } from "./routes/auth.routes.js";
import { adminSetupRoutes } from "./routes/setup.routes.js";
import { adminCourseRoutes } from "./routes/course.routes.js";
import { adminStudentRoutes } from "./routes/students.routes.js";
import { adminCouponRoutes, adminPricingRoutes } from "./routes/pricing.routes.js";
import { adminSiteRoutes } from "./routes/site.routes.js";
import { adminOverviewRoutes, adminPaymentRoutes } from "./routes/overview.routes.js";

/**
 * Everything under /api/admin.
 *
 * Exactly two groups are unguarded, and they are the only two that ever will
 * be: setup is reached with a link and no account, sign-in is reached with a
 * password and no session. Everything else — the account routes, the students
 * routes, and whatever the dashboard grows next — goes behind `requireAdmin`
 * here, so adding a dashboard route cannot accidentally add an open one.
 */
export const adminRoutes = Router();

/**
 * Nothing under here may be kept.
 *
 * Every answer on this side is about one person's account or their students
 * — names, email addresses, what was paid. A browser's back button, a shared
 * machine or a proxy that reads "no explicit policy" as "cache it" would
 * each be enough to hand one owner's students to whoever sits down next.
 * Set before the routes, so it covers refusals and the streamed CSV as well
 * as the ordinary answers.
 */
adminRoutes.use((_req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  next();
});

adminRoutes.use("/setup", adminSetupRoutes);
adminRoutes.use("/auth", adminAuthRoutes);
adminRoutes.use("/overview", requireAdmin, adminOverviewRoutes);
adminRoutes.use("/payments", requireAdmin, adminPaymentRoutes);
adminRoutes.use("/account", requireAdmin, adminAccountRoutes);
adminRoutes.use("/students", requireAdmin, adminStudentRoutes);
adminRoutes.use("/course", requireAdmin, adminCourseRoutes);
adminRoutes.use("/pricing", requireAdmin, adminPricingRoutes);
adminRoutes.use("/coupons", requireAdmin, adminCouponRoutes);
adminRoutes.use("/site", requireAdmin, adminSiteRoutes);
