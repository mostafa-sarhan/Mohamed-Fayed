/**
 * Lesson video: starting an upload, taking chunks, and the end of a video's
 * life.
 *
 * Kept away from `course.service.ts` on purpose. A lesson's title and its
 * order are small synchronous facts; a video is a days-long state machine
 * with a background process attached, and mixing the two would make the file
 * that every page reads the file that also knows about ffmpeg.
 *
 * The one idea worth stating up front: **the server decides the offset.**
 * The browser says how far it thinks it got; the server answers with how far
 * it actually did, and a chunk sent to the wrong place is refused with the
 * right one rather than written. A resumable upload where the client is in
 * charge of the offset is a resumable upload that silently corrupts files
 * after the first dropped connection.
 */
import { statfs } from "node:fs/promises";
import type { Readable } from "node:stream";
import { AssetKind, AssetStatus, type PrismaClient, VideoJobStatus } from "@prisma/client";
import { env } from "../../config/env.js";
import { prisma } from "../../config/prisma.js";
import { writeAuditLog, type RequestOrigin } from "../../lib/audit.js";
import { videoStorage } from "../../lib/video-storage.js";
import { isVideoExtension, videoToolsState, VIDEO_CONTAINERS } from "../../lib/video-tools.js";
import { AppError } from "../../utils/app-error.js";
import { dropJobsFor } from "../video/queue.js";
import { wake } from "../video/worker.js";
import type { StartUploadInput } from "./video.schema.js";

/** 8 MB, matching what the browser sends. The server accepts anything up to it. */
export const CHUNK_BYTES = 8 * 1024 * 1024;

/** An unfinished upload is kept this long before it is cleaned away. */
export const UPLOAD_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * How long a write lock may be held before it is treated as abandoned.
 *
 * One chunk over a terrible connection, with room to spare. Shorter and a
 * slow-but-alive upload would have its lock stolen; longer and a request
 * that died mid-chunk would block the retry for minutes.
 */
const WRITE_LOCK_STALE_MS = 5 * 60 * 1000;

/**
 * How much room the output needs, as a multiple of the original.
 *
 * Three renditions of a well-compressed source commonly come to somewhat
 * more than the source itself, and the original has to sit there the whole
 * time it is being read. 2.5× the upload is the figure that stops a 9 GB
 * file filling the disk at 95% of the encode, which is the worst possible
 * moment to find out.
 */
const OUTPUT_SPACE_FACTOR = 2.5;

/** The same transaction-client shape the course service uses. */
type Tx = Omit<PrismaClient, "$connect" | "$disconnect" | "$on" | "$transaction" | "$use" | "$extends">;

export type VideoActionContext = {
  actorId: string;
  origin: RequestOrigin;
};

/* -- refusals -------------------------------------------------------------- */

function lessonNotFound(): AppError {
  return new AppError(404, "LESSON_NOT_FOUND", "That lesson is not here.");
}

function uploadNotFound(): AppError {
  return new AppError(404, "UPLOAD_NOT_FOUND", "There is no upload in progress for this lesson.");
}

export function toolsMissing(): AppError {
  return new AppError(
    503,
    "VIDEO_TOOLS_MISSING",
    "This server cannot prepare videos yet: ffmpeg is not installed. Nothing else is affected.",
  );
}

function uploadInProgress(): AppError {
  return new AppError(
    409,
    "UPLOAD_IN_PROGRESS",
    "This lesson already has a video upload in progress. Cancel it before starting another.",
  );
}

function offsetMismatch(expected: number): AppError {
  return new AppError(
    409,
    "OFFSET_MISMATCH",
    "That chunk does not start where this upload got to.",
    // The right offset, so the browser can carry on rather than start again.
    { expectedOffset: expected },
  );
}

function videoTooLarge(): AppError {
  return new AppError(
    413,
    "VIDEO_TOO_LARGE",
    `That video is larger than ${String(env.MAX_VIDEO_GB)} GB, which is the most this site takes.`,
  );
}

function videoTypeRefused(): AppError {
  return new AppError(
    415,
    "VIDEO_TYPE_REFUSED",
    `That is not a kind of video this site can prepare. Allowed: ${Object.keys(VIDEO_CONTAINERS).join(", ")}.`,
  );
}

