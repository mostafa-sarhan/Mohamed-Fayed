/**
 * The course as a visitor sees it, before they have bought anything.
 *
 * Deliberately a different file from `modules/learn/services/outline.ts`,
 * which answers the same-sounding question for a student who has paid. The
 * two differ in what they are allowed to say, not in how they say it, and
 * merging them would mean one query with a flag in it — which is exactly the
 * shape that leaks: a flag passed wrongly, or defaulted, hands a visitor the
 * student's answer.
 *
 * What is missing here is the point. No storage keys, no file names, no
 * attachments, no hidden lessons, no progress, and no lesson a student could
 * not see either. What is added is one bit per lesson: whether it is free.
 */

import { AssetStatus } from "@prisma/client";
import { createHash } from "node:crypto";
import { prisma } from "../../../config/prisma.js";
import { AppError } from "../../../utils/app-error.js";

export type PublicLesson = {
  id: string;
  title: string;
  durationSec: number | null;
  /** Watchable without paying: `isPreview` on the lesson. */
  isFree: boolean;
};

export type PublicModule = {
  id: string;
  title: string;
  /**
   * The sentence under the title, exactly as the owner wrote it, or null.
   *
   * The page used to take this from a built-in eight-module list matched by
   * position, which was a guess dressed as a fact: rename a module, add a
   * ninth, reorder them, and every sentence was describing the wrong thing.
   * The owner writes it in the dashboard or there is none.
   */
  description: string | null;
  lessons: PublicLesson[];
};

export type PublicOutline = {
  course: { id: string; title: string; subtitle: string | null };
  modules: PublicModule[];
  /** Across the visible lessons only, which are the only ones named. */
  lessonsTotal: number;
  freeLessonsTotal: number;
  /** Null when not a single visible lesson has a known length. */
  secondsTotal: number | null;
};

/**
 * The same definition of "visible" the student's outline uses.
 *
 * Published, with a video that finished encoding. Written out here rather
 * than imported so that loosening one does not silently loosen the other —
 * these are two different audiences and the day they stop agreeing should be
 * a deliberate day.
 */
const VISIBLE_LESSON = {
  isPublished: true,
  videoAsset: { status: AssetStatus.READY },
} as const;

/** The one course, and only while it is published. */
export async function publicOutline(): Promise<PublicOutline> {
  const course = await prisma.course.findFirst({
    where: { isPublished: true },
    orderBy: { createdAt: "asc" },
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
              isPreview: true,
              videoAsset: { select: { durationSec: true } },
            },
          },
        },
      },
    },
  });

  /*
   * No published course is not an error worth describing.
   *
   * The page that reads this draws the modules it already knows about from
   * its own copy and leaves the lesson rows out, so a 404 here is a normal
   * state of the site before launch rather than a failure. One shape, so
   * "there is no course" and "the course is not published yet" cannot be told
   * apart from outside — which is the right answer to both.
   */
  if (course === null) {
    throw new AppError(404, "NOT_FOUND", "There is no course here.");
  }

  const modules: PublicModule[] = course.modules.map((module) => ({
    id: module.id,
    title: module.title,
    // Blank is nothing, not a sentence made of spaces: the page draws the
    // space for a description only when there is one to put in it.
    description: module.description?.trim() === "" ? null : module.description,
    lessons: module.lessons.map((lesson) => ({
      id: lesson.id,
      title: lesson.title,
      // The lesson's own figure if it has one, else the encoded video's —
      // the same fallback the student's outline makes, for the same reason.
      durationSec: lesson.durationSec ?? lesson.videoAsset?.durationSec ?? null,
      isFree: lesson.isPreview,
    })),
  }));

  // A module with no visible lessons is still drawn: the page uses it to say
  // what the course covers, and a gap in the numbered list reads as a mistake.
  const lessons = modules.flatMap((module) => module.lessons);
  const lengths = lessons
    .map((lesson) => lesson.durationSec)
    .filter((seconds): seconds is number => seconds !== null);

  return {
    course: { id: course.id, title: course.title, subtitle: course.subtitle },
    modules,
    lessonsTotal: lessons.length,
    freeLessonsTotal: lessons.filter((lesson) => lesson.isFree).length,
    secondsTotal: lengths.length === 0 ? null : lengths.reduce((all, one) => all + one, 0),
  };
}

/**
 * A tag for the answer, hashed from the answer itself.
 *
 * The same reasoning as the home page's: this is read on every first visit to
 * the course page, it changes when the owner publishes a lesson and not
 * otherwise, and a 304 is the usual answer. Hashed from the body rather than
 * from a timestamp because publishing a lesson moves no stamp on the course.
 */
export function outlineEtag(outline: PublicOutline): string {
  const hash = createHash("sha256").update(JSON.stringify(outline)).digest("base64url");
  return `"${hash.slice(0, 27)}"`;
}
