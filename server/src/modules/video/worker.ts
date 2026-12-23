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
import { rm } from "node:fs/promises";
import { AssetKind, AssetStatus } from "@prisma/client";
import { prisma } from "../../config/prisma.js";
import { env } from "../../config/env.js";
import { seal } from "../../lib/secret-box.js";
import { videoStorage } from "../../lib/video-storage.js";
import { videoToolsState } from "../../lib/video-tools.js";
import { writeAuditLog } from "../../lib/audit.js";
import {
  claimNextJob,
  failJob,
  finishJob,
  heartbeat,
  HEARTBEAT_INTERVAL_MS,
  MAX_ATTEMPTS,
  requeueAbandoned,
} from "./queue.js";
import { TranscodeFailed, transcode } from "./transcode.js";

/** How long the loop sleeps when the queue is empty. */
const IDLE_POLL_MS = 5 * 1000;

let running = false;
let stopping = false;
let wakeUp: (() => void) | null = null;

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
  void loop();
}

export async function stopVideoWorker(): Promise<void> {
  stopping = true;
  wake();
  // Nothing to await beyond the current tick: a job in flight is abandoned
  // deliberately, and the next start requeues it.
  await Promise.resolve();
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

/** One job, start to finish. Returns false when there was nothing to do. */
async function runOne(): Promise<boolean> {
  const job = await claimNextJob();
  if (!job) return false;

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

  const stopper = new AbortController();
  const original = videoStorage.partialPath(asset.storageKey);
  let workDir: string | null = null;

  /*
   * The heartbeat is also the cancellation channel.
   *
   * It fails when the row has gone — a deleted lesson, a cancelled upload —
   * and that is the signal to stop ffmpeg. Twenty seconds is the worst case
   * between the owner pressing Cancel and the encode actually stopping,
   * which is far better than discovering it at the end of an hour.
   */
  let lastProgress = 0;
  const beat = setInterval(() => {
    void heartbeat(job.id, lastProgress).then((alive) => {
      if (!alive) stopper.abort();
    });
  }, HEARTBEAT_INTERVAL_MS);

  try {
    workDir = await videoStorage.workingDirectory();

    const result = await transcode({
      sourcePath: original,
      demuxer: demuxerFor(asset.originalName),
      workDir,
      signal: stopper.signal,
      onProgress: (fraction) => {
        lastProgress = fraction * 100;
      },
    });

    if (stopper.signal.aborted) throw new TranscodeFailed("cancelled", "Cancelled.");

    // Published only now, complete, in one move.
    const prefix = videoStorage.newPrefix();
    await videoStorage.publish(workDir, prefix);
    workDir = null;

    await publishAsset({
      assetId: asset.id,
      lessonId: job.lessonId,
      prefix,
      result,
      originalKey: asset.storageKey,
    });

    await finishJob(job.id);
    return true;
  } catch (failure) {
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
        action: "course.video_failed",
        targetType: "Lesson",
        targetId: job.lessonId,
        meta: { assetId: job.assetId, attempts: job.attempts, reason: ownerMessage },
        // No origin: the worker is not a request. The row says what happened
        // to which lesson, which is what anyone reading it wants to know.
        origin: {},
      }).catch(() => undefined);
    }

    return true;
  } finally {
    clearInterval(beat);
    if (workDir !== null) await rm(workDir, { recursive: true, force: true }).catch(() => undefined);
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
        videoKeySealed: seal(result.key.toString("base64")),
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