function notEnoughDisk(needGb: number, freeGb: number): AppError {
  return new AppError(
    507,
    "NOT_ENOUGH_SPACE",
    `There is not enough room on the server for this video. It needs about ${needGb.toFixed(1)} GB ` +
      `of free space to upload and prepare, and ${freeGb.toFixed(1)} GB is free. ` +
      "Remove a video you no longer need, or ask for more disk.",
  );
}

function writeInProgress(): AppError {
  return new AppError(
    409,
    "CHUNK_IN_FLIGHT",
    "Another part of this upload is being written. Try that chunk again in a moment.",
  );
}

function noVideo(): AppError {
  return new AppError(404, "NO_VIDEO", "This lesson has no video.");
}

/* -- what the pages read --------------------------------------------------- */

export type VideoState = {
  /** null when there is nothing at all. */
  status: AssetStatus | null;
  /** 0-100 while uploading or processing. */
  percent: number | null;
  originalName: string | null;
  durationSec: number | null;
  width: number | null;
  height: number | null;
  /** The whole encoded video, in bytes. Null until it is ready. */
  sizeBytes: number | null;
  variants: string[];
  hasPoster: boolean;
  /** Why it failed, when it did. */
  reason: string | null;
  /**
   * There is a finished video that can be watched right now.
   *
   * Separate from `status`, because during a replacement the two disagree and
   * both answers are true: the status describes what is being prepared, and
   * this describes what is still being served. The browser walk showed why it
   * matters — the card read only the status, so clicking Replace took the
   * player off the page, and an owner swapping a video on a live course saw
   * the lesson go blank for the length of the encode even though students
   * were still watching the old one throughout.
   */
  playable: boolean;
  /** The upload in progress, for a page that has just been reloaded. */
  upload: {
    originalName: string;
    totalBytes: number;
    receivedBytes: number;
    lastModifiedMs: number | null;
    expiresAt: Date;
  } | null;
};

/**
 * Everything the Video card needs, in one answer.
 *
 * Reads the asset, the upload and the job together because the card shows
 * one state made from all three: "uploading" is an upload row, "processing"
 * is a job row, "ready" and "failed" are the asset.
 */
export async function getVideoState(lessonId: string): Promise<VideoState> {
  const lesson = await prisma.lesson.findUnique({
    where: { id: lessonId },
    select: {
      id: true,
      videoAsset: {
        select: {
          id: true,
          status: true,
          originalName: true,
          durationSec: true,
          width: true,
          height: true,
          variants: true,
          posterKey: true,
          storageKey: true,
          sizeBytes: true,
        },
      },
      videoUpload: {
        select: {
          originalName: true,
          totalBytes: true,
          receivedBytes: true,
          lastModifiedMs: true,
          expiresAt: true,
          assetId: true,
        },
      },
    },
  });
  if (!lesson) throw lessonNotFound();

  const upload = lesson.videoUpload;
  const live = lesson.videoAsset;

  /*
   * The pending asset, which is not the lesson's video yet.
   *
   * While a replacement is uploading or encoding, the lesson still points at
   * the old video — that is what keeps it playing — so the pending one has
   * to be looked up through the upload or the job rather than through the
   * lesson.
   */
  const pendingAssetId = upload?.assetId ?? null;
  const job = await prisma.videoJob.findFirst({
    where: {
      lessonId,
      status: { in: [VideoJobStatus.QUEUED, VideoJobStatus.RUNNING, VideoJobStatus.FAILED] },
    },
    orderBy: { createdAt: "desc" },
    select: { status: true, progress: true, reason: true, assetId: true },
  });

  if (upload) {
    return {
      status: AssetStatus.UPLOADING,
      percent:
        upload.totalBytes > 0n
          ? Math.min(100, Number((upload.receivedBytes * 100n) / upload.totalBytes))
          : 0,
      originalName: upload.originalName,
      durationSec: live?.durationSec ?? null,
      width: null,
      height: null,
      sizeBytes: null,
      variants: [],
      hasPoster: false,
      reason: null,
      playable: live?.status === AssetStatus.READY,
      upload: {
        originalName: upload.originalName,
        totalBytes: Number(upload.totalBytes),
        receivedBytes: Number(upload.receivedBytes),
        lastModifiedMs: upload.lastModifiedMs === null ? null : Number(upload.lastModifiedMs),
        expiresAt: upload.expiresAt,
      },
    };
  }

  if (job && job.status !== VideoJobStatus.FAILED && job.assetId !== pendingAssetId) {
    const pending = await prisma.asset.findUnique({
      where: { id: job.assetId },
      select: { originalName: true },
    });
    return {
      status: AssetStatus.PROCESSING,
      percent: job.progress,
      originalName: pending?.originalName ?? null,
      durationSec: live?.durationSec ?? null,
      width: null,
      height: null,
      sizeBytes: null,
      variants: [],
      hasPoster: false,
      reason: null,
      playable: live?.status === AssetStatus.READY,
      upload: null,
    };
  }

  if (job?.status === VideoJobStatus.FAILED && (!live || live.id === job.assetId)) {
    const pending = await prisma.asset.findUnique({
      where: { id: job.assetId },
      select: { originalName: true },
    });
    return {
      status: AssetStatus.FAILED,
      percent: null,
      originalName: pending?.originalName ?? null,
      durationSec: null,
      width: null,
      height: null,
      sizeBytes: null,
      variants: [],
      hasPoster: false,
      reason: job.reason,
      playable: false,
      upload: null,
    };
  }

  if (!live) {
    return {
      status: null,
      percent: null,
      originalName: null,
      durationSec: null,
      width: null,
      height: null,
      sizeBytes: null,
      variants: [],
      hasPoster: false,
      reason: null,
      playable: false,
      upload: null,
    };
  }

  const sizeBytes =
    live.status === AssetStatus.READY ? await videoStorage.prefixSize(live.storageKey) : null;

  return {
    status: live.status,
    percent: null,
    originalName: live.originalName,
    durationSec: live.durationSec,
    width: live.width,
    height: live.height,
    sizeBytes,
    variants: live.variants,
    hasPoster: live.posterKey !== null,
    reason: null,
    playable: live.status === AssetStatus.READY,
    upload: null,
  };
}

