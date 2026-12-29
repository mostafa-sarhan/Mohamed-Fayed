/**
 * The worker: takes a job, encodes it, publishes it.
 *
 * In this process for now, started from `server.ts`, and written so that it
 * need not be. Nothing here is imported by a route, nothing here holds state
 * another part of the server reads, and the only things it touches are rows
 * and files. Moving it to `node dist/modules/video/worker.js` is a matter of
 * giving it its own entry point and deleting one line from `server.ts`.
 *
 * The shape is a loop with a poll, not a queue library. One job at a time,
 * a few seconds of sleep when there is nothing to do, and a heartbeat while
 * there is. A video arriving does not wait for the poll — `wake()` is called
 * when one is queued — so the interval only matters after a restart.
 */
import { createReadStream } from "node:fs";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { AssetKind, AssetStatus } from "@prisma/client";
import { prisma } from "../../config/prisma.js";
import { env } from "../../config/env.js";
import { sealVideoKey } from "../../lib/video-key.js";
import { videoStorage } from "../../lib/video/video-storage.js";
import { storage } from "../../lib/storage/storage.js";
import { videoToolsState } from "../../lib/video/video-tools.js";
import { writeAuditLog } from "../../lib/audit.js";
import {
  claimNextJob,
  failJob,
  finishJob,
  heartbeat,
  HEARTBEAT_INTERVAL_MS,
  MAX_ATTEMPTS,
  releaseJob,
  requeueAbandoned,
} from "./queue.js";
import { TranscodeFailed, transcode } from "./transcode.js";
import {
  encodeHomeFilm,
  HOME_FILM_NAME,
  HOME_POSTER_NAME,
  MAX_HOME_FILM_BYTES,
  MAX_HOME_POSTER_BYTES,
  type HomeFilmResult,
} from "./home-film.js";
import { SITE_MEDIA_PREFIX } from "../site/services/site-media.js";

/** How long the loop sleeps when the queue is empty. */
const IDLE_POLL_MS = 5 * 1000;

/**
 * How long a shutdown waits for ffmpeg to go before it stops waiting.
 *
 * Generous for a process that has been sent SIGKILL and has only to die, and
 * short enough not to hold up a deploy. If it does run out, the job has still
 * been handed back; what is lost is the certainty that the old ffmpeg is gone
 * before the new process starts.
 */
const SHUTDOWN_GRACE_MS = 10 * 1000;

let running = false;
let stopping = false;
let wakeUp: (() => void) | null = null;

/**
 * The encode happening right now, so a shutdown can stop it and wait.
 *
 * `stopper` is the same controller ffmpeg is watching; `finished` resolves
 * when `runOne` has let go of the job — after ffmpeg has exited and after the
 * job row is back in the queue. Without a handle on both, a shutdown could
 * only ask and hope.
 */
let inFlight: { stopper: AbortController; finished: Promise<void> } | null = null;

/**
 * Set while the process is going down, to tell one abort from another.
 *
 * An abort during a shutdown and an abort because the owner pressed Cancel
 * arrive at the same `catch` by the same route, and they call for opposite
 * things: the cancelled job is gone and should stay gone, the interrupted one
 * is wanted and should cost nothing.
 */
let shuttingDown = false;

/** Nudges the loop, for when a job has just been queued. */
export function wake(): void {
  wakeUp?.();
}

/**
 * Starts the loop.
 *
 * Returns immediately. Safe to call when the tools are missing: it logs
 * nothing extra — startup has already said so — and simply does not run,
 * because every job it claimed would fail three times and be marked FAILED,
 * which would turn a missing dependency into a pile of broken lessons.
 */
export function startVideoWorker(): void {
  if (running) return;
  if (!videoToolsState().available) return;

  running = true;
  stopping = false;
  shuttingDown = false;
  void loop();
}

/**
 * Stops the loop, and the encode with it.
 *
 * Waited for rather than abandoned, which it was not before, and the reason
 * is what the restart used to find: ffmpeg is a child process, not a part of
 * this one. Letting the process exit with the encode still running left that
 * ffmpeg alive, orphaned, holding its working directory and every core it had
 * — and the next server, finding the job without a heartbeat, queued it and
 * started a *second* ffmpeg on the same video beside the first. Two encodes
 * of one file, competing for the disk they are both filling.
 *
 * So: abort, which kills ffmpeg; wait briefly for it to actually go; and the
 * job is handed back in the meantime by `runOne`, at once and without
 * spending an attempt, because a deploy is not a reason to retire a video.
 */
