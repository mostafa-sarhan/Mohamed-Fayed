/**
 * Taking away the home page's files once the page has stopped using them.
 *
 * The page is saved as a whole: the editor sends every row every time, and
 * `saveSite` replaces the three lists with what arrived. That makes a replaced
 * film or a removed logo a row that simply is not in the next save — and until
 * this file existed, the bytes behind it stayed on the disk for ever, because
 * nothing had been told to delete them. A lesson's video has always cleaned up
 * after itself (`admin/services/video/removal.ts`); the home page now does the
 * same, by the same rules and in the same order.
 *
 * Three rules, and they are the whole of it:
 *
 * - **Nothing is deleted while anything still points at it.** Not another
 *   film, not a logo, not the mentor's photo, not a lesson. The question is
 *   asked of the database after the save has committed, so the answer is
 *   about the page as it now is, and a film the owner used twice survives the
 *   removal of one of its two rows.
 * - **Only the home page's own uploads.** The `site-media` prefix, or a
 *   `HOME_FILM`/`HOME_TRAILER` original still waiting to be encoded. A lesson
 *   video that somehow reached one of these rows is left alone and said so in
 *   the log; `site-media.ts` is what stops it ever getting there.
 * - **Rows first, bytes afterwards.** Inside the save's transaction for the
 *   rows, after the commit for the files, so a save that fails deletes
 *   nothing at all and a file that will not unlink is a line in the log
 *   rather than a failed save. Exactly the order `publishAsset` uses.
 *
 * And a sweep, for the two things the first part cannot reach: what was
 * already orphaned before any of this was written, and bytes that landed on
 * the disk with no row ever naming them — the worker writing a film's loop
 * in the moment between the save that removed it and the asset row going.
 */

import { AssetStatus, type Prisma, VideoJobKind, VideoJobStatus } from "@prisma/client";
import { prisma } from "../../../config/prisma.js";
import { storage } from "../../../lib/storage/storage.js";
import { videoStorage, PARTIAL_DIR } from "../../../lib/video/video-storage.js";
import { assetsOnTheHomePage } from "./public-media.js";
import { isSiteMediaKey, SITE_MEDIA_PREFIX } from "./site-media.js";

/**
 * How long an unused home page upload is kept before the sweep takes it.
 *
 * Forty-eight hours, and the length is the point. A file is uploaded before
 * the page that uses it is saved — that is the whole shape of the editor —
 * so between the upload and the save there is always a window in which
 * nothing points at the bytes and they are not rubbish. An owner who uploads
 * a film on Thursday evening, leaves the tab open and saves on Friday
 * morning must not find the file gone. Two days covers a weekend's worth of
 * second thoughts; the save-time deletion is what makes the sweep rare.
 */
export const UNUSED_MEDIA_TTL_MS = 48 * 60 * 60 * 1000;

/** One file the page has finished with, and what the log needs to say so. */
export type UnusedFile = {
  assetId: string;
  /** The name the owner's own machine gave it. Never part of a path. */
  originalName: string;
  /** The film or picture itself. */
  storageKey: string;
  /** The still beside a film, which is a second file. */
  posterKey: string | null;
  sizeBytes: bigint;
};

/** True for the original of a film that has not been encoded yet. */
function isPartialKey(storageKey: string): boolean {
  return storageKey.startsWith(`${PARTIAL_DIR}/`);
}

/** The two home kinds, which only the home page's upload route ever writes. */
const HOME_KINDS: VideoJobKind[] = [VideoJobKind.HOME_FILM, VideoJobKind.HOME_TRAILER];

/** A job that is on the queue or in ffmpeg's hands right now. */
const LIVE_JOB: VideoJobStatus[] = [VideoJobStatus.QUEUED, VideoJobStatus.RUNNING];

/**
 * Which of these assets anything at all still points at.
 *
 * Every table that can hold an asset id, asked in one query each. The home
 * page's own three are included even though the caller has usually just
 * worked them out: this is the function that gets to be the answer to "is it
 * safe to delete this", and a second opinion that leaves out half the
 * question is worth nothing.
 *
 * A lesson is in the list for the obvious reason and a `VideoUpload` for a
 * less obvious one — a row there is an upload still arriving, whose asset
 * exists precisely so the page can say "uploading" about it.
 */
export async function assetsStillReferenced(
  tx: Prisma.TransactionClient,
  ids: string[],
): Promise<Set<string>> {
  const wanted = [...new Set(ids)];
  if (wanted.length === 0) return new Set();

  const onTheHomePage = await assetsOnTheHomePage(tx);

  const lessons = await tx.lesson.findMany({
    where: { videoAssetId: { in: wanted } },
    select: { videoAssetId: true },
  });
  const attachments = await tx.lessonAttachment.findMany({
    where: { assetId: { in: wanted } },
    select: { assetId: true },
  });
  const uploads = await tx.videoUpload.findMany({
    where: { assetId: { in: wanted } },
    select: { assetId: true },
  });

  const used = new Set<string>();
  for (const id of wanted) if (onTheHomePage.has(id)) used.add(id);
  for (const row of lessons) if (row.videoAssetId !== null) used.add(row.videoAssetId);
  for (const row of attachments) used.add(row.assetId);
  for (const row of uploads) used.add(row.assetId);

  return used;
}