/* -- starting -------------------------------------------------------------- */

export type StartedUpload = {
  uploadId: string;
  receivedBytes: number;
  chunkBytes: number;
  expiresAt: Date;
};

/**
 * Begins an upload, or hands back the one already in progress.
 *
 * Idempotent on purpose: the browser calls this on every page load while an
 * upload is unfinished, and a second call for the same file must continue it
 * rather than throw it away. A *different* file, though, is refused — there
 * is one live upload per lesson, and silently replacing the owner's
 * half-sent 9 GB file because they picked the wrong one from the dialog
 * would be unforgivable.
 */
export async function startUpload(
  lessonId: string,
  input: StartUploadInput,
  context: VideoActionContext,
): Promise<StartedUpload> {
  if (!videoToolsState().available) throw toolsMissing();

  const extension = input.fileName.split(".").pop()?.toLowerCase() ?? "";
  if (!isVideoExtension(extension)) throw videoTypeRefused();

  const maxBytes = env.MAX_VIDEO_GB * 1024 * 1024 * 1024;
  if (input.sizeBytes > maxBytes) throw videoTooLarge();

  const lesson = await prisma.lesson.findUnique({
    where: { id: lessonId },
    select: { id: true },
  });
  if (!lesson) throw lessonNotFound();

  const existing = await prisma.videoUpload.findUnique({
    where: { lessonId },
    select: {
      id: true,
      originalName: true,
      totalBytes: true,
      receivedBytes: true,
      lastModifiedMs: true,
      expiresAt: true,
      assetId: true,
    },
  });

  if (existing) {
    const sameFile =
      existing.originalName === input.fileName &&
      Number(existing.totalBytes) === input.sizeBytes &&
      (input.lastModifiedMs === undefined ||
        existing.lastModifiedMs === null ||
        Number(existing.lastModifiedMs) === input.lastModifiedMs);

    if (!sameFile) throw uploadInProgress();

    return {
      uploadId: existing.id,
      receivedBytes: Number(existing.receivedBytes),
      chunkBytes: CHUNK_BYTES,
      expiresAt: existing.expiresAt,
    };
  }

  /*
   * Room on the disk, before a single byte is accepted.
   *
   * Checked here rather than discovered at 95%: the original has to land in
   * full, then be read while three renditions are written beside it. A
   * refusal now is one sentence the owner can act on; a refusal later is
   * nine gigabytes of their evening.
   */
  await requireDiskSpace(input.sizeBytes);

  const storageKey = videoStorage.newPartialKey();

  const created = await prisma.$transaction(async (tx) => {
    const asset = await tx.asset.create({
      data: {
        kind: AssetKind.VIDEO,
        storageKey,
        originalName: input.fileName,
        mimeType: `video/${extension === "mov" ? "quicktime" : extension}`,
        sizeBytes: BigInt(input.sizeBytes),
        status: AssetStatus.UPLOADING,
        uploadedById: context.actorId,
      },
      select: { id: true },
    });

    return await tx.videoUpload.create({
      data: {
        lessonId,
        assetId: asset.id,
        originalName: input.fileName,
        totalBytes: BigInt(input.sizeBytes),
        ...(input.lastModifiedMs === undefined
          ? {}
          : { lastModifiedMs: BigInt(input.lastModifiedMs) }),
        expiresAt: new Date(Date.now() + UPLOAD_TTL_MS),
      },
      select: { id: true, expiresAt: true },
    });
  });

  await writeAuditLog({
    action: "course.video_upload_started",
    actorId: context.actorId,
    targetType: "Lesson",
    targetId: lessonId,
    meta: { fileName: input.fileName, sizeBytes: input.sizeBytes },
    origin: context.origin,
  });

  return {
    uploadId: created.id,
    receivedBytes: 0,
    chunkBytes: CHUNK_BYTES,
    expiresAt: created.expiresAt,
  };
}

