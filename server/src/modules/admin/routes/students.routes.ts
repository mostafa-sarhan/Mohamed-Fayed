import { Router } from "express";
import { validate } from "../../../middlewares/validate.js";
import * as students from "../controllers/students.controller.js";
import {
  grantAccessSchema,
  revokeAccessSchema,
  studentDeviceSchema,
  studentExportQuerySchema,
  studentIdSchema,
  studentListQuerySchema,
  suspendSchema,
} from "../schemas/students.schema.js";

/**
 * Mounted at /api/admin/students, behind `requireAdmin` — the router that
 * mounts this one applies the guard, so nothing here can be reached without
 * a signed-in owner. A signed-in student is answered 404 by that guard, which
 * is why none of these routes needs its own opinion about roles.
 *
 * No rate limiters: one person, already behind a session, and the slowest
 * route here is a streamed export the owner asked for.
 */
export const adminStudentRoutes = Router();

adminStudentRoutes.get("/", validate({ query: studentListQuerySchema }), students.list);

// Before "/:id", or "export" is read as a student id.
adminStudentRoutes.get("/export", validate({ query: studentExportQuerySchema }), students.exportCsv);

adminStudentRoutes.get("/:id", validate({ params: studentIdSchema }), students.detail);

adminStudentRoutes.post(
  "/:id/access",
  validate({ params: studentIdSchema, body: grantAccessSchema }),
  students.grant,
);

adminStudentRoutes.post(
  "/:id/access/revoke",
  validate({ params: studentIdSchema, body: revokeAccessSchema }),
  students.revoke,
);

adminStudentRoutes.post(
  "/:id/suspend",
  validate({ params: studentIdSchema, body: suspendSchema }),
  students.suspend,
);

adminStudentRoutes.post(
  "/:id/unsuspend",
  validate({ params: studentIdSchema }),
  students.unsuspend,
);

adminStudentRoutes.post(
  "/:id/devices/reset",
  validate({ params: studentIdSchema }),
  students.resetDevices,
);

adminStudentRoutes.delete(
  "/:id/devices/:sessionId",
  validate({ params: studentDeviceSchema }),
  students.signOutDevice,
);
