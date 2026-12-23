/**
 * The transcoding queue, in the database.
 *
 * Not an in-memory list, and not a library. In the database because a
 * restart during a forty-minute encode must not lose the job, and because
 * the worker is meant to be liftable into its own process later without
 * anything above it noticing — which means the only thing shared between the
 * two sides can be rows.
 *
 * One job at a time. Encoding is CPU-bound and already takes every spare
 * core; running two at once makes both slower and the site less responsive,
 * and buys nothing. The claim is still written as if there could be several
 * workers, because the day this becomes a second process there will be.
 */
import { randomUUID } from "node:crypto";
import { VideoJobStatus } from "@prisma/client";
import { prisma } from "../../config/prisma.js";

/**
 * How long a job may go without a heartbeat before it is considered
 * abandoned.
 *
 * Comfortably more than the heartbeat interval: a machine under load can
 * miss one, and taking a job away from a worker that is still encoding it
 * would mean two ffmpeg processes writing the same directory.
 */
export const HEARTBEAT_STALE_MS = 2 * 60 * 1000;

/** How often a running job says it is still alive. */
export const HEARTBEAT_INTERVAL_MS = 20 * 1000;

/** How many times a job is retried before it is given up on. */
export const MAX_ATTEMPTS = 3;

/** This process, for the `claimedBy` column. One per run, not per job. */
export const WORKER_ID = `${process.pid.toString()}-${randomUUID().slice(0, 8)}`;

export type ClaimedJob = {
  id: string;
  assetId: string;
  lessonId: string;
  attempts: number;
};

/**
 * Takes the oldest queued job, if there is one.
 *
 * The claim is a conditional update rather than a read followed by a write:
 * `updateMany` with the status in its `where` is one statement, so two
 * workers racing for the same row produce one winner and one `count: 0`.
 * A `SELECT ... FOR UPDATE` would also work and would hold a transaction
 * open across the read; this does not.
 */
export async function claimNextJob(): Promise<ClaimedJob | null> {
  const now = new Date();

  // Anything whose worker died is queued again first, so a restart picks up
  // where it left off rather than waiting for new work.
  await requeueAbandoned(now);

  const candidate = await prisma.videoJob.findFirst({
    where: { status: VideoJobStatus.QUEUED },
    orderBy: { createdAt: "asc" },
    select: { id: true, assetId: true, lessonId: true, attempts: true },
  });
  if (!candidate) return null;

  const claimed = await prisma.videoJob.updateMany({
    where: { id: candidate.id, status: VideoJobStatus.QUEUED },
    data: {
      status: VideoJobStatus.RUNNING,
      attempts: { increment: 1 },
      claimedBy: WORKER_ID,
      claimedAt: now,
      heartbeatAt: now,
      progress: 0,
      reason: null,
    },
  });

  // Somebody else got it between the read and the update. Not an error:
  // there will be another one next time round.
  if (claimed.count === 0) return null;

  return { ...candidate, attempts: candidate.attempts + 1 };
}

/**
 * Puts jobs whose worker stopped talking back in the queue.
 *
 * This is what makes a restart mid-encode safe. The ffmpeg process died with
 * its server, its working directory was a temporary one that is now rubbish,
 * and the job is simply not started — so queueing it again re-runs it from
 * the beginning, which for an encode is the only correct resumption point.
 */
export async function requeueAbandoned(now = new Date()): Promise<number> {
  const stale = new Date(now.getTime() - HEARTBEAT_STALE_MS);

  const result = await prisma.videoJob.updateMany({
    where: {
      status: VideoJobStatus.RUNNING,
      OR: [{ heartbeatAt: { lt: stale } }, { heartbeatAt: null }],
    },
    data: { status: VideoJobStatus.QUEUED, claimedBy: null, claimedAt: null, progress: 0 },
  });

  if (result.count > 0) {
    console.log(`Video: put ${String(result.count)} interrupted job(s) back in the queue.`);
  }
  return result.count;
}

/**
 * Says the job is still alive, and reports how far it has got.
 *
 * Returns false when the row has gone or has been taken — which is the
 * worker's signal to stop. A lesson deleted mid-encode removes the job by
 * cascade, and the heartbeat is how the encode finds out in under twenty
 * seconds instead of at the end of an hour.
 */
export async function heartbeat(jobId: string, progress: number): Promise<boolean> {
  const result = await prisma.videoJob.updateMany({
    where: { id: jobId, status: VideoJobStatus.RUNNING, claimedBy: WORKER_ID },
    data: { heartbeatAt: new Date(), progress: Math.max(0, Math.min(100, Math.round(progress))) },
  });
  return result.count > 0;
}

export async function finishJob(jobId: string): Promise<void> {
  await prisma.videoJob.updateMany({
    where: { id: jobId },
    data: { status: VideoJobStatus.DONE, progress: 100, reason: null, claimedBy: null },
  });
}

/**
 * Records a failure, and decides whether to try again.
 *
 * Three attempts, because the failures worth retrying are the transient ones
 * — a disk that was briefly full, a machine that was killed mid-run. A file
 * ffmpeg cannot read fails identically three times, which costs a few
 * minutes and saves having to tell the difference.
 */
export async function failJob(
  jobId: string,
  attempts: number,
  ownerMessage: string,
): Promise<{ willRetry: boolean }> {
  const willRetry = attempts < MAX_ATTEMPTS;

  await prisma.videoJob.updateMany({
    where: { id: jobId },
    data: {
      status: willRetry ? VideoJobStatus.QUEUED : VideoJobStatus.FAILED,
      reason: ownerMessage,
      claimedBy: null,
      claimedAt: null,
      progress: 0,
    },
  });

  return { willRetry };
}

/** Removes a job for an asset that is being cancelled or replaced. */
export async function dropJobsFor(assetIds: string[]): Promise<void> {
  if (assetIds.length === 0) return;
  await prisma.videoJob.deleteMany({ where: { assetId: { in: assetIds } } });
}