/** Free space, or a refusal the owner can understand. */
async function requireDiskSpace(uploadBytes: number): Promise<void> {
  const needed = uploadBytes * (1 + OUTPUT_SPACE_FACTOR);

  let free: number;
  try {
    const info = await statfs(env.STORAGE_DIR);
    free = Number(info.bavail) * Number(info.bsize);
  } catch {
    // A filesystem that will not answer is not a reason to refuse an upload.
    return;
  }

  if (free < needed) {
    throw notEnoughDisk(needed / 1024 ** 3, free / 1024 ** 3);
  }
}

/* -- taking a chunk -------------------------------------------------------- */

export type ChunkResult = {
  receivedBytes: number;
  totalBytes: number;
  /** True when the last byte has arrived and the job has been queued. */
  complete: boolean;
};

/**
 * Writes one chunk at one offset.
 *
 * The three things this has to get right, and how:
 *
 * **Two writers at once.** A conditional update takes the row's `writing`
 * flag; whoever loses is told to try again rather than queued behind the
 * winner. Two requests appending to one file is how a video ends up with a
 * chunk written twice and a hole where the next one should be.
 *
 * **A chunk cut halfway.** The bytes are written first and the row is
 * updated afterwards, with only as many bytes as actually landed. A
 * connection that dies mid-chunk leaves the file longer than the row says,
 * and the next write truncates to the row's offset before it starts — so the
 * dead tail is cut off rather than built on.
 *
 * **A repeat whose answer was lost.** The browser sends the same chunk again
 * because it never heard the first one. The offset it sends is behind where
 * the server got to, so it is refused with the real offset and the browser
 * skips ahead. Harmless, which is the requirement.
 */
