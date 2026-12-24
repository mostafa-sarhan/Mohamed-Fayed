/**
 * A free lesson's film, for somebody who has not bought the course.
 *
 * The whole of this file is one question: **may this film be served to
 * nobody in particular?** It is asked in a single query, and the answer is
 * the same 404 for every way of saying no — a lesson that does not exist, one
 * that is paid for, one that is hidden, one whose course is not published,
 * one still encoding. A visitor cannot tell any of those apart, which is why
 * there is nothing to learn by walking lesson ids.
 *
 * It sits beside `modules/learn/services/film.ts` rather than inside it.
 * That file proves a live enrolment; this one proves the opposite kind of
 * thing — that no proof is needed. Two separate functions, each with its
 * `where` clause written out in full, because the failure that matters here
 * is a condition quietly dropped from a shared query, and a condition cannot
 * be dropped from a clause that is not shared.
 */

import { AssetStatus } from "@prisma/client";
import { prisma } from "../../../config/prisma.js";
import { openVideoKey } from "../../../lib/video-key.js";
import { AppError } from "../../../utils/app-error.js";

export type FreeFilm = {
  prefix: string;
  /** The raw AES key, opened from the sealed one. Never logged, never stored. */
  key: Buffer;
};

/** One refusal for every reason, so none of them is a probe. */
function notHere(): AppError {
  return new AppError(404, "NOT_FOUND", "That lesson is not here.");
}

/**
 * The film behind a free lesson, if it really is one.
 *
 * Four conditions, all in the `where` and all checked on **every** request —
 * playlist, segment, poster and key alike, not once when the page loaded:
 *
 * 1. `isPreview` — the owner marked this lesson free. Turning it off stops
 *    the next segment, mid-play, which is the behaviour the spec asks for.
 * 2. `isPublished` on the lesson, and
 * 3. `isPublished` on its module — a lesson nobody is meant to see is not
 *    made public by also being marked free.
 * 4. `isPublished` on the course — unpublishing takes the whole page down,
 *    free lessons included.
 *
 * Plus the asset being READY, which is checked after: a lesson whose video is
 * still encoding has nothing to serve.
 */
export async function freeFilm(lessonId: string): Promise<FreeFilm> {
  const lesson = await prisma.lesson.findFirst({
    where: {
      id: lessonId,
      isPreview: true,
      isPublished: true,
      module: {
        isPublished: true,
        course: { isPublished: true },
      },
    },
    select: {
      videoAsset: {
        select: { status: true, storageKey: true, videoKeySealed: true },
      },
    },
  });

  const asset = lesson?.videoAsset;
  if (!asset || asset.status !== AssetStatus.READY || asset.videoKeySealed === null) {
    throw notHere();
  }

  return {
    prefix: asset.storageKey,
    key: Buffer.from(openVideoKey(asset.videoKeySealed), "base64"),
  };
}
