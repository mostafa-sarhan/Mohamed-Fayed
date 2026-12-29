/**
 * Serving the home page's pictures and films to anybody at all.
 *
 * This is the only route on the server that hands a file to somebody who is
 * not signed in, so it is the one worth being most careful about. The rule is
 * narrow and stated once: **an asset is served here only if a visible row on
 * the home page points at it.** Not "if it is an image", not "if it is not a
 * lesson" — if the home page uses it.
 *
 * That is deliberately the opposite of a deny-list. A rule of the form "serve
 * anything except lesson videos" has to be right about every kind of file
 * that will ever exist; this one has to be right about four tables that are
 * all on this page. When somebody adds a new kind of private file next year,
 * this route refuses it without being touched.
 */

import type { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { AssetStatus, type Prisma, VideoJobKind } from "@prisma/client";
import type { Response } from "express";
import { prisma } from "../../../config/prisma.js";
import { storage } from "../../../lib/storage/storage.js";
import { isSiteMediaKey } from "./site-media.js";
import { AppError } from "../../../utils/app-error.js";

/**
 * What this route will serve. Nothing outside this list has a type here.
 *
 * Checked against the asset's own `mimeType`, not against its storage key:
 * keys in this project are a prefix and 32 random characters, with no
 * extension, because the randomness is what makes one unguessable.
 *
 * An allow-list rather than a deny-list, and an exact match rather than a
 * `startsWith("image/")`: `image/svg+xml` is a document that can run script,
 * and it is left off deliberately. A logo is a PNG; the owner who truly has
 * only an SVG can be given a line of code, not a hole in the one route that
 * answers to the open internet.
 */
const PUBLIC_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
  "video/mp4",
  "video/webm",
]);

/**
 * Every asset the home page currently shows.
 *
 * One query per place an asset can be referenced, and the answer is a set of
 * ids. Built fresh on each request rather than cached: the owner saves the
 * page and expects the new picture immediately, and the alternative is a
 * cache that serves a file the page no longer uses — which is exactly the
 * hole this function exists to close.
 *
 * Invisible rows are included on purpose. The owner hides a film to take it
 * off the page, not to make it secret, and the editor's own preview has to
 * be able to show a hidden row while deciding whether to bring it back.
 */
export async function assetsOnTheHomePage(
  tx: Prisma.TransactionClient = prisma,
): Promise<Set<string>> {
  /*
   * A transaction client is accepted so a save can ask this twice — once
   * before it writes and once after — and get two pictures of the same
   * database rather than two requests that raced each other. On its own it
   * is the ordinary client and this is the request-time check it always was.
   *
   * Sequential rather than `Promise.all` when a transaction is given:
   * Prisma's interactive transactions are one connection, and three queries
   * started at once on one connection are three queries queued anyway.
   */
  const home = await tx.homeContent.findUnique({
    where: { id: "home" },
    select: { heroMediaAssetId: true, mentorPhotoAssetId: true, trailerPosterAssetId: true },
  });
  const films = await tx.showcaseItem.findMany({ select: { assetId: true } });
  const logos = await tx.clientLogo.findMany({ select: { assetId: true } });

  const ids = new Set<string>();
  for (const id of [
    home?.heroMediaAssetId,
    home?.mentorPhotoAssetId,
    home?.trailerPosterAssetId,
  ]) {
    if (id !== null && id !== undefined) ids.add(id);
  }
  // A row of one of the site's own starting files has no upload to serve.
  for (const row of [...films, ...logos]) if (row.assetId !== null) ids.add(row.assetId);

  return ids;
}

/**
 * The same file, for the owner, before the page points at it.
 *
 * The public route asks "does a row on the home page point at this?", which
 * is the right question for a visitor and the wrong one for the editor: a
 * file uploaded a second ago has no row yet, and will not until the page is
 * saved. Without this the editor's preview would show a broken picture for
 * every change the owner has not yet committed to the public site.
 *
 * It asks a different question, and a narrow one: **is this one of the home
 * page's own files?** — the `site-media` prefix, minted by the server and
 * never sent by a browser. So it cannot serve a lesson's video either, and
 * it is behind `requireAdmin` besides. Never cached: the owner may replace
 * a picture and must see the new one.
 */
