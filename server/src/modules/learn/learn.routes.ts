import { Router } from "express";
import { videoKeyLimiter } from "../../middlewares/rate-limit.js";
import { identifyAuthUser } from "../../middlewares/rate-subject.js";
import { requireAuth } from "../../middlewares/require-auth.js";
import { requireEnrolled } from "../../middlewares/require-enrolled.js";
import { requireRole } from "../../middlewares/require-role.js";
import { validate } from "../../middlewares/validate.js";
import * as learn from "./controllers/learn.controller.js";
import {
  fileIdParam,
  lessonIdParam,
  savePositionSchema,
  setCompletedSchema,
} from "./schemas/learn.schema.js";

/**
 * The student's course, at /api/learn.
 *
 * **Three guards on the router, not on the routes.** Everything below them is
 * reachable only by a signed-in, unsuspended student with a live enrolment,
 * and a route added here next year inherits all three without anybody
 * remembering to ask for them. That is the whole reason they are here: the
 * failure mode of per-route guards is a new route shipped without one, and
 * nothing fails loudly when it happens.
 *
 * `requireAuth` also refuses a suspended account, by revoking its session the
 * moment it sees one.
 */
export const learnRoutes = Router();

learnRoutes.use(requireAuth, requireRole("STUDENT"), requireEnrolled);

/** The course, with this student's progress through it. */
learnRoutes.get("/course", learn.outline);

learnRoutes.get("/lessons/:lessonId", validate({ params: lessonIdParam }), learn.lesson);

learnRoutes.put(
  "/lessons/:lessonId/position",
  validate({ params: lessonIdParam, body: savePositionSchema }),
  learn.position,
);

learnRoutes.put(
  "/lessons/:lessonId/completion",
  validate({ params: lessonIdParam, body: setCompletedSchema }),
  learn.completion,
);

learnRoutes.get("/files/:fileId", validate({ params: fileIdParam }), learn.file);

/* -- the film -------------------------------------------------------------- */

learnRoutes.get("/lessons/:lessonId/poster", validate({ params: lessonIdParam }), learn.poster);

/*
 * The key, above the wildcard.
 *
 * A fixed path and a pattern, and Express takes the first match: below the
 * wildcard, "key" would be read as a member's name and answered with a 404
 * that looked like a missing file rather than the key.
 *
 * Counted per student. `identifyAuthUser` reads the id from the session the
 * guard above already proved, so the bucket is the account and not the
 * network — a classroom behind one address is many honest students, while one
 * account asking from everywhere is one person sharing what they bought.
 */
learnRoutes.get(
  "/lessons/:lessonId/key",
  validate({ params: lessonIdParam }),
  identifyAuthUser,
  videoKeyLimiter,
  learn.videoKey,
);

/*
 * Everything inside the published video, under one wildcard: a rendition's
 * playlist is "720p/index.m3u8" and a segment is "720p/00042.ts", so neither
 * fits a single `:name`. What the name is allowed to be is decided in
 * `lib/video/serve.ts`, which the owner's preview uses too.
 */
learnRoutes.get("/lessons/:lessonId/media/*name", learn.media);
