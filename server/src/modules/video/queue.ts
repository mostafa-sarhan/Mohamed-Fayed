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
import { AssetStatus, VideoJobKind, VideoJobStatus } from "@prisma/client";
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

/**
 * A job the worker has taken, and what it is for.
 *
 * A union on `kind` rather than one shape with a nullable `lessonId`: the
 * worker has to branch anyway — a lesson becomes encrypted HLS, a home film
 * becomes one silent loop — and this way the compiler is what stops the
 * lesson path reading a lesson id that a home film does not have.
 */
/**
 * `queuedSeconds`: how long this job sat waiting before anyone took it.
 *
 * Worked out here because here is where both ends of it are already known,
 * and reported by the worker in its one timing line. It is the stage nothing
 * else can see: the owner watches "preparing" from the moment the upload
 * finishes, and whether those minutes were spent encoding or waiting behind
 * another lesson is invisible from outside.
 */
export type ClaimedJob = { queuedSeconds: number } & (
  | { kind: "LESSON"; id: string; assetId: string; lessonId: string; attempts: number }
  | { kind: "HOME_FILM" | "HOME_TRAILER"; id: string; assetId: string; attempts: number }
);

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
    select: {
      id: true,
      assetId: true,
      lessonId: true,
      attempts: true,
      kind: true,
      createdAt: true,
    },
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

  const attempts = candidate.attempts + 1;
  const queuedSeconds = (now.getTime() - candidate.createdAt.getTime()) / 1000;

  /*
   * The database's CHECK constraint says a lesson job has a lesson and a
   * home film has none, so this can only fail if that constraint is gone.
   * Checked rather than asserted: a job with no lesson taking the lesson
   * path would encode into a lesson's directory under a name built from
   * `undefined`.
   */
  if (candidate.kind !== VideoJobKind.LESSON) {
    return {
      kind: candidate.kind,
      id: candidate.id,
      assetId: candidate.assetId,
      attempts,
      queuedSeconds,
    };
  }

  if (candidate.lessonId === null) {
    await failJob(candidate.id, MAX_ATTEMPTS, "That job lost its lesson.");
    return null;
  }

  return {
    kind: "LESSON",
    id: candidate.id,
    assetId: candidate.assetId,
    lessonId: candidate.lessonId,
    attempts,
    queuedSeconds,
  };
}

/**
 * What a job that has crashed the server MAX_ATTEMPTS times is given up with.
 *
 * In the owner's words rather than the worker's, because this is the text the
 * Video card shows. It names the one thing they can act on: the file itself,
 * since a video that takes the process down with it every time is far more
 * likely to be the problem than three unrelated crashes.
 */
const ABANDONED_REASON =
  `Preparing this video stopped unexpectedly ${String(MAX_ATTEMPTS)} times, ` +
  "so the server has given up on it. Try uploading it again, or a different copy of it.";

/**
 * Puts jobs whose worker stopped talking back in the queue.
 *
 * This is what makes a restart mid-encode safe. The ffmpeg process died with
 * its server, its working directory is now rubbish, and the job is simply not
 * started — so queueing it again re-runs it from the beginning, which for an
 * encode is the only correct resumption point.
 *
 * Except when it has already had every attempt it is allowed. A file that
 * kills the process reaches this path rather than `failJob`, so without the
 * attempt count here it would be claimed, crash the server, be found stale,
 * and be claimed again — for ever, by a video that is never going to encode.
 * The ceiling is the same `MAX_ATTEMPTS` the ordinary failure path uses: a
 * crash costs an attempt just as a refusal does.
 */
export async function requeueAbandoned(now = new Date()): Promise<number> {
  const stale = new Date(now.getTime() - HEARTBEAT_STALE_MS);
  const abandoned = {
    status: VideoJobStatus.RUNNING,
    OR: [{ heartbeatAt: { lt: stale } }, { heartbeatAt: null }],
  };

  /*
   * A job whose video is already published is finished, not abandoned.
   *
   * It gets here when the encode succeeded, the rows were written, and only
   * the last UPDATE saying "done" did not land — a dropped connection at the
   * one moment it costs the most. Everything below would then do damage:
   * queueing it again re-encodes a video whose original has already been
   * deleted, and a job out of attempts is given up on, which marks a
   * published, playable video FAILED.
   *
   * So it is settled first, and falls out of both queries below by no longer
   * being RUNNING. The asset is the authority here, not the job: READY is
   * written inside the same transaction that points the lesson at it, so an
   * asset that says READY has a video a student can watch.
   */
  const finished = await prisma.videoJob.findMany({
    where: { ...abandoned, asset: { status: AssetStatus.READY } },
    select: { id: true },
  });

  if (finished.length > 0) {
    await prisma.videoJob.updateMany({
      where: { id: { in: finished.map((job) => job.id) } },
      data: {
        status: VideoJobStatus.DONE,
        progress: 100,
        reason: null,
        claimedBy: null,
        claimedAt: null,
      },
    });
    console.log(
      `Video: ${String(finished.length)} job(s) had finished without being marked done.`,
    );
  }

  /*
   * The ones that are out of attempts, failed before anything is requeued.
   *
   * Read first because the asset has to be marked too and the update loses
   * the ids. The asset is what the Video card reads for "failed", so a job
   * marked FAILED beside an asset still saying PROCESSING would show the
   * owner a video that is for ever nearly ready.
   */
  const exhausted = await prisma.videoJob.findMany({
    where: { ...abandoned, attempts: { gte: MAX_ATTEMPTS } },
    select: { id: true, assetId: true },
  });

  if (exhausted.length > 0) {
    await prisma.videoJob.updateMany({
      where: { id: { in: exhausted.map((job) => job.id) } },
      data: {
        status: VideoJobStatus.FAILED,
        reason: ABANDONED_REASON,
        claimedBy: null,
        claimedAt: null,
        progress: 0,
      },
    });

    await prisma.asset.updateMany({
      where: { id: { in: exhausted.map((job) => job.assetId) } },
      data: { status: AssetStatus.FAILED },
    });

    console.error(
      `Video: gave up on ${String(exhausted.length)} job(s) that stopped the server ` +
        `${String(MAX_ATTEMPTS)} times.`,
    );
  }

  const result = await prisma.videoJob.updateMany({
    where: { ...abandoned, attempts: { lt: MAX_ATTEMPTS } },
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

/**
 * Hands a claimed job straight back, without spending an attempt.
 *
 * For a shutdown, which is the one way a running job stops that is nobody's
 * fault. The attempt is given back because nothing was learnt by stopping it
 * — the file was never judged — and counting it would mean three deploys
 * during a long encode retire a video that has not once been allowed to
 * finish. The ordinary failure path keeps its attempt; this one does not.
 *
 * Queued at once rather than left to the staleness check, so the next start
 * picks it up immediately instead of two minutes later.
 */
export async function releaseJob(jobId: string): Promise<void> {
  await prisma.videoJob.updateMany({
    // Only this worker's own claim, so a job already taken over by another
    // process is not dragged back out of its hands.
    where: { id: jobId, status: VideoJobStatus.RUNNING, claimedBy: WORKER_ID },
    data: {
      status: VideoJobStatus.QUEUED,
      attempts: { decrement: 1 },
      claimedBy: null,
      claimedAt: null,
      heartbeatAt: null,
      progress: 0,
      reason: null,
    },
  });
}

/** Removes a job for an asset that is being cancelled or replaced. */
export async function dropJobsFor(assetIds: string[]): Promise<void> {
  if (assetIds.length === 0) return;
  await prisma.videoJob.deleteMany({ where: { assetId: { in: assetIds } } });
}
