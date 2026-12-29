import { pipeline } from "node:stream/promises";
import type { Request, RequestHandler } from "express";
import { requestOrigin } from "../../../lib/audit.js";
import { AppError } from "../../../utils/app-error.js";
import { MAX_FILE_BYTES } from "../../../lib/storage/file-types.js";
import { FileTooLarge, storage } from "../../../lib/storage/storage.js";
import { checkingSignature, contentDisposition, describeIncoming, fileTooLarge } from "../../../lib/storage/upload.js";
import { getAdmin } from "../../../types/request-admin.js";
import { forgetVideoKeys } from "../services/video/index.js";
import type {
  AttachmentIdParams,
  CreateLessonInput,
  CreateModuleInput,
  LessonIdParams,
  ModuleIdParams,
  RenameAttachmentInput,
  UpdateModuleInput,
  ReorderInput,
  UpdateCourseInput,
  UpdateLessonInput,
} from "../schemas/course.schema.js";
import {
  attachFile,
  type CourseActionContext,
  createLesson,
  createModule,
  deleteLesson,
  deleteModule,
  fileForDownload,
  getCourse,
  getLesson,
  lessonAcceptingFiles,
  removeFile,
  renameFile,
  updateModule,
  reorder,
  setCoursePublished,
  setCourseArabicTitle,
  updateLesson,
} from "../services/course/index.js";

/** Who is acting, from the guard and the request — never from the body. */
function contextOf(req: Request): CourseActionContext {
  return { actorId: getAdmin(req).userId, origin: requestOrigin(req) };
}

/* -- reading --------------------------------------------------------------- */

export const overview: RequestHandler = async (_req, res) => {
  res.json(await getCourse());
};

export const lesson: RequestHandler = async (req, res) => {
  const { lessonId } = req.params as unknown as LessonIdParams;
  res.json(await getLesson(lessonId));
};

/* -- the course ------------------------------------------------------------ */

/**
 * The course itself. Either field, or both — whichever the owner sent.
 *
 * Applied in order, so sending both is one request and one answer rather than
 * two round trips the dashboard would have to sequence itself. The last call
 * supplies the overview, so the answer always describes the course after
 * every change in the request, not after the first of them.
 */
export const publish: RequestHandler = async (req, res) => {
  const { isPublished, titleAr } = req.body as UpdateCourseInput;
  const context = contextOf(req);

  let overview = null;
  if (isPublished !== undefined) overview = await setCoursePublished(isPublished, context);
  if (titleAr !== undefined) overview = await setCourseArabicTitle(titleAr, context);

  // The schema refuses a body with neither, so this cannot be null.
  res.json(overview);
};

/* -- modules --------------------------------------------------------------- */

export const addModule: RequestHandler = async (req, res) => {
  const input = req.body as CreateModuleInput;
  res.status(201).json(await createModule(input, contextOf(req)));
};

export const editModule: RequestHandler = async (req, res) => {
  const { moduleId } = req.params as unknown as ModuleIdParams;
  const input = req.body as UpdateModuleInput;
  res.json(await updateModule(moduleId, input, contextOf(req)));
};

export const dropModule: RequestHandler = async (req, res) => {
  const { moduleId } = req.params as unknown as ModuleIdParams;
  res.json(await deleteModule(moduleId, contextOf(req)));
};

/* -- lessons --------------------------------------------------------------- */

export const addLesson: RequestHandler = async (req, res) => {
  const input = req.body as CreateLessonInput;
  res.status(201).json(await createLesson(input, contextOf(req)));
};

export const editLesson: RequestHandler = async (req, res) => {
  const { lessonId } = req.params as unknown as LessonIdParams;
  const input = req.body as UpdateLessonInput;
  res.json(await updateLesson(lessonId, input, contextOf(req)));
};

/**
 * Deletes a lesson, then its files.
 *
 * The rows go in a transaction; the bytes go after it has committed. A file
 * that will not delete is logged and nothing more: the lesson is already
 * gone, the owner's action succeeded, and turning "we could not reclaim some
 * disk space" into a failure would tell them something is wrong when the
 * thing they asked for is done.
 */
export const dropLesson: RequestHandler = async (req, res) => {
  const { lessonId } = req.params as unknown as LessonIdParams;
  const { course, storageKeys, videoKeys } = await deleteLesson(lessonId, contextOf(req));

  res.json(course);
  // Bytes after the answer, as everywhere else: the owner's screen does not
  // wait on an unlink, and a file that will not delete is a log line.
  await forgetFiles(storageKeys);
  await forgetVideoKeys(videoKeys);
};

/* -- the order ------------------------------------------------------------- */

export const saveOrder: RequestHandler = async (req, res) => {
  const input = req.body as ReorderInput;
  res.json(await reorder(input, contextOf(req)));
};

/* -- files ----------------------------------------------------------------- */