export async function stopVideoWorker(): Promise<void> {
  stopping = true;
  shuttingDown = true;
  wake();

  const job = inFlight;
  if (!job) return;

  job.stopper.abort();

  await Promise.race([
    job.finished,
    new Promise<void>((resolve) => {
      // Unref'd: once the encode has gone this timer must not be the reason
      // the process stays up for another ten seconds.
      setTimeout(resolve, SHUTDOWN_GRACE_MS).unref();
    }),
  ]);
}

async function loop(): Promise<void> {
  // Anything left RUNNING by the process that died goes back in the queue
  // before the first claim, so a restart resumes rather than stalls.
  await requeueAbandoned().catch((failure: unknown) => {
    console.error("Video: could not requeue interrupted jobs:", failure);
  });

  while (!stopping) {
    let claimed = false;
    try {
      claimed = await runOne();
    } catch (failure) {
      console.error("Video: the worker loop hit an error:", failure);
    }

    if (!claimed && !stopping) await sleep(IDLE_POLL_MS);
  }

  running = false;
}

function sleep(ms: number): Promise<void> {
  return new Promise<void>((resolve) => {
    const timer = setTimeout(() => {
      wakeUp = null;
      resolve();
    }, ms);
    // Not unref'd: a sleeping worker should not be a reason the process
    // exits mid-shutdown, and `stopping` is what ends the loop.
    wakeUp = () => {
      clearTimeout(timer);
      wakeUp = null;
      resolve();
    };
  });
}

/**
 * One beat, and what to make of it.
 *
 * The failure is caught here, and that is the whole point of the function.
 * Before it was, `void heartbeat(...).then(...)` meant a single failed UPDATE
 * during an encode — a connection the pool dropped, a database restarted
 * under it — was an unhandled rejection, which Node turns into an exit. One
 * blip, and the entire server went down in the middle of somebody's upload.
 *
 * A beat that could not be written is treated as **still alive**, not as a
 * dead job. It says nothing about the job either way: the row may be perfectly
 * fine and the connection at fault, and aborting a two-hour encode over one
 * timed-out statement would be the worse mistake of the two. A job that really
 * has gone is caught by the next beat twenty seconds later, and a worker that
 * really has stopped is caught by the staleness check.
 *
 * Exported so the test can make the database call fail without having to
 * break the database.
 */
export async function heartbeatTick(
  jobId: string,
  progress: number,
  stopper: AbortController,
): Promise<void> {
  try {
    const alive = await heartbeat(jobId, progress);
    if (!alive) stopper.abort();
  } catch (failure) {
    console.error(
      `Video: the heartbeat for job ${jobId} could not be written; ` +
        "treating the job as still alive:",
      failure,
    );
  }
}

