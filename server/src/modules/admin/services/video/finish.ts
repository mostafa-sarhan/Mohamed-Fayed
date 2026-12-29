/**
 * The last byte has arrived: check it really is a video, then queue it.
 */

import { AssetStatus } from "@prisma/client";
import { prisma } from "../../../../config/prisma.js";
import { videoStorage } from "../../../../lib/video/video-storage.js";
import { isVideoExtension, VIDEO_CONTAINERS } from "../../../../lib/video/video-tools.js";
import { AppError } from "../../../../utils/app-error.js";
import { wake } from "../../../video/worker.js";
import { videoTypeRefused } from "./rules.js";

/**
 * The upload arrived in full and the server could not check it.
 *
 * 503 rather than 415, because nothing is wrong with the file as far as
 * anyone knows and the bytes are still on the disk. The message says so: the
 * one thing the owner must not do is conclude their evening was wasted and
 * start again.
 */
function videoCheckFailed(): AppError {
  return new AppError(
    503,
    "VIDEO_CHECK_FAILED",
    "The server could not check that video just now. Nothing has been lost — the whole file is " +
      "on the server. Try finishing the upload again in a few minutes.",
  );
}

export async function finishUpload(
  lessonId: string,
  uploadId: string,
  assetId: string,
): Promise<boolean> {
  const asset = await prisma.asset.findUnique({
    where: { id: assetId },
    select: { storageKey: true, originalName: true },
  });
  if (!asset) return false;

  const extension = asset.originalName.split(".").pop()?.toLowerCase() ?? "";
  const demuxer = isVideoExtension(extension) ? VIDEO_CONTAINERS[extension] : undefined;
  if (demuxer === undefined) {
    await abandonUpload(uploadId, assetId, asset.storageKey);
    throw videoTypeRefused();
  }

  const { probeVideo, NotAVideo, ProbeUnavailable } = await import("../../../../lib/video/video-probe.js");
  try {
    await probeVideo(videoStorage.partialPath(asset.storageKey), demuxer);
  } catch (failure) {
    /*
     * Deleted only when the file is really not a video.
     *
     * The upload used to be thrown away on *any* probe failure, which meant a
     * busy server — one already encoding something, so ffprobe took more than
     * its minute — answered a completed nine-gigabyte upload by deleting it.
     * The owner's only recourse was to send the whole thing again, over the
     * same evening, to a server just as busy.
     *
     * So the verdict has to be a verdict. `NotAVideo` is ffprobe having read
     * the file and refused it: nothing is to be done with those bytes and
     * they go. A timeout or an ffprobe that would not start is this server
     * having failed to look, and the bytes stay exactly where they are —
     * complete, on disk, with the row still saying so — so that the owner's
     * next attempt checks them again rather than re-sending them.
     */
    if (failure instanceof NotAVideo) {
      await abandonUpload(uploadId, assetId, asset.storageKey);
      throw new AppError(
        415,
        "NOT_A_VIDEO",
        "That file does not contain a video this server can read.",
      );
    }

    if (failure instanceof ProbeUnavailable) throw videoCheckFailed();
    throw failure;
  }

  /*
   * The upload row is the gate, so two page loads make one job.
   *
   * The browser calls `start` on every load while an upload is unfinished,
   * and two tabs — or one tab reloaded twice — can both find the file
   * complete and both arrive here. With the job created first, the second
   * tripped the unique constraint on `assetId` and the owner got a 500 for
   * an upload that had in fact just succeeded; with the delete last, the
   * second also found no row to delete and failed on that instead.
   *
   * Deleting first turns the race into a lock. Postgres makes the second
   * DELETE wait for the first transaction to commit and then match nothing,
   * so exactly one caller sees `count: 1` and goes on to create the job. The
   * other has nothing to do and says the same thing to the browser: the
   * upload is finished and the video is on its way. Which of the two tabs won
   * is not information anybody wants.
   */
  const queued = await prisma.$transaction(async (tx) => {
    const claimed = await tx.videoUpload.deleteMany({ where: { id: uploadId } });
    if (claimed.count === 0) return false;

    await tx.asset.update({ where: { id: assetId }, data: { status: AssetStatus.PROCESSING } });
    await tx.videoJob.create({ data: { assetId, lessonId } });
    return true;
  });

  if (queued) wake();
  return true;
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
