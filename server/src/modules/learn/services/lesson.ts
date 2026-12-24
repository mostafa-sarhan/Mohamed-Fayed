/**
 * One lesson, and the two marks a student leaves on it.
 */

import { AssetStatus } from "@prisma/client";
import { prisma } from "../../../config/prisma.js";
import { AppError } from "../../../utils/app-error.js";
import { boundPosition } from "./outline.js";

/**
 * A lesson that is not this student's, or not visible, is **not here**.
 *
 * 404 rather than 403, and the same 404 for both. A 403 on somebody else's
 * lesson confirms that the lesson exists, which is how a stranger maps out a
 * course they have not bought by walking ids. "Not here" is true from where
 * the caller is standing and says nothing else.
 */
function notHere(): AppError {
  return new AppError(404, "NOT_FOUND", "That lesson is not here.");
}

export type LessonFile = { id: string; title: string; sizeBytes: number; originalName: string };

export type StudentLesson = {
  id: string;
  title: string;
  description: string | null;
  durationSec: number | null;
  moduleId: string;
  moduleTitle: string;
  lastPositionSec: number;
  isCompleted: boolean;
  files: LessonFile[];
  previousLessonId: string | null;
  nextLessonId: string | null;
};

/**
 * The lesson's row, if this student may have it.
 *
 * Every route in this module starts here — including the three that serve
 * film — so "may this person watch this?" is answered exactly once, in one
 * query, and cannot be answered differently by two routes.
 */
export async function visibleLesson(userId: string, lessonId: string) {
  const lesson = await prisma.lesson.findFirst({
    where: {
      id: lessonId,
      isPublished: true,
      videoAsset: { status: AssetStatus.READY },
      module: {
        isPublished: true,
        // The course this lesson belongs to must be one this student has a
        // live enrolment in. Not merely "has some enrolment": this one.
        course: { enrollments: { some: { userId, revokedAt: null } } },
      },
    },
    select: {
      id: true,
      title: true,
      description: true,
      durationSec: true,
      moduleId: true,
      position: true,
      module: { select: { id: true, title: true, position: true, courseId: true } },
      videoAsset: { select: { durationSec: true } },
    },
  });
  if (!lesson) throw notHere();
  return lesson;
}

export async function studentLesson(userId: string, lessonId: string): Promise<StudentLesson> {
  const lesson = await visibleLesson(userId, lessonId);
  const length = lesson.durationSec ?? lesson.videoAsset?.durationSec ?? null;

  const [mark, files, neighbours] = await Promise.all([
    prisma.lessonProgress.findUnique({
      where: { userId_lessonId: { userId, lessonId } },
      select: { lastPositionSec: true, completedAt: true },
    }),
    prisma.lessonAttachment.findMany({
      where: { lessonId },
      orderBy: { position: "asc" },
      select: {
        id: true,
        title: true,
        asset: { select: { sizeBytes: true, originalName: true } },
      },
    }),
    neighboursOf(userId, lesson.module.courseId, lesson.module.position, lesson.position),
  ]);

  return {
    id: lesson.id,
    title: lesson.title,
    description: lesson.description,
    durationSec: length,
    moduleId: lesson.module.id,
    moduleTitle: lesson.module.title,
    lastPositionSec: boundPosition(mark?.lastPositionSec ?? 0, length),
    isCompleted: mark?.completedAt != null,
    files: files.map((file) => ({
      id: file.id,
      title: file.title,
      // BigInt does not survive JSON. A file past 9 PB is not a concern.
      sizeBytes: Number(file.asset.sizeBytes),
      originalName: file.asset.originalName,
    })),
    previousLessonId: neighbours.previous,
    nextLessonId: neighbours.next,
  };
}

/**
 * The lesson before and after this one, in the order a student reads them.
 *
 * Across modules, not just within one: the last lesson of module 2 is
 * followed by the first of module 3, and "Next" that stops at a module
 * boundary is a dead end a third of the way through a course. Hidden lessons
 * are skipped, so the chain a student walks is the chain they can see.
 */