/** One job, start to finish. Returns false when there was nothing to do. */
async function runOne(): Promise<boolean> {
  const job = await claimNextJob();
  if (!job) return false;

  const stopper = new AbortController();

  /*
   * A handle on this encode, registered before anything else is awaited.
   *
   * `release` is called from the `finally` below, once ffmpeg has exited and
   * the job row has been dealt with — so a shutdown awaiting `finished` is
   * awaiting exactly the thing it needs to be sure of.
   *
   * It is set here, immediately after the claim, rather than further down,
   * because `stopVideoWorker` has nothing to abort and nothing to wait for
   * while it is null. A shutdown landing in that gap used to return at once,
   * reporting the worker stopped, and this function then carried on into
   * `transcode` and started ffmpeg — the orphaned encode the shutdown exists
   * to prevent, with the process already on its way out. Registering first
   * leaves one window, between the claim and this line, and the check at the
   * top of the try below closes it by handing the job straight back.
   */
  let release!: () => void;
  inFlight = {
    stopper,
    finished: new Promise<void>((resolve) => {
      release = resolve;
    }),
  };

  let beat: ReturnType<typeof setInterval> | null = null;
  let workDir: string | null = null;
  /**
   * The video is on the disk and the rows name it: the encode succeeded.
   *
   * From here nothing that goes wrong is this video's fault, and the failure
   * path below must not be taken — it would queue a finished job to be
   * encoded again, or, out of attempts, mark a published video FAILED.
   */
  let published = false;

  try {
    /*
     * The shutdown arrived while the claim was in flight.
     *
     * Handed back without spending an attempt, exactly as an interrupted
     * encode is, and ffmpeg is never started: a job claimed by a process
     * that is going down has not been tried.
     */
    if (shuttingDown) {
      await releaseJob(job.id).catch((failure: unknown) => {
        console.error(`Video: could not hand job ${job.id} back to the queue:`, failure);
      });
      return true;
    }

    const asset = await prisma.asset.findUnique({
      where: { id: job.assetId },
      select: { id: true, storageKey: true, originalName: true, mimeType: true },
    });

    // The lesson was deleted, or the upload cancelled, between queueing and
    // claiming. Nothing to do and nothing to report.
    if (!asset) {
      await finishJob(job.id);
      return true;
    }

    const original = videoStorage.partialPath(asset.storageKey);

    /*
     * The heartbeat is also the cancellation channel.
     *
     * It fails when the row has gone — a deleted lesson, a cancelled upload —
     * and that is the signal to stop ffmpeg. Twenty seconds is the worst case
     * between the owner pressing Cancel and the encode actually stopping,
     * which is far better than discovering it at the end of an hour.
     */
    let lastProgress = 0;
    beat = setInterval(() => {
      void heartbeatTick(job.id, lastProgress, stopper);
    }, HEARTBEAT_INTERVAL_MS);

    workDir = await videoStorage.workingDirectory();

    const encoding = {
      sourcePath: original,
      demuxer: demuxerFor(asset.originalName),
      workDir,
      signal: stopper.signal,
      onProgress: (fraction: number) => {
        lastProgress = fraction * 100;
      },
    };

    /*
     * A home film takes its own, much shorter path and then stops.
     *
     * It shares everything above this line — the claim, the heartbeat that
     * is also the cancel channel, the abort on shutdown, the retries — and
     * nothing below it. A lesson becomes encrypted HLS in the private video
     * area; a home film becomes one small silent MP4 in ordinary storage,
     * where the public media route can reach it.
     */
    if (job.kind !== "LESSON") {
      const film = await encodeHomeFilm({
        ...encoding,
        keepsAudio: job.kind === "HOME_TRAILER",
      });
      if (stopper.signal.aborted) throw new TranscodeFailed("cancelled", "Cancelled.");

      await publishHomeFilm({ assetId: asset.id, workDir, film, originalKey: asset.storageKey });
      await rm(workDir, { recursive: true, force: true }).catch(() => undefined);
      workDir = null;
      published = true;

      await finishJob(job.id);
      return true;
    }

    const result = await transcode(encoding);

    if (stopper.signal.aborted) throw new TranscodeFailed("cancelled", "Cancelled.");

    // Published only now, complete, in one move.
    const publishStarted = Date.now();
    const prefix = videoStorage.newPrefix();
    await videoStorage.publish(workDir, prefix);
    workDir = null;

    /*
     * From here the bytes are on the disk and nothing points at them yet.
     *
     * If the rows cannot be written, that folder becomes unreachable: no row
     * names the prefix, so no sweep, no size count and no later delete will
     * ever find it, and a few gigabytes sit there until somebody notices the
     * disk. This variable is the only record of where it is, so it is spent
     * here — removed before the failure goes up, which puts the job back
     * exactly where a retry expects to find it, with nothing published.
     */
    try {
      await publishAsset({
        assetId: asset.id,
        lessonId: job.lessonId,
        prefix,
        result,
        originalKey: asset.storageKey,
      });
    } catch (failure) {
      await videoStorage.removePrefix(prefix).catch((removal: unknown) => {
        console.error(
          `Video: could not delete ${prefix}, published for a job that then failed to save:`,
          removal,
        );
      });
      throw failure;
    }

    published = true;

    /*
     * One line per lesson, saying where the time went.
     *
     * Written because "preparing is slow" is not something anybody can act
     * on, and because the only way this was ever measured before was reading
     * the modified times off the segments afterwards. Four numbers and the
     * ratio against the film's own length: a lesson that takes 1.5x its own
     * duration is the machine working as expected, and one that takes 4x is
     * a question with somewhere to start.
     */
    const stages = result.stages;
    const waited = job.queuedSeconds;
    const publishSeconds = (Date.now() - publishStarted) / 1000;
    const totalSeconds = waited + stages.probe + stages.encode + stages.poster + publishSeconds;
    const times = (seconds: number) => `${seconds.toFixed(1)}s`;

    console.info(
      `Video: prepared ${String(result.durationSec)}s of film as ${result.variants.join("/")} in ` +
        `${times(totalSeconds)} (${(totalSeconds / Math.max(1, result.durationSec)).toFixed(2)}x) — ` +
        `queued ${times(waited)}, probe ${times(stages.probe)}, encode ${times(stages.encode)}, ` +
        `poster ${times(stages.poster)}, publish ${times(publishSeconds)}`,
    );

    await finishJob(job.id);
    return true;
  } catch (failure) {
    /*
     * The video is published. Whatever this was, it was not the encode.
     *
     * `finishJob` is one UPDATE and it is the last thing that happens — but
     * it is still a database call, and a dropped connection at that moment
     * used to fall through to the failure path below: `failJob` queued a
     * finished job to be encoded again from an original that had just been
     * deleted, and on the third attempt marked a perfectly good video FAILED.
     * The owner's lesson went from ready to broken because one UPDATE timed
     * out.
     *
     * So it is tried once more, and if that fails too the job is left to
     * `requeueAbandoned`, which recognises a RUNNING job whose asset is
     * already READY and settles it rather than queueing it.
     */
    if (published) {
      console.error(`Video: job ${job.id} finished but could not be marked done:`, failure);
      await finishJob(job.id).catch((retry: unknown) => {
        console.error(`Video: marking job ${job.id} done failed a second time:`, retry);
      });
      return true;
    }

    /*
     * The server is going down. Not a failure, and not this job's fault.
     *
     * Handed straight back instead of failed: queued at once so the next
     * start finds it without waiting for the staleness check, and with its
     * attempt returned, because a job stopped by a deploy has not been tried.
     * Three restarts during a long encode would otherwise mark a perfectly
     * good video FAILED without ffmpeg ever having reached the end of it.
     */
    if (shuttingDown) {
      await releaseJob(job.id).catch((release: unknown) => {
        console.error(`Video: could not hand job ${job.id} back to the queue:`, release);
      });
      return true;
    }

    const cancelled = stopper.signal.aborted;
    const ownerMessage =
      failure instanceof TranscodeFailed
        ? failure.ownerMessage
        : "Something went wrong while preparing this video.";

    if (!cancelled) {
      console.error(`Video: job ${job.id} failed (attempt ${String(job.attempts)}):`, failure);
    }

    const { willRetry } = await failJob(job.id, job.attempts, ownerMessage);

    if (!willRetry && !cancelled) {
      await prisma.asset
        .updateMany({ where: { id: job.assetId }, data: { status: AssetStatus.FAILED } })
        .catch(() => undefined);

      await writeAuditLog({
        action: job.kind === "LESSON" ? "course.video_failed" : "site.film_failed",
        targetType: job.kind === "LESSON" ? "Lesson" : "home",
        targetId: job.kind === "LESSON" ? job.lessonId : "home",
        meta: { assetId: job.assetId, attempts: job.attempts, reason: ownerMessage },
        // No origin: the worker is not a request. The row says what happened
        // to which lesson, which is what anyone reading it wants to know.
        origin: {},
      }).catch(() => undefined);
    }

    return true;
  } finally {
    if (beat !== null) clearInterval(beat);
    if (workDir !== null) await rm(workDir, { recursive: true, force: true }).catch(() => undefined);
    // Last, and in that order: whoever is waiting on `finished` is waiting
    // to be told that ffmpeg has gone and the job has been dealt with.
    inFlight = null;
    release();
  }
}