/**
 * Of these assets, the ones that are the home page's and that nothing uses.
 *
 * Given the ids the page pointed at before a save, it answers with the ones
 * it is now safe to forget. An id that belongs to something else — a lesson's
 * video, or a row that has since been pointed at again — comes back out of
 * the list rather than being deleted and regretted.
 */
export async function homeFilesNoLongerUsed(
  tx: Prisma.TransactionClient,
  ids: string[],
): Promise<UnusedFile[]> {
  const candidates = [...new Set(ids)];
  if (candidates.length === 0) return [];

  const used = await assetsStillReferenced(tx, candidates);
  const freed = candidates.filter((id) => !used.has(id));
  if (freed.length === 0) return [];

  const assets = await tx.asset.findMany({
    where: { id: { in: freed } },
    select: {
      id: true,
      originalName: true,
      storageKey: true,
      posterKey: true,
      sizeBytes: true,
      videoJob: { select: { kind: true } },
    },
  });

  const unused: UnusedFile[] = [];
  for (const asset of assets) {
    const kind = asset.videoJob?.kind;
    const ours = isSiteMediaKey(asset.storageKey) || (kind !== undefined && HOME_KINDS.includes(kind));

    /*
     * Not ours, so not ours to delete.
     *
     * This cannot happen while `refuseForeignAssets` runs on every save, and
     * it is loud rather than silent for exactly that reason: if it ever does,
     * the thing to know is that a file outside the home page reached one of
     * its rows, not that a tidy-up skipped something.
     */
    if (!ours) {
      console.error(
        `Home page: asset ${asset.id} left the page but is not one of its files; left alone.`,
      );
      continue;
    }

    unused.push({
      assetId: asset.id,
      originalName: asset.originalName,
      storageKey: asset.storageKey,
      posterKey: asset.posterKey,
      sizeBytes: asset.sizeBytes,
    });
  }

  return unused;
}

/**
 * Deletes the bytes. After the commit, always, and never throws.
 *
 * A film can be either of two things on the disk depending on how far it
 * got — a finished loop under `site-media`, or the owner's original under
 * `video-partials` waiting for a worker — so the key decides which storage
 * is asked, rather than both being tried in the hope that one of them is
 * right. A still is always a picture under `site-media`.
 */
export async function forgetHomeFiles(files: UnusedFile[]): Promise<void> {
  if (files.length === 0) return;

  const gone: string[] = [];

  for (const file of files) {
    const keys = file.posterKey === null ? [file.storageKey] : [file.storageKey, file.posterKey];

    for (const key of keys) {
      // Measured before the unlink: afterwards there is nothing to measure,
      // and `sizeBytes` on the row is the original's size, not the loop's.
      const onDisk = await storage.size(key).catch(() => null);

      try {
        if (isPartialKey(key)) await videoStorage.removePartial(key);
        else await storage.remove(key);
      } catch (failure) {
        // Logged and stepped over. The row has already gone, so the sweep
        // will find these bytes again tomorrow and have another try.
        console.error(`Home page: could not delete ${describe(file, key, onDisk)}:`, failure);
        continue;
      }

      gone.push(describe(file, key, onDisk));
    }
  }

  if (gone.length > 0) {
    console.log(`Home page: removed ${String(gone.length)} unused file(s) — ${gone.join(", ")}.`);
  }
}

/** What one deleted file is called and how big it was, for the log. */
function describe(file: UnusedFile, key: string, onDisk: number | null): string {
  const what = key === file.posterKey ? `${file.originalName} (still)` : file.originalName;
  const size = onDisk ?? Number(file.sizeBytes);
  return `"${what}" ${inBytes(size)}`;
}

