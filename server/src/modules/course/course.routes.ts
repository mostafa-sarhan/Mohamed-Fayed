/**
 * The public course page, at /api/course.
 *
 * **No guard on this router, and that is the whole design.** Everything
 * reachable here is meant to be reachable by somebody who has never signed
 * in: the course's own contents, and the films behind the lessons the owner
 * marked free. The protection is not a guard at the door but a condition in
 * every query behind it — see `services/film.ts`.
 *
 * It deliberately does **not** reuse `/api/learn`, which carries three guards
 * on its router precisely so that a route added there next year inherits
 * them. A public route mounted in that file would be a hole in that
 * arrangement, and a quiet one.
 */

import { Router } from "express";
import { freeVideoKeyLimiter } from "../../middlewares/rate-limit.js";
import { validate } from "../../middlewares/validate.js";
import { lessonIdParam } from "../learn/schemas/learn.schema.js";
import * as course from "./controllers/course.controller.js";

export const courseRoutes = Router();

/** GET /api/course — the modules and lessons, while the course is published. */
courseRoutes.get("/", course.outline);

courseRoutes.get(
  "/lessons/:lessonId/poster",
  validate({ params: lessonIdParam }),
  course.poster,
);

/*
 * The key, above the wildcard.
 *
 * Express takes the first match, so below the wildcard "key" would be read as
 * a member's name and answered with a 404 that looked like a missing file
 * rather than the key. The same ordering as the student's router.
 */
courseRoutes.get(
  "/lessons/:lessonId/key",
  validate({ params: lessonIdParam }),
  freeVideoKeyLimiter,
  course.videoKey,
);

/*
 * Everything inside the published video, under one wildcard: a rendition's
 * playlist is "720p/index.m3u8" and a segment is "720p/00042.ts". What the
 * name may be is decided in `lib/video/serve.ts`, which the student's player
 * and the owner's preview both use.
 */
courseRoutes.get("/lessons/:lessonId/media/*name", course.media);
