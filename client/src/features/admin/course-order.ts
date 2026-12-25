import type { CourseOverview, LessonSummary, ModuleSummary } from "./course.api";
import type { AdminDictionary } from "../../i18n/types";

/** The wording, in whichever language the page is being read in. */
type SpotWords = AdminDictionary["admin"]["course"]["spot"];

/**
 * Rearranging the course, as arithmetic on a plain object.
 *
 * Kept apart from the screen and from the server on purpose. Every move the
 * page offers — a drag, a keyboard shortcut, a Move up button — is the same
 * handful of index changes, and the awkward cases (the first item moving up,
 * a lesson crossing into an empty module, a module with nothing in it) are
 * exactly the ones that are tedious to reach through an interface and trivial
 * to state here.
 */

export type Spot = { moduleId: string; index: number };

/** Where a lesson is now, or null when the course does not have it. */
export function findLesson(course: CourseOverview, lessonId: string): Spot | null {
  for (const module of course.modules) {
    const index = module.lessons.findIndex((lesson) => lesson.id === lessonId);
    if (index !== -1) return { moduleId: module.id, index };
  }
  return null;
}

function replaceLessons(module: ModuleSummary, lessons: LessonSummary[]): ModuleSummary {
  return { ...module, lessons };
}

/**
 * Puts a lesson at a place, taking it from wherever it was.
 *
 * The index is read against the list *after* the lesson has been removed,
 * which is the only reading that behaves when something moves down within its
 * own module: "put it at 3" in a list it is already part of means a different
 * row depending on whether it is still counted.
 */
export function moveLesson(
  course: CourseOverview,
  lessonId: string,
  to: Spot,
): CourseOverview {
  const from = findLesson(course, lessonId);
  if (from === null) return course;

  const source = course.modules.find((module) => module.id === from.moduleId);
  const lesson = source?.lessons[from.index];
  if (!lesson) return course;
  if (!course.modules.some((module) => module.id === to.moduleId)) return course;

  const modules = course.modules.map((module) =>
    module.id === from.moduleId
      ? replaceLessons(
          module,
          module.lessons.filter((other) => other.id !== lessonId),
        )
      : module,
  );

  return {
    ...course,
    modules: modules.map((module) => {
      if (module.id !== to.moduleId) return module;

      const lessons = [...module.lessons];
      lessons.splice(clamp(to.index, lessons.length), 0, lesson);
      return replaceLessons(module, lessons);
    }),
  };
}

/** Moves a module to an index among the modules. */
export function moveModule(course: CourseOverview, moduleId: string, index: number): CourseOverview {
  const from = course.modules.findIndex((module) => module.id === moduleId);
  if (from === -1) return course;

  const modules = [...course.modules];
  const [module] = modules.splice(from, 1);
  if (!module) return course;

  modules.splice(clamp(index, modules.length), 0, module);
  return { ...course, modules };
}

function clamp(index: number, length: number): number {
  return Math.max(0, Math.min(index, length));
}

/* -- the moves the buttons and the keyboard make --------------------------- */

export type Direction = "up" | "down";

/**
 * One step for a lesson, which may cross a module boundary.
 *
 * Up from the top of a module lands at the *end* of the one above, and down
 * from the bottom lands at the start of the one below — the order the owner
 * sees reading down the page is one long list, and a step should follow it.
 * Stepping up at the very top does nothing, rather than wrapping: wrapping
 * moves something a long way when the owner asked for a nudge.
 */
export function stepLesson(
  course: CourseOverview,
  lessonId: string,
  direction: Direction,
): CourseOverview {
  const at = findLesson(course, lessonId);
  if (at === null) return course;

  const where = course.modules.findIndex((module) => module.id === at.moduleId);
  const module = course.modules[where];
  if (!module) return course;

  if (direction === "up") {
    if (at.index > 0) {
      return moveLesson(course, lessonId, { moduleId: at.moduleId, index: at.index - 1 });
    }
    const above = course.modules[where - 1];
    if (!above) return course;
    return moveLesson(course, lessonId, { moduleId: above.id, index: above.lessons.length });
  }

  if (at.index < module.lessons.length - 1) {
    return moveLesson(course, lessonId, { moduleId: at.moduleId, index: at.index + 1 });
  }
  const below = course.modules[where + 1];
  if (!below) return course;
  return moveLesson(course, lessonId, { moduleId: below.id, index: 0 });
}

export function stepModule(
  course: CourseOverview,
  moduleId: string,
  direction: Direction,
): CourseOverview {
  const at = course.modules.findIndex((module) => module.id === moduleId);
  if (at === -1) return course;

  const to = direction === "up" ? at - 1 : at + 1;
  if (to < 0 || to >= course.modules.length) return course;

  return moveModule(course, moduleId, to);
}

/** Whether a step would change anything, for disabling the buttons. */
export function canStepLesson(
  course: CourseOverview,
  lessonId: string,
  direction: Direction,
): boolean {
  const at = findLesson(course, lessonId);
  if (at === null) return false;

  const where = course.modules.findIndex((module) => module.id === at.moduleId);
  const module = course.modules[where];
  if (!module) return false;

  return direction === "up"
    ? at.index > 0 || where > 0
    : at.index < module.lessons.length - 1 || where < course.modules.length - 1;
}

export function canStepModule(
  course: CourseOverview,
  moduleId: string,
  direction: Direction,
): boolean {
  const at = course.modules.findIndex((module) => module.id === moduleId);
  if (at === -1) return false;
  return direction === "up" ? at > 0 : at < course.modules.length - 1;
}

/* -- saying where something landed ----------------------------------------- */

/**
 * What a screen reader is told after a move.
 *
 * The position alone ("3 of 7") is no use when a lesson can change module:
 * the number is about a list the listener was not told they had left. So the
 * module is named whenever there is more than one, and the sentence is the
 * whole answer to "where is it now".
 */
export function describeLessonSpot(
  course: CourseOverview,
  lessonId: string,
  words: SpotWords,
  locale: string,
): string {
  const at = findLesson(course, lessonId);
  if (at === null) return "";

  const module = course.modules.find((m) => m.id === at.moduleId);
  if (!module) return "";

  const numbers = new Intl.NumberFormat(locale);
  const lesson = module.lessons[at.index];
  const title = lesson?.title ?? words.aLesson;
  const place = words.place(numbers.format(at.index + 1), numbers.format(module.lessons.length));

  return course.modules.length > 1
    ? words.lessonIn(title, place, module.title)
    : words.lesson(title, place);
}

export function describeModuleSpot(
  course: CourseOverview,
  moduleId: string,
  words: SpotWords,
  locale: string,
): string {
  const at = course.modules.findIndex((module) => module.id === moduleId);
  if (at === -1) return "";

  const numbers = new Intl.NumberFormat(locale);
  const module = course.modules[at];

  return words.module(
    module?.title ?? words.aModule,
    words.place(numbers.format(at + 1), numbers.format(course.modules.length)),
  );
}
