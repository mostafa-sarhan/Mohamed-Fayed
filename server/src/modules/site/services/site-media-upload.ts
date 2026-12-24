/**
 * Taking one file for the home page.
 *
 * Two shapes behind one route, decided by the slot:
 *
 * - **A picture** (photo, logo, poster) is finished the moment it is on the
 *   disk. It is written straight into `site-media` storage and the asset is
 *   READY, because there is nothing to do to a PNG.
 * - **A film** (film, trailer) is not. The bytes are kept aside, the asset
 *   is PROCESSING, and a job goes on the queue for the worker to turn it
 *   into the small MP4 the page actually serves. The editor polls and shows
 *   a bar; saving the rest of the page is not blocked by it.
 *
 * What is refused, and where. The **extension** says what the file claims to
 * be and is checked before a byte is read. The **first bytes** say what it
 * is and are checked on the way past, so the two must agree — a `.html`
 * renamed to `.png` is refused by the signature, and a `.svg` is refused by
 * not being on the list at all. SVG is absent on purpose: it is a document
 * that can carry script, and this is the one route whose output is served
 * to the open internet.
 */

import { AssetKind, AssetStatus, VideoJobKind } from "@prisma/client";
import type { Readable } from "node:stream";
import { prisma } from "../../../config/prisma.js";
import { ALLOWED_TYPES, type AllowedType } from "../../../lib/storage/file-types.js";
import { FileTooLarge, storage } from "../../../lib/storage/storage.js";
import {
  checkingSignature,
  cleanFileName,
  fileNameMissing,
  fileTooLarge,
  fileTypeRefused,
} from "../../../lib/storage/upload.js";
import { videoStorage } from "../../../lib/video/video-storage.js";
import { isVideoExtension } from "../../../lib/video/video-tools.js";
import { videoToolsState } from "../../../lib/video/video-tools.js";
import { AppError } from "../../../utils/app-error.js";
import { extensionOf } from "../../../lib/storage/file-types.js";
import { wake } from "../../video/worker.js";
import { SITE_MEDIA_PREFIX, type MediaSlot } from "./site-media.js";

/** Which slots hold a film, and which hold a still. */
const FILM_SLOTS = new Set<MediaSlot>(["film", "trailer"]);

/**
 * What a picture for the home page may be.
 *
 * Narrower than the lesson-attachment list on purpose: that list is about
 * what a student may download, this one about what a browser will be asked
 * to draw on the front page. PNG, JPEG and WebP, and nothing else.
 */
const PICTURE_EXTENSIONS = new Set(["png", "jpg", "jpeg", "webp"]);

/**
 * How big a picture may be.
 *
 * Ten megabytes is already a very large photograph and an absurd logo. The
 * limit is here rather than borrowed from the lesson files' 200 MB because
 * these are drawn on a page that has to load on a phone.
 */
export const MAX_PICTURE_BYTES = 10 * 1024 * 1024;

/** How big a film may arrive. The encode makes it far smaller. */
export const MAX_FILM_BYTES = 2 * 1024 * 1024 * 1024;

export type UploadedMedia = {
  assetId: string;
  /** READY for a picture; PROCESSING for a film still being prepared. */
  status: AssetStatus;
  /** Where the page can fetch it, or null while a film is being prepared. */
  src: string | null;
};

/**
 * Decides, from the headers alone, what this upload is and whether to read it.
 *
 * Called before a single byte is accepted. A film and a picture are told
 * apart by the slot, not by the file: an owner who picks a PNG for the film
 * slot is making a mistake worth a sentence, not an upload worth storing.
 */
export type IncomingMedia =
  | { isFilm: true; name: string; extension: string }
  | { isFilm: false; name: string; extension: string; type: AllowedType };

