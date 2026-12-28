/**
 * What the Video card reads.
 */

import { AssetStatus, VideoJobStatus } from "@prisma/client";
import { prisma } from "../../../../config/prisma.js";
import { videoStorage } from "../../../../lib/video/video-storage.js";
import { lessonNotFound } from "./rules.js";

/* -- what the pages read --------------------------------------------------- */

export type VideoState = {
  /** null when there is nothing at all. */
  status: AssetStatus | null;
  /** 0-100 while uploading or processing. */
  percent: number | null;
  /**
   * How many seconds the encode now running has been going, for "about ten
   * minutes left".
   *
   * The elapsed time and the percentage together are the only honest way to
   * say how much longer a video has: an hour of film is not a fixed number of
   * minutes of work — it depends on the picture, on how many renditions fit
   * it, and on what else the server is doing.
   *
   * A duration and not the moment it started, which is what this was. The
   * browser would then have had to subtract a server timestamp from its own
   * clock, and the two are not the same clock: a laptop ten minutes fast
   * reported ten minutes of progress that had not happened and an estimate
   * to match, and one set wrongly by an hour showed nothing at all. Both
   * ends now measure with the same clock, which is the server's, and the
   * browser only has to divide.
   *
   * Null unless something is being prepared. It restarts when a job is
   * retried, which is right: the attempt that is running is the one being
   * estimated.
   */
  preparingSeconds: number | null;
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
    select: { status: true, progress: true, reason: true, assetId: true, claimedAt: true },
  });

  if (upload) {
    return {
      status: AssetStatus.UPLOADING,
      percent:
        upload.totalBytes > 0n
          ? Math.min(100, Number((upload.receivedBytes * 100n) / upload.totalBytes))
          : 0,
      preparingSeconds: null,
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
      preparingSeconds:
        job.claimedAt === null ? null : (Date.now() - job.claimedAt.getTime()) / 1000,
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
      preparingSeconds: null,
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
      preparingSeconds: null,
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
    preparingSeconds: null,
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
