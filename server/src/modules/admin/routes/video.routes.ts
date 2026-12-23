import { Router } from "express";
import { validate } from "../../../middlewares/validate.js";
import * as video from "../controllers/video.controller.js";
import { lessonIdParam, startUploadSchema } from "../schemas/video.schema.js";

/**
 * Mounted at /api/admin/course/lessons/:lessonId/video, behind `requireAdmin`.
 *
 * `mergeParams`, because `:lessonId` belongs to the router that mounts this
 * one. Without it every handler here would see an empty params object, which
 * fails in the most confusing possible way: a 404 for a lesson that exists.
 *
 * The playback routes live here rather than beside the student's player
 * because in this stage there is no student player. They are the owner's,
 * behind the owner's guard, and the student's signed links in 8b-2 will be a
 * different route answering from the same storage.
 */
export const adminVideoRoutes = Router({ mergeParams: true });

adminVideoRoutes.get("/", validate({ params: lessonIdParam }), video.state);

adminVideoRoutes.post(
  "/start",
  validate({ params: lessonIdParam, body: startUploadSchema }),
  video.start,
);

/*
 * A chunk, as a raw body.
 *
 * No body parser runs on it: `express.json()` only claims
 * `application/json`, so an `application/octet-stream` body arrives here
 * unread and goes straight to disk. The offset travels in `X-Chunk-Offset`
 * rather than in the path, so a proxy's access log says which lesson is
 * being uploaded to but not how far anyone has got.
 */
adminVideoRoutes.post("/chunk", validate({ params: lessonIdParam }), video.chunk);

adminVideoRoutes.get("/status", validate({ params: lessonIdParam }), video.status);

adminVideoRoutes.delete("/", validate({ params: lessonIdParam }), video.cancel);

adminVideoRoutes.delete("/ready", validate({ params: lessonIdParam }), video.remove);

/* -- playback, for the owner's preview ------------------------------------- */

adminVideoRoutes.get("/poster", validate({ params: lessonIdParam }), video.poster);

/*
 * The key, before the two wildcard routes.
 *
 * It is a fixed path and they are patterns, and Express takes the first
 * match: were this below them, "key" would be read as a playlist name and
 * answered with a 404 that looked like a missing file rather than the key.
 */
adminVideoRoutes.get("/key", validate({ params: lessonIdParam }), video.videoKey);

/*
 * Everything inside a published video, under one wildcard.
 *
 * A rendition's playlist is "720p/index.m3u8" and a segment is
 * "720p/00042.ts": both contain a slash, so neither fits `:name`. `*name` is
 * Express 5's named wildcard and hands the pieces over as an array, which
 * the controller rejoins and then checks character by character before it
 * goes anywhere near the filesystem.
 *
 * One route rather than two because the alternative is two patterns that
 * differ only by extension, and the extension is checked in the handler
 * anyway — a request for a ".key" or a "../" is refused there, not routed
 * elsewhere.
 */
adminVideoRoutes.get("/media/*name", video.media);