type PublishOptions = {
  assetId: string;
  lessonId: string;
  prefix: string;
  originalKey: string;
  result: Awaited<ReturnType<typeof transcode>>;
};

/**
 * Makes the encoded video the lesson's video.
 *
 * One transaction, because this is the swap in a replace: until it commits,
 * the lesson still points at whatever it pointed at before and students are
 * still watching that. After it commits, the new one is live and the old
 * one's bytes are rubbish — deleted afterwards, outside the transaction, so
 * a slow unlink cannot hold a database lock.
 */
async function publishAsset(options: PublishOptions): Promise<void> {
  const { assetId, lessonId, prefix, originalKey, result } = options;

  const previous = await prisma.$transaction(async (tx) => {
    const lesson = await tx.lesson.findUnique({
      where: { id: lessonId },
      select: { videoAssetId: true },
    });

    // The lesson went while this was encoding. Leave the rows alone — the
    // cascade has already taken them — and let the caller delete the bytes.
    if (!lesson) return { oldAssetId: null, oldPrefix: null, gone: true as const };

    await tx.asset.update({
      where: { id: assetId },
      data: {
        kind: AssetKind.VIDEO,
        storageKey: prefix,
        status: AssetStatus.READY,
        durationSec: result.durationSec,
        width: result.width,
        height: result.height,
        variants: result.variants,
        posterKey: result.posterName === "" ? null : `${prefix}/${result.posterName}`,
        videoKeySealed: sealVideoKey(result.key.toString("base64")),
      },
    });

    const oldAssetId = lesson.videoAssetId !== assetId ? lesson.videoAssetId : null;
    let oldPrefix: string | null = null;

    if (oldAssetId !== null) {
      const old = await tx.asset.findUnique({
        where: { id: oldAssetId },
        select: { storageKey: true },
      });
      oldPrefix = old?.storageKey ?? null;
    }

    await tx.lesson.update({
      where: { id: lessonId },
      data: { videoAssetId: assetId, durationSec: result.durationSec },
    });

    // The upload row has done its job. Removing it here is what makes "one
    // live upload per lesson" true again for the next one.
    await tx.videoUpload.deleteMany({ where: { assetId } });

    if (oldAssetId !== null) await tx.asset.delete({ where: { id: oldAssetId } });

    return { oldAssetId, oldPrefix, gone: false as const };
  });

  // Bytes after the commit, always. A file that will not delete is a line in
  // the log and some wasted disk, not a failed encode.
  if (!env.KEEP_VIDEO_ORIGINALS) {
    await videoStorage.removePartial(originalKey).catch((failure: unknown) => {
      console.error("Video: could not delete the original after encoding:", failure);
    });
  }

  if (previous.gone) {
    await videoStorage.removePrefix(prefix).catch(() => undefined);
    return;
  }

  if (previous.oldPrefix !== null) {
    await videoStorage.removePrefix(previous.oldPrefix).catch((failure: unknown) => {
      console.error("Video: could not delete the replaced video's files:", failure);
    });
  }

  await writeAuditLog({
    action: previous.oldAssetId === null ? "course.video_ready" : "course.video_replaced",
    targetType: "Lesson",
    targetId: lessonId,
    meta: {
      assetId,
      durationSec: result.durationSec,
      variants: result.variants,
      ...(previous.oldAssetId === null ? {} : { replacedAssetId: previous.oldAssetId }),
    },
    origin: {},
  }).catch(() => undefined);
}