export function describeMedia(
  slot: MediaSlot,
  headers: { name: string | undefined; contentLength: number | undefined },
): IncomingMedia {
  const name = cleanFileName(headers.name ?? "");
  if (name.length === 0) throw fileNameMissing();

  const extension = extensionOf(name);

  if (FILM_SLOTS.has(slot)) {
    if (!isVideoExtension(extension)) {
      throw new AppError(
        415,
        "FILE_TYPE_REFUSED",
        "Choose a video: MP4, MOV, M4V, WebM or MKV.",
      );
    }
    if (headers.contentLength !== undefined && headers.contentLength > MAX_FILM_BYTES) {
      throw fileTooLarge();
    }
    return { isFilm: true, name, extension };
  }

  if (!PICTURE_EXTENSIONS.has(extension)) {
    throw new AppError(415, "FILE_TYPE_REFUSED", "Choose a picture: PNG, JPEG or WebP.");
  }

  // `jpeg` and `jpg` are the same format under two names; the table knows it
  // as `jpg`, which is also what the signature is listed against.
  const looked = extension === "jpeg" ? "jpg" : extension;
  const type = ALLOWED_TYPES.find((row) => row.extension === looked);
  if (type === undefined) throw fileTypeRefused();

  if (headers.contentLength !== undefined && headers.contentLength > MAX_PICTURE_BYTES) {
    throw fileTooLarge();
  }

  return { isFilm: false, name, extension, type };
}

/** A picture: written, and finished. */
export async function takePicture(
  body: Readable,
  file: { name: string; type: AllowedType },
  byUserId: string,
): Promise<UploadedMedia> {
  let stored;
  try {
    stored = await storage.write(checkingSignature(body, file.type), {
      prefix: SITE_MEDIA_PREFIX,
      maxBytes: MAX_PICTURE_BYTES,
    });
  } catch (failure) {
    if (failure instanceof FileTooLarge) throw fileTooLarge();
    throw failure;
  }

  try {
    const asset = await prisma.asset.create({
      data: {
        kind: AssetKind.IMAGE,
        storageKey: stored.key,
        originalName: file.name,
        mimeType: file.type.mimeType,
        sizeBytes: BigInt(stored.sizeBytes),
        status: AssetStatus.READY,
        uploadedById: byUserId,
      },
      select: { id: true },
    });

    return {
      assetId: asset.id,
      status: AssetStatus.READY,
      src: `/api/site/media/${asset.id}`,
    };
  } catch (failure) {
    // The bytes landed but the row did not. Nothing points at them and
    // nothing ever will, so they go now rather than waiting for a sweep.
    await storage.remove(stored.key).catch(() => undefined);
    throw failure;
  }
}

/** A film: kept aside, and queued. The worker makes what the page serves. */
export async function takeFilm(
  body: Readable,
  file: { name: string; extension: string },
  slot: MediaSlot,
  byUserId: string,
): Promise<UploadedMedia> {
  /*
   * No ffmpeg, no upload.
   *
   * Refused at the door rather than accepted and queued, because a film
   * that can never be encoded is a progress bar that never moves and an
   * owner who waits for it. The lesson side answers the same way.
   */
  if (!videoToolsState().available) {
    throw new AppError(
      503,
      "VIDEO_TOOLS_MISSING",
      "Films cannot be prepared on this server yet.",
    );
  }

  const partial = videoStorage.newPartialKey();
  let sizeBytes: number;
  try {
    // One chunk at offset zero: this route takes the whole film in one
    // request. The lesson side's resumable machine exists because a lesson
    // video is gigabytes over a hotel connection; a home loop is not.
    sizeBytes = await videoStorage.writeChunkAt(partial, 0, body);
    if (sizeBytes > MAX_FILM_BYTES) throw new FileTooLarge(MAX_FILM_BYTES);
  } catch (failure) {
    await videoStorage.removePartial(partial).catch(() => undefined);
    if (failure instanceof FileTooLarge) throw fileTooLarge();
    throw failure;
  }

  try {
    const asset = await prisma.$transaction(async (tx) => {
      const created = await tx.asset.create({
        data: {
          kind: AssetKind.VIDEO,
          storageKey: partial,
          originalName: file.name,
          mimeType: "video/mp4",
          sizeBytes: BigInt(sizeBytes),
          status: AssetStatus.PROCESSING,
          uploadedById: byUserId,
        },
        select: { id: true },
      });

      await tx.videoJob.create({
        data: {
          assetId: created.id,
          kind: slot === "trailer" ? VideoJobKind.HOME_TRAILER : VideoJobKind.HOME_FILM,
        },
      });

      return created;
    });

    // Told after the rows are committed, never before: a worker woken early
    // looks for a job that is not there yet and goes back to sleep.
    wake();

    return { assetId: asset.id, status: AssetStatus.PROCESSING, src: null };
  } catch (failure) {
    await videoStorage.removePartial(partial).catch(() => undefined);
    throw failure;
  }
}
