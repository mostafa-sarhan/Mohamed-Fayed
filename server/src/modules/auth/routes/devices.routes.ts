import { Router } from "express";
import {
  deviceResolveIpLimiter,
  deviceResolveUserLimiter,
} from "../../../middlewares/rate-limit.js";
import { identifyChallengeUser } from "../../../middlewares/rate-subject.js";
import { requireAuth } from "../../../middlewares/require-auth.js";
import { validate } from "../../../middlewares/validate.js";
import * as devicesController from "../controllers/devices.controller.js";
import { deviceIdParamSchema, resolveDeviceSchema } from "../schemas/devices.schema.js";

export const deviceRoutes = Router();

// No requireAuth: whoever reaches this has no session yet — that is the whole
// problem. The dc cookie stands in for one, and the service checks it.
deviceRoutes.post(
  "/resolve",
  deviceResolveIpLimiter,
  identifyChallengeUser,
  deviceResolveUserLimiter,
  validate({ body: resolveDeviceSchema }),
  devicesController.resolve,
);

deviceRoutes.get("/", requireAuth, devicesController.list);

deviceRoutes.delete(
  "/:id",
  requireAuth,
  validate({ params: deviceIdParamSchema }),
  devicesController.remove,
);
