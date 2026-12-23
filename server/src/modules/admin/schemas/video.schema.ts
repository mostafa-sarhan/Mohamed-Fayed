import { z } from "zod";
import { isVideoExtension } from "../../../lib/video/video-tools.js";

/**
 * What the video routes accept.
 *
 * Strict, like the rest of the course schemas: unknown keys are a bug in the
 * caller, not something to ignore quietly, and a number that arrives as a
 * string is a number that will compare wrong somewhere later.
 */

export const lessonIdParam = z.object({ lessonId: z.string().trim().min(1).max(64) });

/**
 * Starting an upload.
 *
 * The file's size and modified time come from the browser and are not
 * trusted for anything that matters — the bytes are counted as they arrive,
 * and the size here only decides whether to refuse before accepting any. The
 * modified time is for recognising the same file after a page reload.
 */
export const startUploadSchema = z
  .object({
    fileName: z
      .string()
      .trim()
      .min(1)
      .max(255)
      .refine((value) => !value.includes("\u0000"), "That name contains a character that is not allowed.")
      .refine(
        (value) => isVideoExtension(value.split(".").pop()?.toLowerCase() ?? ""),
        "That is not a kind of video this site can prepare.",
      ),
    sizeBytes: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
    lastModifiedMs: z.number().int().nonnegative().optional(),
  })
  .strict();

export type StartUploadInput = z.infer<typeof startUploadSchema>;

export type LessonIdParams = z.infer<typeof lessonIdParam>;