/** A size a person can read, which is the only reason the log exists. */
export function inBytes(size: number): string {
  if (size < 1024) return `${String(size)} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  if (size < 1024 * 1024 * 1024) return `${(size / (1024 * 1024)).toFixed(1)} MB`;
  return `${(size / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

/* -- the sweep ------------------------------------------------------------- */

/**
 * Once a day: whatever the save-time deletion could not reach.
 *
 * Two different kinds of leftover, and they need different questions asked:
 *
 * 1. **A row nothing points at.** Every file orphaned before this code was
 *    written is one of these, and so is every upload the owner started and
 *    then abandoned without saving — a film chosen by mistake, a tab closed.
 * 2. **Bytes with no row at all.** The worker writes a film's loop and its
 *    still into storage and only then updates the asset; a save that removes
 *    that film in between leaves two files that no row has ever named, so
 *    the first question cannot find them. This is also where anything
 *    survives a crash between the two.
 *
 * Both are held back by `UNUSED_MEDIA_TTL_MS`, because for both of them "not
 * pointed at" is the ordinary state of a file that is about to be used.
 */
export async function sweepUnusedHomeMedia(now = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - UNUSED_MEDIA_TTL_MS);

  const removed = (await sweepUnusedAssets(cutoff)) + (await sweepStrayBytes(cutoff));
  return removed;
}

/** Rows nothing points at, and the files under them. */
async function sweepUnusedAssets(cutoff: Date): Promise<number> {
  /*
   * Asked of the database rather than of a list this builds itself: the
   * relation filters are the same question `assetsStillReferenced` asks, in
   * one query, and over a library of thousands that difference matters.
   * `homeFilesNoLongerUsed` still gets the last word below.
   */
  const candidates = await prisma.asset.findMany({
    where: {
      createdAt: { lt: cutoff },
      OR: [
        { storageKey: { startsWith: `${SITE_MEDIA_PREFIX}/` } },
        { videoJob: { kind: { in: HOME_KINDS } } },
      ],
      lessonVideo: { is: null },
      videoUpload: { is: null },
      heroOf: { is: null },
      mentorPhotoOf: { is: null },
      trailerPosterOf: { is: null },
      lessonAttachments: { none: {} },
      showcaseItems: { none: {} },
      clientLogos: { none: {} },
    },
    select: { id: true, status: true, videoJob: { select: { status: true } } },
  });

  /*
   * A film still being prepared is not a leftover.
   *
   * Its job is queued or in ffmpeg's hands, its original is the input that
   * encode is reading, and nothing points at the asset yet because the owner
   * has not saved the page — which is the normal state of a film uploaded
   * two days ago in a tab that is still open. Deleting it would abort the
   * encode and lose the upload. It is left for tomorrow, by which time the
   * worker has either finished with it or given up on it.
   */
  const settled = candidates.filter((asset) => {
    const job = asset.videoJob;
    if (job !== null && LIVE_JOB.includes(job.status)) return false;
    return asset.status !== AssetStatus.UPLOADING;
  });
  if (settled.length === 0) return 0;

  const files = await prisma.$transaction(async (tx) => {
    const unused = await homeFilesNoLongerUsed(
      tx,
      settled.map((asset) => asset.id),
    );
    if (unused.length > 0) {
      await tx.asset.deleteMany({ where: { id: { in: unused.map((file) => file.assetId) } } });
    }
    return unused;
  });

  await forgetHomeFiles(files);
  return files.length;
}

/**
 * Files under `site-media` that no row has ever named.
 *
 * The listing is of one directory and one directory only — the home page's.
 * Nothing else under the storage root is looked at, let alone deleted: a
 * lesson's video, a partial upload and the temporary directory are all
 * somewhere else and all somebody else's to clean up.
 *
 * The age is the file's own mtime rather than a row's `createdAt`, because
 * for these there is no row. Same forty-eight hours, for the same reason:
 * the gap between the bytes landing and the row naming them is measured in
 * seconds, so anything that has been unnamed for two days never will be.
 */
async function sweepStrayBytes(cutoff: Date): Promise<number> {
  const entries = await storage.list(SITE_MEDIA_PREFIX);
  const old = entries.filter((entry) => entry.modifiedAtMs < cutoff.getTime());
  if (old.length === 0) return 0;

  const named = await keysTheDatabaseKnows(old.map((entry) => entry.key));
  const strays = old.filter((entry) => !named.has(entry.key));
  if (strays.length === 0) return 0;

  const gone: string[] = [];
  for (const stray of strays) {
    try {
      await storage.remove(stray.key);
    } catch (failure) {
      console.error(`Home page: could not delete stray file ${stray.key}:`, failure);
      continue;
    }
    gone.push(`${stray.key} ${inBytes(stray.sizeBytes)}`);
  }

  if (gone.length > 0) {
    console.log(
      `Home page: removed ${String(gone.length)} file(s) no row points at — ${gone.join(", ")}.`,
    );
  }
  return gone.length;
}

/**
 * Of these keys, the ones some asset row names — as its file or as its still.
 *
 * In batches, because the list is however many files are in the directory and
 * a `WHERE id IN (...)` of fifty thousand is a query no database enjoys. The
 * poster column has to be asked about separately: a still is a second file
 * under the same prefix and nothing else in the schema records it.
 */
async function keysTheDatabaseKnows(keys: string[]): Promise<Set<string>> {
  const known = new Set<string>();
  const BATCH = 500;

  for (let at = 0; at < keys.length; at += BATCH) {
    const batch = keys.slice(at, at + BATCH);
    const rows = await prisma.asset.findMany({
      where: { OR: [{ storageKey: { in: batch } }, { posterKey: { in: batch } }] },
      select: { storageKey: true, posterKey: true },
    });
    for (const row of rows) {
      known.add(row.storageKey);
      if (row.posterKey !== null) known.add(row.posterKey);
    }
  }

  return known;
}