/** The demuxer for a name whose extension has already been checked. */
function demuxerFor(originalName: string): string {
  const extension = originalName.split(".").pop()?.toLowerCase() ?? "";
  return extension === "webm" || extension === "mkv"
    ? "matroska,webm"
    : "mov,mp4,m4a,3gp,3g2,mj2";
}

export { MAX_ATTEMPTS };


/**
 * Makes the encoded loop the film the home page shows.
 *
 * Unlike a lesson's video this goes into **ordinary** storage, under the
 * `site-media` prefix, because that is the only place the public media
 * route reads from and the prefix is what marks the file as the home
 * page's. The two files are written before the row is touched, so a
 * failure part way through leaves bytes nothing points at — which the
 * temp sweep collects — rather than a row pointing at a file that is not
 * there yet.
 */
async function publishHomeFilm(options: {
  assetId: string;
  workDir: string;
  film: HomeFilmResult;
  originalKey: string;
}): Promise<void> {
  const { assetId, workDir, film, originalKey } = options;

  const loop = await storage.write(createReadStream(join(workDir, HOME_FILM_NAME)), {
    prefix: SITE_MEDIA_PREFIX,
    maxBytes: MAX_HOME_FILM_BYTES,
  });

  const poster =
    film.posterName === ""
      ? null
      : await storage.write(createReadStream(join(workDir, HOME_POSTER_NAME)), {
          prefix: SITE_MEDIA_PREFIX,
          maxBytes: MAX_HOME_POSTER_BYTES,
        });

  await prisma.asset.update({
    where: { id: assetId },
    data: {
      kind: AssetKind.VIDEO,
      storageKey: loop.key,
      mimeType: "video/mp4",
      sizeBytes: BigInt(loop.sizeBytes),
      status: AssetStatus.READY,
      durationSec: film.durationSec,
      width: film.width,
      height: film.height,
      variants: [],
      posterKey: poster === null ? null : poster.key,
    },
  });

  /*
   * The original, now that the loop it produced is the asset.
   *
   * Deleted rather than kept: KEEP_VIDEO_ORIGINALS is about lessons, where
   * a re-encode at another quality is a real prospect. A home film is
   * decoration that the owner still has on his own machine, and keeping a
   * 4K master of it on the server costs more than it could ever save.
   */
  await videoStorage.removePartial(originalKey).catch(() => undefined);
}