export async function writeChunk(
  lessonId: string,
  offset: number,
  body: Readable,
): Promise<ChunkResult> {
  const upload = await prisma.videoUpload.findUnique({
    where: { lessonId },
    select: {
      id: true,
      assetId: true,
      totalBytes: true,
      receivedBytes: true,
      writing: true,
      writingSince: true,
      asset: { select: { storageKey: true, originalName: true } },
    },
  });
  if (!upload) throw uploadNotFound();

  const received = Number(upload.receivedBytes);
  const total = Number(upload.totalBytes);

  if (offset !== received) throw offsetMismatch(received);

  // Take the write lock. A lock whose holder died is fair game.
  const stale = new Date(Date.now() - WRITE_LOCK_STALE_MS);
  const locked = await prisma.videoUpload.updateMany({
    where: {
      id: upload.id,
      receivedBytes: BigInt(offset),
      OR: [{ writing: false }, { writingSince: { lt: stale } }],
    },
    data: { writing: true, writingSince: new Date() },
  });
  if (locked.count === 0) throw writeInProgress();

  try {
    const sizeOnDisk = await videoStorage.writeChunkAt(upload.asset.storageKey, offset, body);
    const written = Math.min(sizeOnDisk, total);

    /*
     * The row is updated to what is on disk, not to what was expected.
     *
     * If the connection died halfway, `sizeOnDisk` is short and the next
     * chunk simply starts from there. The row is never ahead of the bytes,
     * which is the invariant the whole resume depends on.
     */
    await prisma.videoUpload.update({
      where: { id: upload.id },
      data: { receivedBytes: BigInt(written), writing: false, writingSince: null },
    });

    const complete = written >= total;
    if (complete) await finishUpload(lessonId, upload.id, upload.assetId);

    return { receivedBytes: written, totalBytes: total, complete };
  } catch (failure) {
    // Let the lock go, and put the row back to what is really on disk so the
    // retry is told the truth.
    const sizeOnDisk = (await videoStorage.partialSize(upload.asset.storageKey)) ?? offset;
    await prisma.videoUpload
      .update({
        where: { id: upload.id },
        data: {
          receivedBytes: BigInt(Math.min(Math.max(sizeOnDisk, 0), total)),
          writing: false,
          writingSince: null,
        },
      })
      .catch(() => undefined);
    throw failure;
  }
}

/**
 * The last byte has arrived: check it really is a video, then queue it.
 *
 * The extension was checked when the upload started and the first bytes are
 * checked here, but neither proves much on its own — so ffprobe reads the
 * finished file before a job is created. A disguised playlist fails at this
 * point, with nothing published and nothing queued.
 */
async function finishUpload(lessonId: string, uploadId: string, assetId: string): Promise<void> {
  const asset = await prisma.asset.findUnique({
    where: { id: assetId },
    select: { storageKey: true, originalName: true },
  });
  if (!asset) return;

  const extension = asset.originalName.split(".").pop()?.toLowerCase() ?? "";
  const demuxer = isVideoExtension(extension) ? VIDEO_CONTAINERS[extension] : undefined;
  if (demuxer === undefined) {
    await abandonUpload(uploadId, assetId, asset.storageKey);
    throw videoTypeRefused();
  }

  const { probeVideo, NotAVideo } = await import("../../lib/video-probe.js");
  try {
    await probeVideo(videoStorage.partialPath(asset.storageKey), demuxer);
  } catch (failure) {
    await abandonUpload(uploadId, assetId, asset.storageKey);
    if (failure instanceof NotAVideo) {
      throw new AppError(
        415,
        "NOT_A_VIDEO",
        "That file does not contain a video this server can read.",
      );
    }
    throw failure;
  }

  await prisma.$transaction(async (tx) => {
    await tx.asset.update({ where: { id: assetId }, data: { status: AssetStatus.PROCESSING } });
    await tx.videoJob.create({ data: { assetId, lessonId } });
    await tx.videoUpload.delete({ where: { id: uploadId } });
  });

  wake();
}

async function abandonUpload(
  uploadId: string,
  assetId: string,
  storageKey: string,
): Promise<void> {
  await prisma.videoUpload.deleteMany({ where: { id: uploadId } }).catch(() => undefined);
  await prisma.asset.deleteMany({ where: { id: assetId } }).catch(() => undefined);
  await videoStorage.removePartial(storageKey).catch(() => undefined);
}

/* -- cancelling, removing -------------------------------------------------- */

/**
 * Stops whatever is happening and leaves nothing behind.
 *
 * Works in every state the spec asks about: an upload halfway through, a job
 * waiting, a job running. The running case is the interesting one — deleting
 * the job row is what makes the worker's next heartbeat fail, which aborts
 * ffmpeg within a heartbeat interval. The worker then deletes its own
 * temporary directory, so no byte of a cancelled encode survives.
 */
