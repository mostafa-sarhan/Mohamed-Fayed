/**
 * The course as a student sees it: modules, lessons, and how far they have got.
 */

import { AssetStatus } from "@prisma/client";
import { prisma } from "../../../config/prisma.js";
import { AppError } from "../../../utils/app-error.js";

/** A lesson in the outline. Never carries a storage key or a duration we do not have. */
export type OutlineLesson = {
  id: string;
  title: string;
  durationSec: number | null;
  /** Whole seconds, never past the end. */
  lastPositionSec: number;
  isCompleted: boolean;
};

export type OutlineModule = {
  id: string;
  title: string;
  description: string | null;
  lessons: OutlineLesson[];
};

export type Outline = {
  course: { id: string; title: string; subtitle: string | null };
  modules: OutlineModule[];
  /** Of the lessons a student can actually see. Whole percent, 0–100. */
  progressPercent: number;
  lessonsTotal: number;
  lessonsCompleted: number;
  /**
   * Where "continue" goes: the last lesson touched, else the first unfinished
   * one, else the first lesson. Null only when the course has no visible
   * lessons at all.
   */
  resumeLessonId: string | null;
};

/**
 * Only what a student may see, decided in one place.
 *
 * `isVisibleToStudents` is published AND a ready video. Expressed here as a
 * query rather than by loading everything and filtering in memory, because
 * the filter has to be the same one the single-lesson route uses — and a
 * lesson that is listed but 404s when opened is worse than one that is
 * neither.
 */
const VISIBLE_LESSON = {
  isPublished: true,
  videoAsset: { status: AssetStatus.READY },
} as const;

export async function courseOutline(userId: string): Promise<Outline> {
  /*
   * The course the student is enrolled in.
   *
   * One course today; the enrolment names it, so when there are several this
   * reads the right one without changing. Taking it from the enrolment rather
   * than "the only published course" is also what stops a second course from
   * silently becoming visible to everybody the day it is created.
   */
  const enrolment = await prisma.enrollment.findFirst({
    where: { userId, revokedAt: null },
    orderBy: { createdAt: "asc" },
    select: { courseId: true },
  });
  if (!enrolment) {
    // The guard should have caught this. Reaching here means a route was
    // mounted without it, so the answer is the same refusal, not a crash.
    throw new AppError(403, "NOT_ENROLLED", "You do not have access to this course.");
  }

  const course = await prisma.course.findUnique({
    where: { id: enrolment.courseId },
    select: {
      id: true,
      title: true,
      subtitle: true,
      modules: {
        where: { isPublished: true },
        orderBy: { position: "asc" },
        select: {
          id: true,
          title: true,
          description: true,
          lessons: {
            where: VISIBLE_LESSON,
            orderBy: { position: "asc" },
            select: {
              id: true,
              title: true,
              durationSec: true,
              videoAsset: { select: { durationSec: true } },
              progress: {
                where: { userId },
                select: { lastPositionSec: true, completedAt: true },
              },
            },
          },
        },
      },
    },
  });
  if (!course) throw new AppError(404, "NOT_FOUND", "That course is not here.");

  const modules: OutlineModule[] = course.modules.map((module) => ({
    id: module.id,
    title: module.title,
    description: module.description,
    lessons: module.lessons.map((lesson) => {
      // The lesson's own figure if it has one, else the encoded video's: a
      // lesson filmed before the probe existed has only the second.
      const length = lesson.durationSec ?? lesson.videoAsset?.durationSec ?? null;
      const mark = lesson.progress[0];
      return {
        id: lesson.id,
        title: lesson.title,
        durationSec: length,
        lastPositionSec: boundPosition(mark?.lastPositionSec ?? 0, length),
        isCompleted: mark?.completedAt != null,
      };
    }),
  }));

  /*
   * A module with no visible lessons is not shown at all.
   *
   * An empty module on a student's screen reads as "this part is missing",
   * which is exactly what it is — but saying so is the owner's job on the
   * owner's screen, not a gap in what somebody paid for.
   */
  const shown = modules.filter((module) => module.lessons.length > 0);

  const lessons = shown.flatMap((module) => module.lessons);
  const completed = lessons.filter((lesson) => lesson.isCompleted).length;

  return {
    course: { id: course.id, title: course.title, subtitle: course.subtitle },
    modules: shown,
    // Only visible lessons count. A course whose every visible lesson is done
    // reads 100%, even while the owner has three more half-filmed — otherwise
    // a student who finished everything available is told they are at 70% and
    // cannot find the rest.
    progressPercent: lessons.length === 0 ? 0 : Math.round((completed / lessons.length) * 100),
    lessonsTotal: lessons.length,
    lessonsCompleted: completed,
    resumeLessonId: await whereToResume(userId, lessons),
  };
}

/**
 * Keeps a saved position inside the lesson.
 *
 * A position past the end is how a player ends up seeking to a point that
 * does not exist and showing a black frame for ever. The length can be
 * unknown, in which case the only thing that can be said is that time does
 * not run backwards.
 */
export function boundPosition(seconds: number, length: number | null): number {
  const whole = Math.floor(Number.isFinite(seconds) ? seconds : 0);
  if (whole <= 0) return 0;
  if (length === null) return whole;
  // One second short of the end: landing exactly on it starts every resumed
  // lesson at its final frame, which looks like a bug and plays nothing.
  return Math.min(whole, Math.max(0, length - 1));
}

async function whereToResume(userId: string, lessons: OutlineLesson[]): Promise<string | null> {
  if (lessons.length === 0) return null;

  const visible = new Set(lessons.map((lesson) => lesson.id));
  const latest = await prisma.lessonProgress.findFirst({
    where: { userId, lessonId: { in: [...visible] } },
    orderBy: { updatedAt: "desc" },
    select: { lessonId: true },
  });
  if (latest) return latest.lessonId;

  return lessons.find((lesson) => !lesson.isCompleted)?.id ?? lessons[0]!.id;
}
