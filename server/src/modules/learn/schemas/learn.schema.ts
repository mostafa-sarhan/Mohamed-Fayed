import { z } from "zod";

/**
 * A cuid, loosely. The point is not to validate Prisma's format — it is to
 * refuse anything long, strange or path-shaped before it reaches a query, so
 * the only ids that get as far as the database look like ids.
 */
const id = z.string().min(1).max(64).regex(/^[a-z0-9]+$/i);

export const lessonIdParam = z.strictObject({ lessonId: id });
export type LessonIdParams = z.infer<typeof lessonIdParam>;

export const fileIdParam = z.strictObject({ fileId: id });
export type FileIdParams = z.infer<typeof fileIdParam>;

/**
 * Where the student has got to.
 *
 * Whole seconds. A player reports fractions, and the client rounds before
 * sending — but the server does not take its word for the shape either,
 * because a position of 1e308 or of NaN is a position that breaks arithmetic
 * downstream rather than one that stores badly.
 *
 * The ceiling is a sanity bound, not the lesson's length: the length is
 * checked against the lesson itself, which this schema cannot see. A hundred
 * hours is longer than any lesson will ever be and short enough to be
 * obviously wrong.
 */
export const savePositionSchema = z.strictObject({
  positionSec: z.number().int().min(0).max(360_000),
});
export type SavePositionInput = z.infer<typeof savePositionSchema>;

export const setCompletedSchema = z.strictObject({ completed: z.boolean() });
export type SetCompletedInput = z.infer<typeof setCompletedSchema>;
