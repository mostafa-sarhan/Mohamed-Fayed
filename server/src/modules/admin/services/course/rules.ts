/**
 * The ground every part of the course stands on.
 *
 * Who is acting, the lock that puts changes in an order, and the refusals
 * more than one of the files beside it gives. A refusal only one of them
 * gives — an attachment that is not there, a module that still has lessons —
 * stays in that file, next to the rule it enforces.
 */
/**
 * The course, its modules, its lessons and their files.
 *
 * Three ideas run through this file.
 *
 * **One course.** The site sells one thing. Every route here finds it rather
 * than taking an id, which is one fewer thing a request can get wrong and one
 * fewer thing to check. If there is none, that is a state the owner has to
 * know about, not a 404 to puzzle over.
 *
 * **The course row is the lock.** Anything that moves content — creating,
 * deleting, moving between modules, writing the whole order — takes the same
 * row lock first. Positions are a shared sequence, and two writers deciding
 * independently what "position 3" means is how a list ends up with two
 * number threes and no way to tell which came first.
 *
 * **Order is sent whole, or not at all.** See `reorder`.
 */
import { type PrismaClient } from "@prisma/client";
import { prisma } from "../../../../config/prisma.js";
import { type RequestOrigin } from "../../../../lib/audit.js";
import { AppError } from "../../../../utils/app-error.js";

type Tx = Omit<PrismaClient, "$connect" | "$disconnect" | "$on" | "$transaction" | "$use" | "$extends">;

export type CourseActionContext = {
  actorId: string;
  origin: RequestOrigin;
};

/**
 * There is no course row at all.
 *
 * Its own code rather than a 404, because the two mean different things to
 * the screen: a 404 says "you asked for something that is not there", and
 * this says "the thing every other screen assumes exists has not been made
 * yet". The page can say so and offer the one action that helps.
 */
function noCourse(): AppError {
  return new AppError(404, "NO_COURSE", "There is no course yet.");
}

export function moduleNotFound(): AppError {
  return new AppError(404, "MODULE_NOT_FOUND", "That module is not there.");
}

export function lessonNotFound(): AppError {
  return new AppError(404, "LESSON_NOT_FOUND", "That lesson is not there.");
}

/* -- the lock -------------------------------------------------------------- */

/**
 * Locks the course row for the rest of this transaction.
 *
 * `FOR UPDATE` on one row: every writer of positions queues behind it, so
 * "read the highest position, add one" is safe, and a whole-order write
 * cannot interleave with a create. The lock is held until commit, which for
 * these transactions is milliseconds.
 *
 * Returns the id, so callers that only wanted the course get it from the same
 * statement.
 */
export async function lockCourse(tx: Tx): Promise<string> {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "Course" ORDER BY "createdAt" ASC LIMIT 1 FOR UPDATE
  `;
  const id = rows[0]?.id;
  if (id === undefined) throw noCourse();
  return id;
}

/** The one course, unlocked, for reads. */
export async function theCourse() {
  const course = await prisma.course.findFirst({ orderBy: { createdAt: "asc" } });
  if (!course) throw noCourse();
  return course;
}
