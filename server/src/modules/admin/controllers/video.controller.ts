import type { RequestHandler } from "express";
import { requestOrigin } from "../../../lib/audit.js";
import { cappedAt } from "../../../lib/storage/upload.js";
import { serveKey, serveMember, servePoster, wildcardName } from "../../../lib/video/serve.js";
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
 * One file from inside a published video: a playlist, a segment.
 *
 * The guard is `requireAdmin`, applied by the router that mounts this. What
 * happens after it — the hostile name from the URL, the character whitelist,
 * the extension, the headers — is `lib/video/serve.ts`, shared with the
 * student's player so the two cannot answer the same question differently.
 */
export const media: RequestHandler = async (req, res) => {
  const { lessonId } = req.params as unknown as LessonIdParams;

  const video = await playableVideo(lessonId);
  // Every playback route proves the same thing, so the key comes back with
  // the prefix. This one does not need it, so it does not keep it.
  video.key.fill(0);

  await serveMember(res, video.prefix, wildcardName(req.params));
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
  serveKey(res, video.key);
};

export const poster: RequestHandler = async (req, res) => {
  const { lessonId } = req.params as unknown as LessonIdParams;
  const video = await playableVideo(lessonId);
  video.key.fill(0);
  await servePoster(res, video.prefix);
};

function chunkTooLarge(): AppError {
  return new AppError(413, "CHUNK_TOO_LARGE", "That chunk is larger than this server takes.");
}

/* -- helpers --------------------------------------------------------------- */
