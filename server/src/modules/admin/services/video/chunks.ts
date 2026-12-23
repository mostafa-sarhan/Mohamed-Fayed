/**
 * One chunk, written where the server says it goes.
 */

import type { Readable } from "node:stream";
import { prisma } from "../../../../config/prisma.js";
import { videoStorage } from "../../../../lib/video/video-storage.js";
import { AppError } from "../../../../utils/app-error.js";
import { finishUpload } from "./finish.js";

/**
 * How long a write lock may be held before it is treated as abandoned.
 *
 * One chunk over a terrible connection, with room to spare. Shorter and a
 * slow-but-alive upload would have its lock stolen; longer and a request
 * that died mid-chunk would block the retry for minutes.
 */
const WRITE_LOCK_STALE_MS = 5 * 60 * 1000;

function uploadNotFound(): AppError {
  return new AppError(404, "UPLOAD_NOT_FOUND", "There is no upload in progress for this lesson.");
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

function writeInProgress(): AppError {
  return new AppError(
    409,
    "CHUNK_IN_FLIGHT",
    "Another part of this upload is being written. Try that chunk again in a moment.",
  );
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
 *
 * Returns true when a job was queued. False means the asset went while this
 * was running — a lesson deleted, an upload cancelled — and there is nothing
 * left to do or to report.
 */
