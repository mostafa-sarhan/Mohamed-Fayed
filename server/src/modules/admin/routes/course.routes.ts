import { Router } from "express";
import { validate } from "../../../middlewares/validate.js";
import * as course from "../controllers/course.controller.js";
import { adminVideoRoutes } from "./video.routes.js";
import {
  attachmentIdSchema,
  createLessonSchema,
  createModuleSchema,
  lessonIdSchema,
  moduleIdSchema,
  renameAttachmentSchema,
  renameModuleSchema,
  reorderSchema,
  updateCourseSchema,
  updateLessonSchema,
} from "../schemas/course.schema.js";

/**
 * Mounted at /api/admin/course, behind `requireAdmin` — the router that
 * mounts this one applies the guard, so nothing here can be reached without a
 * signed-in owner, and a signed-in student gets the same 404 as a URL that
 * was never there.
 *
 * No rate limiters, for the same reason as the student routes: one person,
 * already behind a session. The upload route has its own limit, and it is a
 * better one than counting requests — 200 MB a file, 20 a lesson, enforced
 * against the bytes that arrive.
 */
export const adminCourseRoutes = Router();

adminCourseRoutes.get("/", course.overview);
adminCourseRoutes.patch("/", validate({ body: updateCourseSchema }), course.publish);

/*
 * Before "/modules/:moduleId" and the lesson routes, so "order" and "lessons"
 * are never read as an id.
 */
adminCourseRoutes.put("/order", validate({ body: reorderSchema }), course.saveOrder);

adminCourseRoutes.post("/modules", validate({ body: createModuleSchema }), course.addModule);

adminCourseRoutes.patch(
  "/modules/:moduleId",
  validate({ params: moduleIdSchema, body: renameModuleSchema }),
  course.editModule,
);

adminCourseRoutes.delete(
  "/modules/:moduleId",
  validate({ params: moduleIdSchema }),
  course.dropModule,
);

/*
 * The video router, before the lesson routes that could swallow it.
 *
 * Its own module — routes, controller, schema and services — because a
 * video is a days-long state machine with a background process attached,
 * and folding that into the file every page reads would make the course's
 * simplest query import ffmpeg.
 */
adminCourseRoutes.use("/lessons/:lessonId/video", adminVideoRoutes);

adminCourseRoutes.post("/lessons", validate({ body: createLessonSchema }), course.addLesson);

adminCourseRoutes.get("/lessons/:lessonId", validate({ params: lessonIdSchema }), course.lesson);

adminCourseRoutes.patch(
  "/lessons/:lessonId",
  validate({ params: lessonIdSchema, body: updateLessonSchema }),
  course.editLesson,
);

adminCourseRoutes.delete(
  "/lessons/:lessonId",
  validate({ params: lessonIdSchema }),
  course.dropLesson,
);

/*
 * The upload takes a raw body: the request stream goes straight to disk.
 *
 * No body parser runs on it, and that is not an accident of ordering.
 * `express.json()` is mounted globally but only claims `application/json`,
 * so an upload sent as `application/octet-stream` reaches this handler with
 * its stream unread. Were it parsed, the whole file would be in memory
 * before this line — the one thing the route exists not to do.
 *
 * The file's name travels in `X-File-Name`, percent-encoded, because a
 * header is bytes and a lesson file is often called something Arabic.
 */
adminCourseRoutes.post(
  "/lessons/:lessonId/files",
  validate({ params: lessonIdSchema }),
  course.uploadFile,
);

adminCourseRoutes.get(
  "/lessons/:lessonId/files/:attachmentId",
  validate({ params: attachmentIdSchema }),
  course.downloadFile,
);

adminCourseRoutes.patch(
  "/lessons/:lessonId/files/:attachmentId",
  validate({ params: attachmentIdSchema, body: renameAttachmentSchema }),
  course.editFile,
);

adminCourseRoutes.delete(
  "/lessons/:lessonId/files/:attachmentId",
  validate({ params: attachmentIdSchema }),
  course.dropFile,
);