export async function cancelVideo(
  lessonId: string,
  context: VideoActionContext,
): Promise<{ cancelled: boolean }> {
  const removed = await prisma.$transaction(async (tx) => {
    const lesson = await tx.lesson.findUnique({
      where: { id: lessonId },
      select: {
        id: true,
        videoAssetId: true,
        videoUpload: { select: { id: true, assetId: true, asset: { select: { storageKey: true } } } },
      },
    });
    if (!lesson) throw lessonNotFound();

    const jobs = await tx.videoJob.findMany({
      where: {
        lessonId,
        status: { in: [VideoJobStatus.QUEUED, VideoJobStatus.RUNNING, VideoJobStatus.FAILED] },
      },
      select: { id: true, assetId: true, asset: { select: { storageKey: true, status: true } } },
    });

    // Only the pending ones. A cancel must never touch the video students
    // are watching — that is what Remove is for.
    const pending = jobs.filter((job) => job.assetId !== lesson.videoAssetId);

    const partialKeys: string[] = [];
    const assetIds: string[] = [];

    if (lesson.videoUpload) {
      partialKeys.push(lesson.videoUpload.asset.storageKey);
      assetIds.push(lesson.videoUpload.assetId);
      await tx.videoUpload.delete({ where: { id: lesson.videoUpload.id } });
    }

    for (const job of pending) {
      partialKeys.push(job.asset.storageKey);
      assetIds.push(job.assetId);
      await tx.videoJob.delete({ where: { id: job.id } });
    }

    if (assetIds.length > 0) {
      await tx.asset.deleteMany({ where: { id: { in: assetIds } } });
    }

    return { partialKeys, cancelled: assetIds.length > 0 };
  });

  // Bytes after the commit. A partial key and a published prefix are removed
  // the same way: removePrefix handles a directory, removePartial a file,
  // and a cancelled video may be either depending on how far it got.
  for (const key of removed.partialKeys) {
    await videoStorage.removePartial(key).catch(() => undefined);
    await videoStorage.removePrefix(key).catch(() => undefined);
  }

  if (removed.cancelled) {
    await writeAuditLog({
      action: "course.video_cancelled",
      actorId: context.actorId,
      targetType: "Lesson",
      targetId: lessonId,
      origin: context.origin,
    });
  }

  return { cancelled: removed.cancelled };
}

/**
 * Takes the lesson's video away for good.
 *
 * Students stop seeing the lesson the moment this commits, because
 * visibility.ts asks for a READY video and there is no longer one. That rule
 * is not repeated here; the dialog warns, and the single definition decides.
 */
export async function removeVideo(
  lessonId: string,
  context: VideoActionContext,
): Promise<{ removed: boolean }> {
  const result = await prisma.$transaction(async (tx) => {
    const lesson = await tx.lesson.findUnique({
      where: { id: lessonId },
      select: { id: true, videoAssetId: true, videoAsset: { select: { storageKey: true } } },
    });
    if (!lesson) throw lessonNotFound();
    if (lesson.videoAssetId === null || !lesson.videoAsset) throw noVideo();

    const prefix = lesson.videoAsset.storageKey;

    await tx.lesson.update({
      where: { id: lessonId },
      data: { videoAssetId: null, durationSec: null },
    });
    await tx.videoJob.deleteMany({ where: { assetId: lesson.videoAssetId } });
    await tx.asset.delete({ where: { id: lesson.videoAssetId } });

    return { prefix };
  });

  await videoStorage.removePrefix(result.prefix).catch((failure: unknown) => {
    console.error("Video: could not delete a removed video's files:", failure);
  });

  await writeAuditLog({
    action: "course.video_removed",
    actorId: context.actorId,
    targetType: "Lesson",
    targetId: lessonId,
    origin: context.origin,
  });

  return { removed: true };
}

/**
 * Everything a deleted lesson's video needs taken with it.
 *
 * Called from `course.service.ts`'s `deleteLesson`, inside its transaction,
 * so the rows go atomically with the lesson. The keys come back for the
 * caller to delete after the commit, which is the pattern the file deletion
 * already uses: rows first, bytes afterwards, and a byte that will not
 * delete is a log line rather than a failed request.
 */