export async function serveMediaToOwner(
  assetId: string,
  res: Response,
  range?: string,
): Promise<void> {
  const asset = await prisma.asset.findUnique({
    where: { id: assetId },
    select: { storageKey: true, mimeType: true },
  });

  if (asset === null || !isSiteMediaKey(asset.storageKey)) {
    throw new AppError(404, "NOT_FOUND", "No such picture.");
  }

  await sendFile(asset, res, range, "no-store");
}

/**
 * How a film the owner has just sent is getting on.
 *
 * Asked every couple of seconds while the editor is open, so the bar moves
 * and the film takes its place on its own once it is ready. Answers only for
 * the home page's own films, as `serveMediaToOwner` does.
 */
export async function filmProgress(assetId: string): Promise<{
  status: AssetStatus;
  /** 0 to 100. */
  percent: number;
  /** Whether there is a still to show. */
  hasPoster: boolean;
}> {
  const asset = await prisma.asset.findUnique({
    where: { id: assetId },
    select: {
      status: true,
      posterKey: true,
      videoJob: { select: { kind: true, progress: true } },
    },
  });

  const kind = asset?.videoJob?.kind;
  if (asset == null || (kind !== VideoJobKind.HOME_FILM && kind !== VideoJobKind.HOME_TRAILER)) {
    throw new AppError(404, "NOT_FOUND", "No such film.");
  }

  return {
    status: asset.status,
    percent: asset.status === AssetStatus.READY ? 100 : (asset.videoJob?.progress ?? 0),
    hasPoster: asset.posterKey !== null,
  };
}

/** A film's still, for the owner, before the page points at the film. */
export async function servePosterToOwner(assetId: string, res: Response): Promise<void> {
  const asset = await prisma.asset.findUnique({
    where: { id: assetId },
    select: { posterKey: true },
  });
  if (asset?.posterKey == null || !isSiteMediaKey(asset.posterKey)) {
    throw new AppError(404, "NOT_FOUND", "No such picture.");
  }
  await sendFile({ storageKey: asset.posterKey, mimeType: "image/jpeg" }, res, undefined, "no-store");
}

/**
 * The still that belongs to a film.
 *
 * Needed because `storageKey` is the film and `posterKey` is the picture
 * beside it: without this route the only public URL an asset has is its
 * film's, and asking for its poster would hand a browser an MP4 labelled
 * `image/jpeg`. Same gate as the film — if the home page does not point at
 * the asset, neither the film nor its still exists here.
 */
export async function servePublicPoster(assetId: string, res: Response): Promise<void> {
  const allowed = await assetsOnTheHomePage();
  if (!allowed.has(assetId)) throw new AppError(404, "NOT_FOUND", "No such picture.");

  const asset = await prisma.asset.findUnique({
    where: { id: assetId },
    select: { posterKey: true },
  });
  if (asset?.posterKey == null) throw new AppError(404, "NOT_FOUND", "No such picture.");

  const size = await storage.size(asset.posterKey);
  if (size === null) throw new AppError(404, "NOT_FOUND", "No such picture.");

  // A poster is always a JPEG: this server is the only thing that ever
  // makes one, in `home-film.ts`, and it writes `poster.jpg`.
  res.setHeader("Content-Type", "image/jpeg");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
  res.setHeader("Content-Length", String(size));
  await deliver(storage.read(asset.posterKey), res);
}

/**
 * Serve one of them, with byte ranges.
 *
 * Ranges because a film without them cannot be scrubbed and, on Safari,
 * often will not play at all: the browser asks for the first two bytes to
 * learn the length, and a server that answers 200 with the whole file is told
 * it does not support seeking.
 *
 * Cached hard and for a long time, which is safe only because the URL carries
 * the asset's id: a new picture is a new id and therefore a new URL, so
 * nothing has to be invalidated and nothing can go stale.
 */
export async function servePublicAsset(
  assetId: string,
  res: Response,
  range?: string,
): Promise<void> {
  const allowed = await assetsOnTheHomePage();

  /*
   * The check, and the only one.
   *
   * Note what is NOT consulted: the asset's `kind`, its mime type, who
   * uploaded it, or where its key sits. A lesson's video is refused here not
   * because it is recognised as a lesson video but because nothing on the
   * home page points at it — and a new kind of private file needs no change
   * here at all.
   *
   * That makes the home page's rows the edge of the paywall: anything they
   * point at is public. Keeping a lesson's video from ever becoming one of
   * those rows is `site-media.ts`'s job, enforced where the page is saved.
   */
  if (!allowed.has(assetId)) {
    throw new AppError(404, "NOT_FOUND", "No such picture.");
  }

  const asset = await prisma.asset.findUnique({
    where: { id: assetId },
    select: { storageKey: true, mimeType: true, status: true },
  });
  // Not until it is prepared: before that the file is the owner's original.
  if (asset === null || asset.status !== AssetStatus.READY) throw new AppError(404, "NOT_FOUND", "No such picture.");

  // A year, immutable: the id in the URL changes when the file does.
  await sendFile(asset, res, range, "public, max-age=31536000, immutable");
}

