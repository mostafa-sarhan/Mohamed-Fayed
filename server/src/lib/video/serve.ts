/**
 * Serving a published video: the playlist, the segments, the poster and the
 * key.
 *
 * Here, in `lib/video`, because two routers now answer these four questions —
 * the owner's preview under `/api/admin`, and the student's player under
 * `/api/learn` — and they must answer them *identically*. Not nearly: the
 * same whitelist on a member's name, the same refusal for anything that is
 * not part of the video, the same `no-store` on the key.
 *
 * The two routers differ in exactly one way, and it is the only way that
 * matters: **who is allowed to ask**. The owner's routes prove the caller is
 * the owner; the student's prove a live enrolment, on every request. Neither
 * proof is in this file, and that is deliberate — a guard living next to the
 * thing it guards is a guard somebody can forget to call. Each router applies
 * its own, and what is shared is only what happens after it has passed.
 */

import { pipeline } from "node:stream/promises";
import type { Response } from "express";
import { AppError } from "../../utils/app-error.js";
import { isSafeMemberName, videoStorage } from "./video-storage.js";

/**
 * What a published video may contain, and nothing else.
 *
 * An allow-list rather than a sniff: the only things inside a published video
 * are playlists, segments and a poster, so anything with another extension is
 * a request for something that has no business being served — including, in
 * the worst case, the `.key` file that briefly exists on disk during an
 * encode.
 */
const MEDIA_TYPES: Record<string, string> = {
  ".m3u8": "application/vnd.apple.mpegurl",
  ".ts": "video/mp2t",
  ".jpg": "image/jpeg",
};

/**
 * One answer for "no such name" and for "you may not have that".
 *
 * The same 404 either way, so nobody can map out what a video is made of by
 * watching which refusals differ from which.
 */
export function notPartOfTheVideo(): AppError {
  return new AppError(404, "NOT_FOUND", "That is not part of this video.");
}

/**
 * Cacheable by the browser that asked, and by nothing in between.
 *
 * `private` is the operative word: these bytes were served because *this*
 * caller proved they were allowed them, and a shared proxy holding a copy
 * would hand it to the next person through. Ten minutes is long enough that
 * seeking around a lesson does not refetch the same segments and short
 * enough that access taken away stops working while somebody is still
 * watching.
 *
 * These are the headers the owner's preview has always sent, unchanged. The
 * student's player now sends the same ones, which is the point of this file.
 */
function privatelyCacheable(res: Response): void {
  res.setHeader("Cache-Control", "private, max-age=600");
  res.setHeader("X-Content-Type-Options", "nosniff");
}

/**
 * A playlist, a segment or any other member of a published video.
 *
 * `name` arrives from the URL and is therefore hostile. Three checks have to
 * fail together before anything outside the video could be read: the
 * character whitelist, which admits no ".."; the extension, which has to be
 * one of the three above; and storage itself, which refuses a path resolving
 * outside its root.
 */
export async function serveMember(res: Response, prefix: string, name: string): Promise<void> {
  if (!isSafeMemberName(name)) throw notPartOfTheVideo();

  const extension = name.slice(name.lastIndexOf("."));
  const contentType = MEDIA_TYPES[extension];
  if (contentType === undefined) throw notPartOfTheVideo();

  const size = await videoStorage.sizeUnder(prefix, name);
  if (size === null) throw notPartOfTheVideo();

  privatelyCacheable(res);
  res.setHeader("Content-Type", contentType);
  res.setHeader("Content-Length", String(size));

  await pipeline(videoStorage.readUnder(prefix, name), res);
}

/** The frame taken from the video, under the same prefix as the rest of it. */
export async function servePoster(res: Response, prefix: string): Promise<void> {
  const size = await videoStorage.sizeUnder(prefix, "poster.jpg");
  if (size === null) throw notPartOfTheVideo();

  privatelyCacheable(res);
  res.setHeader("Content-Type", "image/jpeg");
  res.setHeader("Content-Length", String(size));

  await pipeline(videoStorage.readUnder(prefix, "poster.jpg"), res);
}

/**
 * The sixteen bytes that decrypt the segments.
 *
 * **The one response in this application that must not be cached by
 * anything.** It is the whole secret: a copy sitting in a browser's disk
 * cache outlives the session that was allowed to have it, and a copy in a
 * proxy outlives the person. `no-store` says so to every cache there is, and
 * `private` says it again to the ones that read only half the header.
 *
 * It is also never logged — not the bytes, not their length, not the fact
 * that it was asked for beyond the ordinary access log line, which carries no
 * body.
 */
export function serveKey(res: Response, key: Buffer): void {
  res.setHeader("Cache-Control", "no-store, private");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Content-Type", "application/octet-stream");
  res.setHeader("Content-Length", String(key.length));
  res.end(key);
}

/**
 * Reads the wildcard a router captured, however Express handed it over.
 *
 * Express 5's named wildcard gives the path's pieces as an array; a single
 * piece arrives as a string. Rejoining here rather than in each controller
 * means both routers see the same string and `isSafeMemberName` above gets
 * the same input in both.
 */
export function wildcardName(params: unknown): string {
  const raw = (params as { name?: string | string[] }).name;
  return Array.isArray(raw) ? raw.join("/") : (raw ?? "");
}
