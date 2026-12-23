import { pipeline } from "node:stream/promises";
import type { RequestHandler } from "express";
import { requestOrigin } from "../../../lib/audit.js";
import { cappedAt } from "../../../lib/storage/upload.js";
import { isSafeMemberName, videoStorage } from "../../../lib/video/video-storage.js";
import { getAdmin } from "../../../types/request-admin.js";
import { AppError } from "../../../utils/app-error.js";
import type { LessonIdParams, StartUploadInput } from "../schemas/video.schema.js";
import {
  cancelVideo,
  CHUNK_BYTES,
  getVideoState,
  playableVideo,
  removeVideo,
  startUpload,
  writeChunk,
} from "../services/video/index.js";

function context(req: Parameters<RequestHandler>[0]) {
  return { actorId: getAdmin(req).userId, origin: requestOrigin(req) };
}

/** Everything the Video card shows, for the first paint and for polling. */
export const state: RequestHandler = async (req, res) => {
  const { lessonId } = req.params as unknown as LessonIdParams;
  res.json(await getVideoState(lessonId));
};

export const start: RequestHandler = async (req, res) => {
  const { lessonId } = req.params as unknown as LessonIdParams;
  const input = req.body as StartUploadInput;
  res.status(201).json(await startUpload(lessonId, input, context(req)));
};

/**
 * One chunk of a video, as a raw body.
 *
 * Like the lesson-file upload, this reaches the handler with its stream
 * unread: `express.json()` only claims `application/json`, so an
 * `application/octet-stream` body is still waiting here. The offset is a
 * header rather than a query string so that a proxy log of the URL says
 * nothing about how far anybody has got.
 */
export const chunk: RequestHandler = async (req, res) => {
  const { lessonId } = req.params as unknown as LessonIdParams;

  const offsetHeader = req.get("x-chunk-offset");
  const offset = Number(offsetHeader);
  if (
    offsetHeader === undefined ||
    !Number.isInteger(offset) ||
    offset < 0 ||
    offset > Number.MAX_SAFE_INTEGER
  ) {
    throw new AppError(422, "BAD_OFFSET", "That chunk did not say where it belongs.");
  }

  /*
   * A ceiling on one chunk, enforced against the bytes.
   *
   * `Content-Length` is a claim; this is the count. A client that promises
   * 8 MB and sends 80 is stopped at the limit rather than after it, which is
   * the difference between a refused chunk and a full disk.
   */
  const limited = cappedAt(req, CHUNK_BYTES, chunkTooLarge);
  const result = await writeChunk(lessonId, offset, limited);
  res.json(result);
};

/** The browser asking where to carry on from. */
export const status: RequestHandler = async (req, res) => {
  const { lessonId } = req.params as unknown as LessonIdParams;
  const current = await getVideoState(lessonId);
  res.json({
    upload: current.upload,
    chunkBytes: CHUNK_BYTES,
    status: current.status,
    percent: current.percent,
  });
};

export const cancel: RequestHandler = async (req, res) => {
  const { lessonId } = req.params as unknown as LessonIdParams;
  res.json(await cancelVideo(lessonId, context(req)));
};

export const remove: RequestHandler = async (req, res) => {
  const { lessonId } = req.params as unknown as LessonIdParams;
  res.json(await removeVideo(lessonId, context(req)));
};

/* -- playback -------------------------------------------------------------- */

/**
 * Caching, for things that are secret but never change.
 *
 * A segment's bytes are immutable — its name contains a random prefix, so a
 * different video is a different URL — and letting the *browser* keep it is
 * what makes seeking back not re-download. `private` is the load-bearing
 * word: a shared proxy must never hold one, because the next person through
 * that proxy is not necessarily allowed to watch it.
 */
function privatelyCacheable(res: Parameters<RequestHandler>[1]): void {
  res.setHeader("Cache-Control", "private, max-age=600");
  res.setHeader("X-Content-Type-Options", "nosniff");
}

/** What each kind of member is served as. */
const MEDIA_TYPES: Readonly<Record<string, string>> = {
  ".m3u8": "application/vnd.apple.mpegurl",
  ".ts": "video/mp2t",
  ".jpg": "image/jpeg",
};

/**
 * One file from inside a published video: a playlist, a segment, a poster.
 *
 * The name arrives from the URL, which makes it the one genuinely hostile
 * input in this file. Three things happen to it before it is used, in this
 * order: the pieces are rejoined, the result is checked against a character
 * whitelist that admits no "..", and its extension has to be one this video
 * is made of. Only then does it reach storage, which refuses anything that
 * resolves outside the root anyway — three checks that have to fail together.
 */
export const media: RequestHandler = async (req, res) => {
  const { lessonId } = req.params as unknown as LessonIdParams;

  // Express 5 hands a wildcard over as the path's pieces.
  const raw = (req.params as unknown as { name?: string | string[] }).name;
  const name = Array.isArray(raw) ? raw.join("/") : (raw ?? "");

  if (!isSafeMemberName(name)) throw notPartOfTheVideo();

  const extension = name.slice(name.lastIndexOf("."));
  const contentType = MEDIA_TYPES[extension];
  if (contentType === undefined) throw notPartOfTheVideo();

  const video = await playableVideo(lessonId);
  // The key came back with it because every playback route proves the same
  // thing; this one does not need it, so it does not keep it.
  video.key.fill(0);

  const size = await videoStorage.sizeUnder(video.prefix, name);
  if (size === null) throw notPartOfTheVideo();

  privatelyCacheable(res);
  res.setHeader("Content-Type", contentType);
  res.setHeader("Content-Length", String(size));

  await pipeline(videoStorage.readUnder(video.prefix, name), res);
};

/**
 * The decryption key.
 *
 * Sixteen bytes, read from the database and opened with VIDEO_ENC_KEY —
 * never from disk, where the plain key exists only while ffmpeg is running.
 * This is the one response in the application that must not be cached by
 * anything at all: it is the whole secret, and a copy of it in a browser's
 * disk cache outlives the session that was allowed to have it.
 */
export const videoKey: RequestHandler = async (req, res) => {
  const { lessonId } = req.params as unknown as LessonIdParams;
  const video = await playableVideo(lessonId);

  res.setHeader("Cache-Control", "no-store, private");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Content-Type", "application/octet-stream");
  res.setHeader("Content-Length", String(video.key.length));
  res.end(video.key);
};

export const poster: RequestHandler = async (req, res) => {
  const { lessonId } = req.params as unknown as LessonIdParams;
  const video = await playableVideo(lessonId);
  video.key.fill(0);

  const size = await videoStorage.sizeUnder(video.prefix, "poster.jpg");
  if (size === null) throw notPartOfTheVideo();

  privatelyCacheable(res);
  res.setHeader("Content-Type", "image/jpeg");
  res.setHeader("Content-Length", String(size));

  await pipeline(videoStorage.readUnder(video.prefix, "poster.jpg"), res);
};

function chunkTooLarge(): AppError {
  return new AppError(413, "CHUNK_TOO_LARGE", "That chunk is larger than this server takes.");
}

function notPartOfTheVideo(): AppError {
  // The same answer for "no such name" and "not allowed", so a caller cannot
  // map out what a video contains by watching which refusals differ.
  return new AppError(404, "NOT_FOUND", "That is not part of this video.");
}

/* -- helpers --------------------------------------------------------------- */