export async function purgeLessonVideo(tx: Tx, lessonId: string): Promise<string[]> {
  const lesson = await tx.lesson.findUnique({
    where: { id: lessonId },
    select: {
      videoAssetId: true,
      videoAsset: { select: { storageKey: true } },
      videoUpload: { select: { id: true, assetId: true, asset: { select: { storageKey: true } } } },
    },
  });
  if (!lesson) return [];

  const keys: string[] = [];
  const assetIds: string[] = [];

  if (lesson.videoAssetId !== null && lesson.videoAsset) {
    keys.push(lesson.videoAsset.storageKey);
    assetIds.push(lesson.videoAssetId);
  }

  if (lesson.videoUpload) {
    keys.push(lesson.videoUpload.asset.storageKey);
    assetIds.push(lesson.videoUpload.assetId);
  }

  // Anything mid-encode for this lesson, whichever asset it belongs to.
  // Deleting the job is what stops the worker: its next heartbeat fails and
  // it aborts ffmpeg rather than finishing an encode for a lesson that is
  // not there any more.
  const jobs = await tx.videoJob.findMany({
    where: { lessonId },
    select: { assetId: true, asset: { select: { storageKey: true } } },
  });
  for (const job of jobs) {
    keys.push(job.asset.storageKey);
    assetIds.push(job.assetId);
  }

  await tx.videoJob.deleteMany({ where: { lessonId } });
  await tx.videoUpload.deleteMany({ where: { lessonId } });

  // The lesson's own row is about to go; detach first so the asset delete is
  // not refused by the foreign key.
  if (lesson.videoAssetId !== null) {
    await tx.lesson.update({ where: { id: lessonId }, data: { videoAssetId: null } });
  }
  if (assetIds.length > 0) {
    await tx.asset.deleteMany({ where: { id: { in: [...new Set(assetIds)] } } });
  }

  return [...new Set(keys)];
}

/** Deletes the bytes of a purged lesson's video. After the commit, always. */
export async function forgetVideoKeys(keys: string[]): Promise<void> {
  for (const key of keys) {
    await videoStorage.removePartial(key).catch(() => undefined);
    await videoStorage.removePrefix(key).catch(() => undefined);
  }
}

/* -- playback -------------------------------------------------------------- */

export type PlayableVideo = {
  prefix: string;
  /** The raw AES key, opened from the sealed one. Never logged, never stored. */
  key: Buffer;
};

/**
 * The lesson's ready video, for the guarded playback routes.
 *
 * Returns the prefix and the key together because the three playback
 * endpoints — playlist, segment, key — all need to prove the same thing
 * first: that this lesson has a ready video and the caller may see it.
 */
export async function playableVideo(lessonId: string): Promise<PlayableVideo> {
  const lesson = await prisma.lesson.findUnique({
    where: { id: lessonId },
    select: {
      videoAsset: { select: { status: true, storageKey: true, videoKeySealed: true } },
    },
  });
  if (!lesson) throw lessonNotFound();

  const asset = lesson.videoAsset;
  if (!asset || asset.status !== AssetStatus.READY || asset.videoKeySealed === null) {
    throw noVideo();
  }

  const { open } = await import("../../lib/secret-box.js");
  return { prefix: asset.storageKey, key: Buffer.from(open(asset.videoKeySealed), "base64") };
}

/* -- housekeeping ---------------------------------------------------------- */

/**
 * Clears uploads nobody came back for.
 *
 * Seven days, and deliberately not storage's one-day `tmp` sweep: an owner
 * who starts a 9 GB upload on a Friday and finishes it on a Monday is doing
 * nothing wrong, and a sweep that deleted their partial file overnight would
 * be indistinguishable from a bug.
 */
export async function sweepExpiredUploads(): Promise<number> {
  const expired = await prisma.videoUpload.findMany({
    where: { expiresAt: { lt: new Date() } },
    select: { id: true, assetId: true, asset: { select: { storageKey: true } } },
  });
  if (expired.length === 0) return 0;

  const keys = expired.map((upload) => upload.asset.storageKey);

  await prisma.videoUpload.deleteMany({ where: { id: { in: expired.map((u) => u.id) } } });
  await dropJobsFor(expired.map((u) => u.assetId));
  await prisma.asset.deleteMany({ where: { id: { in: expired.map((u) => u.assetId) } } });

  for (const key of keys) {
    await videoStorage.removePartial(key).catch(() => undefined);
  }

  console.log(`Video: removed ${String(expired.length)} upload(s) nobody came back for.`);
  return expired.length;
}