/**
 * The bytes, with ranges, once somebody has decided this file may be sent.
 *
 * Shared by the public route and the owner's preview, which differ only in
 * **who may ask** and in how long the answer may be kept. Keeping the
 * sending in one place is what stops the two drifting — a range bug fixed
 * on one and not the other would be a film that plays for a visitor and not
 * for the owner, or the other way round.
 */
async function sendFile(
  asset: { storageKey: string; mimeType: string },
  res: Response,
  range: string | undefined,
  cacheControl: string,
): Promise<void> {
  // A row pointing at something that is not a picture or a film is a
  // mistake somewhere else; this is not the place to improvise a content
  // type for it.
  const type = asset.mimeType.split(";")[0]?.trim().toLowerCase() ?? "";
  if (!PUBLIC_TYPES.has(type)) {
    throw new AppError(404, "NOT_FOUND", "No such picture.");
  }

  const size = await storage.size(asset.storageKey);
  if (size === null) throw new AppError(404, "NOT_FOUND", "No such picture.");

  res.setHeader("Content-Type", type);
  res.setHeader("Accept-Ranges", "bytes");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", cacheControl);

  const asked = parseRange(range, size);

  if (asked === null) {
    res.setHeader("Content-Length", String(size));
    await deliver(storage.read(asset.storageKey), res);
    return;
  }

  if (asked === "unsatisfiable") {
    res.status(416);
    res.setHeader("Content-Range", `bytes */${String(size)}`);
    res.end();
    return;
  }

  res.status(206);
  res.setHeader(
    "Content-Range",
    `bytes ${String(asked.start)}-${String(asked.end)}/${String(size)}`,
  );
  res.setHeader("Content-Length", String(asked.end - asked.start + 1));
  await deliver(storage.readRange(asset.storageKey, asked.start, asked.end), res);
}

/**
 * A browser that leaves part-way through is not a fault.
 *
 * It is how films are watched: the page plays them by itself, and a visitor
 * who scrolls past, seeks or closes the tab hangs up on the rest. Anything
 * else that goes wrong still does.
 */
async function deliver(file: Readable, res: Response): Promise<void> {
  try {
    await pipeline(file, res);
  } catch (failure) {
    if ((failure as NodeJS.ErrnoException).code !== "ERR_STREAM_PREMATURE_CLOSE") throw failure;
  }
}

/**
 * One `bytes=` range, or nothing.
 *
 * Only the single-range form, which is what every browser sends for media.
 * A multi-range request is answered with the whole file rather than with a
 * multipart body: it is correct, it is simpler, and nothing asks for it.
 */
export function parseRange(
  header: string | undefined,
  size: number,
): { start: number; end: number } | "unsatisfiable" | null {
  if (header === undefined || !header.startsWith("bytes=")) return null;

  const spec = header.slice("bytes=".length);
  if (spec.includes(",")) return null;

  const [fromText, toText] = spec.split("-");
  const hasFrom = fromText !== undefined && fromText !== "";
  const hasTo = toText !== undefined && toText !== "";

  if (!hasFrom && !hasTo) return null;

  // "bytes=-500" — the last 500 bytes.
  if (!hasFrom) {
    const wanted = Number(toText);
    if (!Number.isInteger(wanted) || wanted <= 0) return "unsatisfiable";
    const start = Math.max(0, size - wanted);
    return { start, end: size - 1 };
  }

  const start = Number(fromText);
  if (!Number.isInteger(start) || start < 0) return "unsatisfiable";
  if (start >= size) return "unsatisfiable";

  const end = hasTo ? Number(toText) : size - 1;
  if (!Number.isInteger(end) || end < start) return "unsatisfiable";

  return { start, end: Math.min(end, size - 1) };
}
