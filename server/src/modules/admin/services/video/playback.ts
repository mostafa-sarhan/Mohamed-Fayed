/**
 * The lesson's ready video, for the guarded playback routes.
 */

import { AssetStatus } from "@prisma/client";
import { prisma } from "../../../../config/prisma.js";
import { openVideoKey } from "../../../../lib/video-key.js";
import { lessonNotFound, noVideo } from "./rules.js";

/* -- playback -------------------------------------------------------------- */

export type PlayableVideo = {
  prefix: string;
  /** The raw AES key, opened from the sealed one. Never logged, never stored. */
  key: Buffer;
};

/**
 * The lesson's ready video, for the guarded playback routes.
 *
 * Returns the prefix and the key together because the three playback
 * endpoints — playlist, segment, key — all need to prove the same thing
 * first: that this lesson has a ready video and the caller may see it.
 */
export async function playableVideo(lessonId: string): Promise<PlayableVideo> {
  const lesson = await prisma.lesson.findUnique({
    where: { id: lessonId },
    select: {
      videoAsset: { select: { status: true, storageKey: true, videoKeySealed: true } },
    },
  });
  if (!lesson) throw lessonNotFound();

  const asset = lesson.videoAsset;
  if (!asset || asset.status !== AssetStatus.READY || asset.videoKeySealed === null) {
    throw noVideo();
  }

  return {
    prefix: asset.storageKey,
    key: Buffer.from(openVideoKey(asset.videoKeySealed), "base64"),
  };
}
