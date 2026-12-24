import type { PublicLesson } from "../course/course.types";
import type { WayModule } from "../course/use-outline";

/**
 * Turning the course's outline into the drawers this page draws.
 *
 * Pure, and in its own file, so the awkward cases are tested directly rather
 * than through a rendered page: access taken away between two renders, a
 * module with no visible lessons, a student who has finished nothing.
 */

/** What the mark on a lesson means, and so what pressing it does. */
export type Mark = "locked" | "free" | "play" | "done";

export type Row = {
  lesson: PublicLesson;
  /** Its place in the whole course, counted from 1. */
  number: number;
  mark: Mark;
  /** Where the row goes. Null for a free lesson, which plays where it is. */
  href: string | null;
};

export type ContentModule = {
  key: string;
  title: string;
  summary: string | null;
  rows: Row[];
  /** How many of them somebody with no account can watch. */
  free: number;
  /** Their lengths together, or null when none of them is measured. */
  seconds: number | null;
};

export function buildModules({
  modules,
  enrolled,
  completed,
  lockedHref,
  lessonHref,
}: {
  modules: WayModule[];
  /** Whether this reader has the course *now*, and its lessons are out. */
  enrolled: boolean;
  /** The ids this student has marked finished. Empty for everybody else. */
  completed: ReadonlySet<string>;
  /** Where every locked row goes. */
  lockedHref: string;
  /** Where a lesson goes for a student who has the course. */
  lessonHref: (lessonId: string) => string;
}): ContentModule[] {
  let counted = 0;

  return modules.map((module) => {
    const rows = module.lessons.map((lesson): Row => {
      counted += 1;
      const row = { lesson, number: counted };

      /*
       * A student who has the course sees no locks at all — that is the rule,
       * and it is written here rather than in the row so that losing access
       * puts every lock back in one place. `enrolled` is read fresh on every
       * render from the session, so a refund or a suspension that lands
       * between two renders takes the lessons back with it.
       */
      if (enrolled) {
        const mark = completed.has(lesson.id) ? "done" : "play";
        return { ...row, mark, href: lessonHref(lesson.id) };
      }
      return lesson.isFree
        ? { ...row, mark: "free", href: null }
        : { ...row, mark: "locked", href: lockedHref };
    });

    const measured = module.lessons.filter((lesson) => lesson.durationSec !== null);

    return {
      key: module.key,
      title: module.title,
      summary: module.summary,
      rows,
      free: rows.filter((row) => row.mark === "free").length,
      seconds:
        measured.length === 0
          ? null
          : measured.reduce((sum, lesson) => sum + (lesson.durationSec ?? 0), 0),
    };
  });
}

/** The home page's own stills: small, already public, and nobody's lesson. */
const STILLS = 7;

/**
 * The picture behind a lock.
 *
 * **Never the lesson's own.** A still of a paid film is a piece of the paid
 * film, so the page does not ask for one and the server would not give it.
 * These are the pictures the home page already shows to everybody, one per
 * module, cropped a little differently on each row.
 */
export function lockedStill(moduleIndex: number): string {
  return `/home/work-${String((moduleIndex % STILLS) + 1)}.jpg`;
}

/** Which module "#m3" means, or null for anything else in the address. */
export function moduleFromHash(hash: string, count: number): number | null {
  const found = /^#m(\d{1,3})$/u.exec(hash);
  if (found === null) return null;
  const index = Number(found[1]);
  return index < count ? index : null;
}
