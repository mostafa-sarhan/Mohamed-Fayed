/**
 * Lesson video: starting an upload, taking chunks, and the end of a video's
 * life.
 *
 * Kept away from the course service on purpose. A lesson's title and its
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
import { AssetKind, AssetStatus } from "@prisma/client";
import { env } from "../../../../config/env.js";
import { prisma } from "../../../../config/prisma.js";
import { writeAuditLog } from "../../../../lib/audit.js";
import { videoStorage } from "../../../../lib/video/video-storage.js";
import { isVideoExtension, videoToolsState } from "../../../../lib/video/video-tools.js";
import { AppError } from "../../../../utils/app-error.js";
import type { StartUploadInput } from "../../schemas/video.schema.js";
import { lessonNotFound, videoTypeRefused, type VideoActionContext } from "./rules.js";
import { finishUpload } from "./finish.js";

/** 8 MB, matching what the browser sends. The server accepts anything up to it. */
export const CHUNK_BYTES = 8 * 1024 * 1024;

/** An unfinished upload is kept this long before it is cleaned away. */
export const UPLOAD_TTL_MS = 7 * 24 * 60 * 60 * 1000;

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

/* -- refusals -------------------------------------------------------------- */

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

function videoTooLarge(): AppError {
  return new AppError(
    413,
    "VIDEO_TOO_LARGE",
    `That video is larger than ${String(env.MAX_VIDEO_GB)} GB, which is the most this site takes.`,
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

/* -- starting -------------------------------------------------------------- */

export type StartedUpload = {
  uploadId: string;
  receivedBytes: number;
  chunkBytes: number;
  expiresAt: Date;
  /**
   * The whole file was already here, and this call finished it.
   *
   * True only for the recovery case below: there is now a job queued and
   * nothing left to send. The browser needs no new behaviour for it — with
   * `receivedBytes` equal to the file's size its sending loop ends before its
   * first pass and it announces "processing", which is the truth — but an
   * answer that says plainly what happened is better than one that has to be
   * worked out from two numbers.
   */
  complete: boolean;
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

    const received = Number(existing.receivedBytes);
    const total = Number(existing.totalBytes);

    /*
     * Every byte is here and the upload was never finished.
     *
     * The server died between the last chunk landing and `finishUpload`
     * running — the row says 100%, the file on disk is complete, and no job
     * exists. Nothing the browser can do will move that on: it has nothing
     * left to send, so it asks for an offset it has already passed, is told
     * it has passed it, and sits at 100% for ever. The owner's only hint that
     * anything is wrong is a video that never starts processing.
     *
     * The only party that can finish it is the server, and this is where the
     * browser asks — on every page load while an upload is unfinished. So it
     * is finished here, which turns an upload stuck for good into one that a
     * reload repairs.
     */
    if (total > 0 && received >= total) {
      const queued = await finishUpload(lessonId, existing.id, existing.assetId);
      return {
        uploadId: existing.id,
        receivedBytes: received,
        chunkBytes: CHUNK_BYTES,
        expiresAt: existing.expiresAt,
        complete: queued,
      };
    }

    return {
      uploadId: existing.id,
      receivedBytes: received,
      chunkBytes: CHUNK_BYTES,
      expiresAt: existing.expiresAt,
      complete: false,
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
    complete: false,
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
