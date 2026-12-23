/**
 * The ground every part of lesson video stands on.
 *
 * Only what more than one of the files beside it needs: what a caller hands
 * in, and the two refusals any of them can give. Everything used by one file
 * — the chunk size, the disk factor, the refusals that belong to uploading —
 * stays in that file, where it can be read next to the rule it enforces.
 */

import { type RequestOrigin } from "../../../../lib/audit.js";
import { VIDEO_CONTAINERS } from "../../../../lib/video/video-tools.js";
import { AppError } from "../../../../utils/app-error.js";

export type VideoActionContext = {
  actorId: string;
  origin: RequestOrigin;
};

export function lessonNotFound(): AppError {
  return new AppError(404, "LESSON_NOT_FOUND", "That lesson is not here.");
}

export function noVideo(): AppError {
  return new AppError(404, "NO_VIDEO", "This lesson has no video.");
}

export function videoTypeRefused(): AppError {
  return new AppError(
    415,
    "VIDEO_TYPE_REFUSED",
    `That is not a kind of video this site can prepare. Allowed: ${Object.keys(VIDEO_CONTAINERS).join(", ")}.`,
  );
}