async function neighboursOf(
  userId: string,
  courseId: string,
  modulePosition: number,
  lessonPosition: number,
): Promise<{ previous: string | null; next: string | null }> {
  const ordered = await prisma.lesson.findMany({
    where: {
      isPublished: true,
      videoAsset: { status: AssetStatus.READY },
      module: {
        isPublished: true,
        courseId,
        course: { enrollments: { some: { userId, revokedAt: null } } },
      },
    },
    orderBy: [{ module: { position: "asc" } }, { position: "asc" }],
    select: { id: true, position: true, module: { select: { position: true } } },
  });

  const here = ordered.findIndex(
    (lesson) => lesson.module.position === modulePosition && lesson.position === lessonPosition,
  );
  if (here === -1) return { previous: null, next: null };

  return {
    previous: ordered[here - 1]?.id ?? null,
    next: ordered[here + 1]?.id ?? null,
  };
}

/* -- the two marks --------------------------------------------------------- */

/** What a mark looks like coming back, whichever route made it. */
export type Mark = { lastPositionSec: number; isCompleted: boolean };

/**
 * Where the student has got to.
 *
 * Whole seconds and never past the end — a player reporting 1200.4 on a
 * 1200-second lesson would otherwise save a position that cannot be seeked
 * to. Saving a position never un-finishes a lesson: see below.
 */
export async function savePosition(
  userId: string,
  lessonId: string,
  positionSec: number,
): Promise<Mark> {
  const lesson = await visibleLesson(userId, lessonId);
  const length = lesson.durationSec ?? lesson.videoAsset?.durationSec ?? null;
  const position = boundPosition(positionSec, length);

  /*
   * Done at 90%, decided here rather than in the browser.
   *
   * The client could send "done" at the right moment and mostly will, but a
   * tab closed at 95% would then never count. The server has the length and
   * the position, so it can simply notice.
   */
  const farEnough = length !== null && length > 0 && position >= Math.floor(length * 0.9);

  const mark = await prisma.lessonProgress.upsert({
    where: { userId_lessonId: { userId, lessonId } },
    create: {
      userId,
      lessonId,
      lastPositionSec: position,
      completedAt: farEnough ? new Date() : null,
    },
    /*
     * Two tabs cannot un-finish a lesson.
     *
     * `completedAt` is only ever written when it is currently null — the
     * update below leaves an existing timestamp alone. A second tab a minute
     * behind the first saves its own smaller position, which is harmless, but
     * it must not be able to report "not done yet" and wipe a completion the
     * first tab earned. Finishing is a thing that happened; it does not
     * un-happen because another window had an older idea of where you were.
     */
    update: { lastPositionSec: position },
    select: { lastPositionSec: true, completedAt: true },
  });

  // The completion is claimed separately, and only by the request that first
  // sees it earned: `where: { completedAt: null }` makes the claim itself the
  // test, so two tabs crossing 90% at the same moment write one timestamp
  // between them rather than the later one overwriting the earlier.
  if (farEnough && mark.completedAt === null) {
    const claimed = await prisma.lessonProgress.updateMany({
      where: { userId, lessonId, completedAt: null },
      data: { completedAt: new Date() },
    });
    if (claimed.count > 0) return { lastPositionSec: position, isCompleted: true };
  }

  return { lastPositionSec: mark.lastPositionSec, isCompleted: mark.completedAt !== null };
}

/** Done, or not done, by the button. */
export async function setCompleted(
  userId: string,
  lessonId: string,
  completed: boolean,
): Promise<Mark> {
  await visibleLesson(userId, lessonId);

  const mark = await prisma.lessonProgress.upsert({
    where: { userId_lessonId: { userId, lessonId } },
    create: { userId, lessonId, completedAt: completed ? new Date() : null },
    // An already-finished lesson marked done again keeps its first timestamp:
    // "when did you finish this" should not move because somebody pressed the
    // button twice.
    update: completed ? {} : { completedAt: null },
    select: { lastPositionSec: true, completedAt: true },
  });

  if (completed && mark.completedAt === null) {
    await prisma.lessonProgress.updateMany({
      where: { userId, lessonId, completedAt: null },
      data: { completedAt: new Date() },
    });
    return { lastPositionSec: mark.lastPositionSec, isCompleted: true };
  }

  return { lastPositionSec: mark.lastPositionSec, isCompleted: mark.completedAt !== null };
}
