/**
 * The public course page's two answers: what is in the course, and the film
 * behind a lesson that is free.
 */

import type { RequestHandler } from "express";
import { serveKey, serveMember, servePoster, wildcardName } from "../../../lib/video/serve.js";
import type { LessonIdParams } from "../../learn/schemas/learn.schema.js";
import { freeFilm } from "../services/film.js";
import { outlineEtag, publicOutline } from "../services/outline.js";

/**
 * Everything inside the course, for somebody who has not bought it.
 *
 * Public and cacheable by anything, because there is nothing in it that is
 * not already on the page: module names, lesson names, lengths, and which
 * lessons are free. `public` rather than `private` on purpose — unlike every
 * other route in this application, this answer does not depend on who asked.
 */
export const outline: RequestHandler = async (req, res) => {
  const view = await publicOutline();
  const tag = outlineEtag(view);

  res.setHeader("ETag", tag);
  // Short, with revalidation: the owner publishes a lesson and expects the
  // page to follow within a minute. The same figures the home page uses.
  res.setHeader("Cache-Control", "public, max-age=60, must-revalidate");

  if (req.headers["if-none-match"] === tag) {
    res.status(304).end();
    return;
  }

  res.json(view);
};

/* -- the free film --------------------------------------------------------- */

/**
 * All three prove the lesson is free again, through `freeFilm`.
 *
 * Once per request, not once per page. The owner who unticks "free" halfway
 * through somebody's viewing has the next segment refused, and the player
 * stops — which is the whole reason the check is in the `where` of a query
 * that runs every time rather than in a token minted when the page opened.
 */
export const media: RequestHandler = async (req, res) => {
  const { lessonId } = req.params as unknown as LessonIdParams;
  const film = await freeFilm(lessonId);
  // The key comes back with the prefix because one query answers both
  // questions. This route does not need it, so it does not keep it.
  film.key.fill(0);

  await serveMember(res, film.prefix, wildcardName(req.params));
};

export const poster: RequestHandler = async (req, res) => {
  const { lessonId } = req.params as unknown as LessonIdParams;
  const film = await freeFilm(lessonId);
  film.key.fill(0);

  await servePoster(res, film.prefix);
};

/**
 * The key to a free lesson.
 *
 * `serveKey` sets `no-store`; nothing here writes the bytes anywhere. The
 * route is rate limited per address by the router that mounts it, which is
 * the only subject there is on a page nobody has signed in to.
 */
export const videoKey: RequestHandler = async (req, res) => {
  const { lessonId } = req.params as unknown as LessonIdParams;
  const film = await freeFilm(lessonId);
  serveKey(res, film.key);
};
