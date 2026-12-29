import { pipeline } from "node:stream/promises";
import type { RequestHandler } from "express";
import { afterResponse } from "../../../lib/after-response.js";
import { storage } from "../../../lib/storage/storage.js";
import { recordKeyRequest } from "../../../lib/video/key-requests.js";
import { contentDisposition } from "../../../lib/storage/upload.js";
import { serveKey, serveMember, servePoster, wildcardName } from "../../../lib/video/serve.js";
import { getAuth } from "../../../types/request-auth.js";
import { AppError } from "../../../utils/app-error.js";
import type {
  FileIdParams,
  LessonIdParams,
  SavePositionInput,
  SetCompletedInput,
} from "../schemas/learn.schema.js";
import { courseOutline } from "../services/outline.js";
import { savePosition, setCompleted, studentLesson } from "../services/lesson.js";
import { studentFilm, studentLessonFile } from "../services/film.js";

/** The whole course, as this student sees it, with their place in it. */
export const outline: RequestHandler = async (req, res) => {
  res.json(await courseOutline(getAuth(req).userId));
};

export const lesson: RequestHandler = async (req, res) => {
  const { lessonId } = req.params as unknown as LessonIdParams;
  res.json(await studentLesson(getAuth(req).userId, lessonId));
};

export const position: RequestHandler = async (req, res) => {
  const { lessonId } = req.params as unknown as LessonIdParams;
  const { positionSec } = req.body as SavePositionInput;
  res.json(await savePosition(getAuth(req).userId, lessonId, positionSec));
};

export const completion: RequestHandler = async (req, res) => {
  const { lessonId } = req.params as unknown as LessonIdParams;
  const { completed } = req.body as SetCompletedInput;
  res.json(await setCompleted(getAuth(req).userId, lessonId, completed));
};

/* -- the film -------------------------------------------------------------- */

/**
 * Every one of these four proves the enrolment again, through `studentFilm`.
 *
 * Not once per lesson, not once per session: once per request. A student
 * whose access is taken away mid-lesson finds the next segment refused, which
 * is the point — the player then stops and says so, rather than finishing a
 * course somebody has been removed from.
 */
export const media: RequestHandler = async (req, res) => {
  const { lessonId } = req.params as unknown as LessonIdParams;
  const film = await studentFilm(getAuth(req).userId, lessonId);
  // The key comes back with the prefix because every film route proves the
  // same thing. This one does not need it, so it does not keep it.
  film.key.fill(0);

  await serveMember(res, film.prefix, wildcardName(req.params));
};

export const poster: RequestHandler = async (req, res) => {
  const { lessonId } = req.params as unknown as LessonIdParams;
  const film = await studentFilm(getAuth(req).userId, lessonId);
  film.key.fill(0);

  await servePoster(res, film.prefix);
};

/**
 * The key.
 *
 * `serveKey` sets `no-store`, and nothing here writes the bytes anywhere —
 * not to a log line, not to an audit row, not into an error message. The
 * route is rate limited per student by the router that mounts it.
 */
export const videoKey: RequestHandler = async (req, res) => {
  const { lessonId } = req.params as unknown as LessonIdParams;
  const { userId } = getAuth(req);
  const film = await studentFilm(userId, lessonId);
  serveKey(res, film.key);

  /*
   * Which lesson, and when. Never the key.
   *
   * One account asking for most of the course's keys within a few minutes is
   * not watching it, and the owner is shown a quiet note about it on that
   * student's page. Nothing here refuses anything: see lib/video/key-requests.ts.
   *
   * After the answer and never waited for, because the film is what the
   * student asked for and a log row must not sit in front of it. Recorded
   * only once the key has gone out, so a refused request leaves no trace of a
   * lesson nobody was given.
   */
  afterResponse("key-request", () => recordKeyRequest(userId, lessonId));
};

/* -- a lesson's files ------------------------------------------------------ */

/**
 * A file offered with a lesson, as a download and nothing else.
 *
 * The same three headers the owner's download uses, for the same three
 * reasons: saved rather than shown, type from the database, and no sniffing
 * — which together are what stop an uploaded .html from ever being a page on
 * this origin.
 */
export const file: RequestHandler = async (req, res) => {
  const { fileId } = req.params as unknown as FileIdParams;
  const found = await studentLessonFile(getAuth(req).userId, fileId);

  // The row and the bytes are two different facts. Asking first costs one
  // stat and turns a silently truncated download into an honest 404.
  const onDisk = await storage.size(found.asset.storageKey);
  if (onDisk === null) {
    throw new AppError(404, "FILE_MISSING", "That file is not on the server.");
  }

  res.setHeader("Content-Type", found.asset.mimeType);
  res.setHeader("Content-Disposition", contentDisposition(found.asset.originalName));
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("Content-Length", String(onDisk));

  await pipeline(storage.read(found.asset.storageKey), res);
};
