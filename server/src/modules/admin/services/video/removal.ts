/**
 * Cancelling an upload or an encode, and taking a video away for good.
 */

import { type PrismaClient, VideoJobStatus } from "@prisma/client";
import { prisma } from "../../../../config/prisma.js";
import { writeAuditLog } from "../../../../lib/audit.js";
import { videoStorage } from "../../../../lib/video/video-storage.js";
import { lessonNotFound, noVideo, type VideoActionContext } from "./rules.js";

/** The same transaction-client shape the course service uses. */
type Tx = Omit<PrismaClient, "$connect" | "$disconnect" | "$on" | "$transaction" | "$use" | "$extends">;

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
 * Called from the course service's `deleteLesson`, inside its transaction,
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
