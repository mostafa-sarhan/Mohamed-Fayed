import type { PublicLesson } from "../course/course.types";
import type { WayModule } from "../course/use-outline";

/**
 * Turning the course's outline into the rows this page draws.
 *
 * Pure, and in its own file, so the awkward cases are tested directly rather
 * than through a rendered page: access taken away between two renders, a
 * module with no visible lessons, a student who has finished nothing, a
 * course whose modules are all empty.
 */

/** What the mark at the start of a row means, and so what the row does. */
export type Mark = "locked" | "free" | "play" | "done";

export type Row = {
  lesson: PublicLesson;
  /** Its place in the whole course, counted from 1. */
  number: number;
  mark: Mark;
  /** Where the row goes. */
  href: string;
};

export type ContentModule = {
  key: string;
  title: string;
  summary: string | null;
  rows: Row[];
};

/**
 * The modules, with their lessons numbered straight through and each lesson
 * given its mark and its destination.
 *
 * Exported and pure, so the awkward cases are tested here rather than
 * through a rendered page: access removed between two renders, a module with
 * no visible lessons, a student who has finished nothing.
 */
export function buildModules({
  modules,
  enrolled,
  completed,
  freeHref,
  lockedHref,
  lessonHref,
}: {
  modules: WayModule[];
  /** Whether this reader has the course *now*. */
  enrolled: boolean;
  /** The ids this student has marked finished. Empty for everybody else. */
  completed: ReadonlySet<string>;
  /** Where a free lesson's row goes for somebody who has not bought. */
  freeHref: (lessonId: string) => string;
  /** Where every locked row goes: the payment part of the course page. */
  lockedHref: string;
  /** Where a lesson goes for a student who has the course. */
  lessonHref: (lessonId: string) => string;
}): ContentModule[] {
  let counted = 0;

  return modules.map((module) => ({
    key: module.key,
    title: module.title,
    summary: module.summary,
    rows: module.lessons.map((lesson) => {
      counted += 1;

      /*
       * A student who has the course sees no padlocks at all — that is the
       * rule, and it is written here rather than in the row so that losing
       * access puts every lock back in one place. `enrolled` is read fresh
       * on every render from the session, so a refund or a suspension that
       * lands between two renders takes the lessons back with it.
       */
      if (enrolled) {
        return {
          lesson,
          number: counted,
          mark: completed.has(lesson.id) ? ("done" as const) : ("play" as const),
          href: lessonHref(lesson.id),
        };
      }

      return {
        lesson,
        number: counted,
        mark: lesson.isFree ? ("free" as const) : ("locked" as const),
        href: lesson.isFree ? freeHref(lesson.id) : lockedHref,
      };
    }),
  }));
}
