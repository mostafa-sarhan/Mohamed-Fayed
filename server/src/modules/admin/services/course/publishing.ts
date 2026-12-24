/**
 * Publishing, and unpublishing.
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
import { theCourse, type CourseActionContext } from "./rules.js";
import { getCourse, type CourseOverview } from "./reading.js";

/* -- the course itself ----------------------------------------------------- */

/**
 * Publishing, and unpublishing.
 *
 * Unpublishing takes the course off the shelf: new visitors cannot find it
 * and nobody can buy it. It does **not** reach inside and hide lessons from
 * students who already paid — they bought access, and taking it away because
 * the owner is rewriting the sales page would be a refund the owner did not
 * offer. `isEnrollmentOpen` moves with it, because a course nobody can see
 * should not be one somebody can still check out of a stale tab.
 */
export async function setCoursePublished(
  isPublished: boolean,
  context: CourseActionContext,
): Promise<CourseOverview> {
  const course = await theCourse();

  await prisma.course.update({
    where: { id: course.id },
    data: { isPublished, isEnrollmentOpen: isPublished },
  });

  await writeAuditLog({
    action: isPublished ? "course.published" : "course.unpublished",
    actorId: context.actorId,
    targetType: "Course",
    targetId: course.id,
    origin: context.origin,
  });

  return getCourse();
}

/**
 * The course's Arabic name.
 *
 * Its one job today is the card provider's page, which shows the line item's
 * name to the buyer: without this, a student reading Arabic and paying in
 * Arabic reached the payment form and was shown the English name.
 *
 * Its own function rather than a branch inside `setCoursePublished`, because
 * publishing a course and naming it are different decisions and only one of
 * them belongs in an audit line about publishing.
 */
export async function setCourseArabicTitle(
  titleAr: string | null,
  context: CourseActionContext,
): Promise<CourseOverview> {
  const course = await theCourse();

  await prisma.course.update({ where: { id: course.id }, data: { titleAr } });

  await writeAuditLog({
    action: "course.renamed_ar",
    actorId: context.actorId,
    targetType: "Course",
    targetId: course.id,
    // The name itself, so the owner's own history says what it was changed
    // to. It is his public course name, not anybody's private data.
    meta: { titleAr },
    origin: context.origin,
  });

  return getCourse();
}