/**
 * One file, streamed from the request straight to disk.
 *
 * The order of the four steps is the whole design:
 *
 * 1. **Headers first.** The name decides what it claims to be, and an
 *    impossible claim is refused before a byte is read.
 * 2. **The lesson is checked**, so a file is not written for a lesson that
 *    has gone or is already full.
 * 3. **The body is streamed to storage**, through a signature check and a
 *    byte counter, into a temporary name that is renamed only when the last
 *    byte lands.
 * 4. **The rows are written.** If that fails, the bytes are removed, so a
 *    failure leaves nothing behind in either place.
 *
 * A cancelled upload — the owner presses the button, the browser aborts —
 * tears the pipeline down at step 3, and the temporary file goes with it.
 */
export const uploadFile: RequestHandler = async (req, res) => {
  const { lessonId } = req.params as unknown as LessonIdParams;
  const context = contextOf(req);

  const incoming = describeIncoming({
    name: req.get("x-file-name"),
    contentLength: lengthOf(req.get("content-length")),
  });

  await lessonAcceptingFiles(lessonId);

  let stored;
  try {
    stored = await storage.write(checkingSignature(req, incoming.type), {
      prefix: "lesson-files",
      maxBytes: MAX_FILE_BYTES,
    });
  } catch (failure) {
    // The counter's refusal, turned into the answer the page knows.
    if (failure instanceof FileTooLarge) throw fileTooLarge();
    throw failure;
  }

  try {
    const { lesson } = await attachFile(
      lessonId,
      {
        storageKey: stored.key,
        originalName: incoming.name,
        mimeType: incoming.type.mimeType,
        sizeBytes: stored.sizeBytes,
      },
      context,
    );
    res.status(201).json(lesson);
  } catch (failure) {
    // The bytes arrived but the rows did not: the lesson was deleted while
    // the upload was in flight, or it filled up. Either way nothing points at
    // these bytes and nothing ever will.
    await forgetFiles([stored.key]);
    throw failure;
  }
};

export const editFile: RequestHandler = async (req, res) => {
  const { lessonId, attachmentId } = req.params as unknown as AttachmentIdParams;
  const input = req.body as RenameAttachmentInput;
  res.json(await renameFile(lessonId, attachmentId, input, contextOf(req)));
};

export const dropFile: RequestHandler = async (req, res) => {
  const { lessonId, attachmentId } = req.params as unknown as AttachmentIdParams;
  const { lesson, storageKey } = await removeFile(lessonId, attachmentId, contextOf(req));

  res.json(lesson);
  await forgetFiles([storageKey]);
};

/**
 * Hands the bytes over, as a download and nothing else.
 *
 * Three headers, each stopping a different thing:
 *
 * - `Content-Disposition: attachment` — the browser saves it instead of
 *   showing it. Nothing from here is ever rendered as a page.
 * - `X-Content-Type-Options: nosniff` — and it does not second-guess the
 *   type either, which is how a .txt full of markup becomes a page.
 * - `Content-Type` from the database, not from the request.
 *
 * `no-store` is already on everything under /api/admin, so a downloaded file
 * does not sit in a shared cache.
 */
export const downloadFile: RequestHandler = async (req, res) => {
  const { lessonId, attachmentId } = req.params as unknown as AttachmentIdParams;
  const file = await fileForDownload(lessonId, attachmentId);

  /*
   * Does the file actually exist, before a single header is written.
   *
   * The row saying a file is there and the bytes being there are two
   * different facts, and they come apart: a restore from a database backup
   * without the storage folder, a half-finished migration between disks, a
   * deletion that removed the row's bytes but kept the row. Setting the
   * headers first and finding out afterwards is the worst of both — the
   * answer is already a 200 with a Content-Length and an attachment
   * disposition, so the browser saves a truncated or empty file under the
   * right name and the owner has no idea anything went wrong. Asking first
   * costs one stat and turns a silently corrupt download into a 404.
   */
  const onDisk = await storage.size(file.storageKey);
  if (onDisk === null) {
    throw new AppError(
      404,
      "FILE_MISSING",
      "That file’s record is here but its contents are not on the server.",
    );
  }

  res.setHeader("Content-Type", file.mimeType);
  res.setHeader("Content-Disposition", contentDisposition(file.originalName));
  res.setHeader("X-Content-Type-Options", "nosniff");
  // What is really there, not what the row remembers. They agree in every
  // ordinary case; when they do not, the bytes are the truth.
  res.setHeader("Content-Length", String(onDisk));

  // Through pipeline, so a reader that goes away closes the file handle
  // rather than leaving it open until the process notices.
  await pipeline(storage.read(file.storageKey), res);
};

/* -- helpers --------------------------------------------------------------- */

function lengthOf(header: string | undefined): number | undefined {
  if (header === undefined) return undefined;
  const value = Number(header);
  return Number.isFinite(value) && value >= 0 ? value : undefined;
}

/**
 * Deletes stored bytes that nothing points at any more.
 *
 * Never throws. The rows have already gone and the owner's action has already
 * succeeded; a file that will not delete is disk space to reclaim later, not
 * a reason to report a failure for something that worked.
 */
async function forgetFiles(keys: string[]): Promise<void> {
  for (const key of keys) {
    try {
      await storage.remove(key);
    } catch (failure) {
      console.error(`Could not delete stored file ${key}:`, failure);
    }
  }
}
