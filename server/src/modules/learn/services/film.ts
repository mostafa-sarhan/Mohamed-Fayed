/**
 * The student's right to a lesson's film, and the file behind it.
 *
 * Deliberately separate from the owner's `playableVideo`, which proves only
 * that a video is ready. This one proves the same thing *and* that this
 * student may have it, in a single query, on every single request — playlist,
 * segment, poster and key alike. See `visibleLesson`.
 */

import { AssetStatus } from "@prisma/client";
import { prisma } from "../../../config/prisma.js";
import { openVideoKey } from "../../../lib/video-key.js";
import { AppError } from "../../../utils/app-error.js";

export type StudentFilm = {
  prefix: string;
  /** The raw AES key, opened from the sealed one. Never logged, never stored. */
  key: Buffer;
  variants: string[];
};

function notHere(): AppError {
  return new AppError(404, "NOT_FOUND", "That lesson is not here.");
}

/**
 * The film, if this student may watch it.
 *
 * The enrolment is part of the `where`, not a check after the fact. That
 * matters more than it looks: a check written afterwards is a check somebody
 * can reorder, and the failure mode is silent — the bytes are already being
 * streamed by the time anybody notices. Here, a student without a live
 * enrolment simply does not match, and there is no row to serve.
 */
export async function studentFilm(userId: string, lessonId: string): Promise<StudentFilm> {
  const lesson = await prisma.lesson.findFirst({
    where: {
      id: lessonId,
      isPublished: true,
      module: {
        isPublished: true,
        course: { enrollments: { some: { userId, revokedAt: null } } },
      },
    },
    select: {
      videoAsset: {
        select: { status: true, storageKey: true, videoKeySealed: true, variants: true },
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
    variants: asset.variants,
  };
}

/**
 * A file offered with a lesson, if this student may have it.
 *
 * Same shape of proof as the film, for the same reason: a downloadable
 * workbook behind a lesson somebody has not bought is as much a leak as the
 * lesson itself, and the route that serves it must not be the one place that
 * forgot.
 */
export async function studentLessonFile(userId: string, fileId: string) {
  const file = await prisma.lessonAttachment.findFirst({
    where: {
      id: fileId,
      lesson: {
        isPublished: true,
        videoAsset: { status: AssetStatus.READY },
        module: {
          isPublished: true,
          course: { enrollments: { some: { userId, revokedAt: null } } },
        },
      },
    },
    select: {
      title: true,
      asset: { select: { storageKey: true, mimeType: true, originalName: true, sizeBytes: true } },
    },
  });
  if (!file) throw new AppError(404, "NOT_FOUND", "That file is not here.");
  return file;
}
