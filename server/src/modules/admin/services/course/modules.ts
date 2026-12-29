/**
 * Modules: making them, renaming them, taking them away.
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

import { prisma } from "../../../../config/prisma.js";
import { writeAuditLog } from "../../../../lib/audit.js";
import { AppError } from "../../../../utils/app-error.js";
import { lockCourse, moduleNotFound, theCourse, type CourseActionContext } from "./rules.js";
import { getCourse, type CourseOverview } from "./reading.js";

/**
 * A module still holding lessons.
 *
 * The schema cascades — deleting the module would take its lessons, their
 * files and every student's progress in them with it, quietly. So the check
 * lives inside the transaction that would do the deleting, where nothing can
 * slip in between a count and a delete.
 */
function moduleNotEmpty(lessons: number): AppError {
  return new AppError(
    409,
    "MODULE_NOT_EMPTY",
    "Move or delete its lessons first.",
    { lessons },
  );
}

/* -- modules --------------------------------------------------------------- */

export async function createModule(
  input: { title: string },
  context: CourseActionContext,
): Promise<CourseOverview> {
  const moduleId = await prisma.$transaction(async (tx) => {
    const courseId = await lockCourse(tx);

    // Under the lock, so two modules added at once cannot both claim the same
    // last position.
    const last = await tx.module.findFirst({
      where: { courseId },
      orderBy: { position: "desc" },
      select: { position: true },
    });

    const created = await tx.module.create({
      data: { courseId, title: input.title, position: (last?.position ?? -1) + 1 },
      select: { id: true },
    });

    return created.id;
  });

  await writeAuditLog({
    action: "course.module_created",
    actorId: context.actorId,
    targetType: "Module",
    targetId: moduleId,
    meta: { title: input.title },
    origin: context.origin,
  });

  return getCourse();
}

/**
 * Changes a module's name, the sentence under it, or both.
 *
 * Only the keys that were sent are written. A form that edits the name sends
 * the name; one that edits the sentence sends the sentence. Sending both
 * writes both, and sending neither is refused by the schema — a PATCH that
 * changes nothing is a request that went wrong somewhere earlier.
 */
export async function updateModule(
  moduleId: string,
  /* `| undefined` spelled out, because `exactOptionalPropertyTypes` is on
     and the schema's inferred type carries it. */
  input: { title?: string | undefined; description?: string | null | undefined },
  context: CourseActionContext,
): Promise<CourseOverview> {
  const course = await theCourse();

  const changed = await prisma.module.updateMany({
    where: { id: moduleId, courseId: course.id },
    data: {
      ...(input.title === undefined ? {} : { title: input.title }),
      ...(input.description === undefined ? {} : { description: input.description }),
    },
  });
  if (changed.count === 0) throw moduleNotFound();

  await writeAuditLog({
    /*
     * One action name, whichever field moved.
     *
     * The log says a module was edited and which keys were in the request;
     * splitting it into `renamed` and `described` would mean a reader of the
     * log has to know both names to find the history of one module.
     */
    action: "course.module_edited",
    actorId: context.actorId,
    targetType: "Module",
    targetId: moduleId,
    meta: {
      ...(input.title === undefined ? {} : { title: input.title }),
      ...(input.description === undefined ? {} : { hasDescription: input.description !== null }),
    },
    origin: context.origin,
  });

  return getCourse();
}

/**
 * Deletes an empty module, and closes the gap it leaves.
 *
 * The emptiness check is inside the transaction and after the lock, for a
 * reason worth spelling out: `Module -> Lesson` cascades, so without it,
 * deleting a module takes its lessons, their files and every student's
 * progress with it, and the owner's only warning would have been a row count
 * read a moment earlier in another statement.
 */
export async function deleteModule(
  moduleId: string,
  context: CourseActionContext,
): Promise<CourseOverview> {
  await prisma.$transaction(async (tx) => {
    const courseId = await lockCourse(tx);

    const found = await tx.module.findFirst({
      where: { id: moduleId, courseId },
      select: { id: true, position: true, _count: { select: { lessons: true } } },
    });
    if (!found) throw moduleNotFound();
    if (found._count.lessons > 0) throw moduleNotEmpty(found._count.lessons);

    await tx.module.delete({ where: { id: found.id } });

    // Close the gap, so positions stay 0..n-1 and the numbers the owner sees
    // are the numbers stored.
    await tx.module.updateMany({
      where: { courseId, position: { gt: found.position } },
      data: { position: { decrement: 1 } },
    });
  });

  await writeAuditLog({
    action: "course.module_deleted",
    actorId: context.actorId,
    targetType: "Module",
    targetId: moduleId,
    origin: context.origin,
  });

  return getCourse();
}
