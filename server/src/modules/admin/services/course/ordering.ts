/**
 * Arranging modules and lessons.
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
import { lockCourse, type CourseActionContext } from "./rules.js";
import { getCourse, type CourseOverview } from "./reading.js";

/**
 * The order that arrived does not describe the course that exists.
 *
 * One answer for every way that can happen — a lesson added in another tab, a
 * module deleted, an id repeated, an id from somewhere else entirely —
 * because they all need the same thing from the page: fetch the list again.
 * Nothing is written.
 */
function courseChanged(): AppError {
  return new AppError(
    409,
    "COURSE_CHANGED",
    "The course changed while you were arranging it. Reloading the latest order.",
  );
}

/* -- the order ------------------------------------------------------------- */

/**
 * Writes the whole order.
 *
 * The request carries every module id with its lesson ids, in the order they
 * should end up. Under the lock, that shape is compared against what actually
 * exists — not "does each id exist", but "are these exactly the ids there
 * are, each once". Anything else and nothing is written.
 *
 * That is what makes this safe against the cases that break a patch-shaped
 * endpoint. A lesson added in another tab means the incoming list is short:
 * caught. A module deleted means it is long: caught. A drag that fired twice
 * means an id appears twice: caught. An id from another course: caught. In
 * every case the page is told to fetch the list again, because its picture of
 * the course is out of date and writing from an out-of-date picture is how
 * somebody's lesson silently moves.
 */
export async function reorder(
  input: { modules: { id: string; lessonIds: string[] }[] },
  context: CourseActionContext,
): Promise<CourseOverview> {
  await prisma.$transaction(async (tx) => {
    const courseId = await lockCourse(tx);

    const existing = await tx.module.findMany({
      where: { courseId },
      select: { id: true, lessons: { select: { id: true } } },
    });

    const existingModules = new Set(existing.map((module) => module.id));
    const existingLessons = new Set(existing.flatMap((m) => m.lessons.map((l) => l.id)));

    const sentModules = input.modules.map((module) => module.id);
    const sentLessons = input.modules.flatMap((module) => module.lessonIds);

    if (!sameSet(sentModules, existingModules)) throw courseChanged();
    if (!sameSet(sentLessons, existingLessons)) throw courseChanged();

    // Positions from 0, in the order sent. Every row is written, including
    // the ones that did not move: working out which changed would cost a
    // comparison for every row to save writes on a list of a few hundred.
    for (const [index, module] of input.modules.entries()) {
      await tx.module.update({ where: { id: module.id }, data: { position: index } });

      for (const [place, lessonId] of module.lessonIds.entries()) {
        await tx.lesson.update({
          where: { id: lessonId },
          data: { position: place, moduleId: module.id },
        });
      }
    }
  });

  await writeAuditLog({
    action: "course.reordered",
    actorId: context.actorId,
    targetType: "Course",
    meta: { modules: input.modules.length },
    origin: context.origin,
  });

  return getCourse();
}

/**
 * Are these ids exactly that set, each exactly once?
 *
 * Length first, which catches both "one short" and "one extra"; then
 * membership, which catches foreign ids; and the two together catch
 * repetition, because a repeated id makes the array longer than the set it
 * came from without introducing a new member.
 */
function sameSet(sent: string[], existing: Set<string>): boolean {
  if (sent.length !== existing.size) return false;
  const seen = new Set<string>();
  for (const id of sent) {
    if (!existing.has(id)) return false;
    if (seen.has(id)) return false;
    seen.add(id);
  }
  return true;
}
