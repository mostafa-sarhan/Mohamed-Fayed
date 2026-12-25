import { describe, expect, it } from "vitest";
import type { CourseOverview } from "../src/features/admin/course.api";
import { orderOf } from "../src/features/admin/course.api";
import {
  canStepLesson,
  canStepModule,
  describeLessonSpot,
  describeModuleSpot,
  findLesson,
  moveLesson,
  moveModule,
  stepLesson,
  stepModule,
} from "../src/features/admin/course-order";
import { ADMIN_WORDS } from "../src/i18n/admin-words";
import { localeOf } from "../src/i18n/lang";

/** The words and the number shapes. English here; Arabic has its own test. */
const words = ADMIN_WORDS.en.course.spot;
const locale = localeOf("en");

/**
 * The arithmetic of rearranging a course.
 *
 * Every awkward case lives here rather than in a page test, because reaching
 * them through an interface is slow and reading them here is not: a lesson
 * crossing into an empty module, a module with nothing in it, the first thing
 * in the list being asked to move up.
 */

const lesson = (id: string) => ({
  id,
  title: id.toUpperCase(),
  position: 0,
  isPreview: false,
  isPublished: true,
  durationSec: null,
  fileCount: 0,
  videoStatus: null,
  videoPercent: null,
  visibleToStudents: false,
});

/** A course from a sketch: "ab|c" is two modules, A and B, then C. */
function courseOf(sketch: string): CourseOverview {
  const modules = sketch.split("|").map((group, index) => ({
    id: `m${String(index + 1)}`,
    title: `Module ${String(index + 1)}`,
    description: null,
    position: index,
    lessons: [...group].map(lesson),
  }));

  return {
    id: "course",
    title: "AI Commercials",
    isPublished: true,
    moduleCount: modules.length,
    lessonCount: modules.reduce((sum, module) => sum + module.lessons.length, 0),
    previewCount: 0,
    modules,
  };
}

/** Back to a sketch, for comparing. */
const sketchOf = (course: CourseOverview): string =>
  course.modules.map((module) => module.lessons.map((one) => one.id).join("")).join("|");

describe("finding a lesson", () => {
  it("says which module it is in and where", () => {
    expect(findLesson(courseOf("ab|c"), "c")).toEqual({ moduleId: "m2", index: 0 });
    expect(findLesson(courseOf("ab|c"), "b")).toEqual({ moduleId: "m1", index: 1 });
  });

  it("answers nothing for a lesson the course does not have", () => {
    expect(findLesson(courseOf("ab"), "zz")).toBeNull();
  });
});

describe("moving a lesson", () => {
  it("moves it within its module", () => {
    expect(sketchOf(moveLesson(courseOf("abc"), "a", { moduleId: "m1", index: 2 }))).toBe("bca");
    expect(sketchOf(moveLesson(courseOf("abc"), "c", { moduleId: "m1", index: 0 }))).toBe("cab");
  });

  it("moves it to another module", () => {
    expect(sketchOf(moveLesson(courseOf("ab|c"), "a", { moduleId: "m2", index: 1 }))).toBe("b|ca");
  });

  it("moves it into a module with nothing in it", () => {
    expect(sketchOf(moveLesson(courseOf("ab|"), "a", { moduleId: "m2", index: 0 }))).toBe("b|a");
  });

  it("clamps an index past the end rather than losing the lesson", () => {
    expect(sketchOf(moveLesson(courseOf("ab|c"), "a", { moduleId: "m2", index: 99 }))).toBe("b|ca");
  });

  it("changes nothing for a lesson or a module that is not there", () => {
    const course = courseOf("ab|c");
    expect(moveLesson(course, "zz", { moduleId: "m1", index: 0 })).toBe(course);
    expect(moveLesson(course, "a", { moduleId: "nope", index: 0 })).toBe(course);
  });
});

describe("moving a module", () => {
  it("moves it, with its lessons", () => {
    expect(sketchOf(moveModule(courseOf("ab|c|de"), "m3", 0))).toBe("de|ab|c");
  });

  it("changes nothing for a module that is not there", () => {
    const course = courseOf("ab");
    expect(moveModule(course, "nope", 0)).toBe(course);
  });
});

describe("one step at a time", () => {
  it("steps a lesson within its module", () => {
    expect(sketchOf(stepLesson(courseOf("abc"), "b", "up"))).toBe("bac");
    expect(sketchOf(stepLesson(courseOf("abc"), "b", "down"))).toBe("acb");
  });

  /**
   * The page reads as one long list, so a step should follow it: up from the
   * top of a module lands at the end of the one above, not nowhere.
   */
  it("carries a lesson into the module above or below", () => {
    expect(sketchOf(stepLesson(courseOf("ab|cd"), "c", "up"))).toBe("abc|d");
    expect(sketchOf(stepLesson(courseOf("ab|cd"), "b", "down"))).toBe("a|bcd");
  });

  it("steps into an empty module rather than over it", () => {
    expect(sketchOf(stepLesson(courseOf("ab||c"), "b", "down"))).toBe("a|b|c");
  });

  it("does nothing at the very top or the very bottom", () => {
    const top = courseOf("ab|c");
    expect(stepLesson(top, "a", "up")).toBe(top);
    expect(stepLesson(top, "c", "down")).toBe(top);
  });

  it("does not wrap round", () => {
    // A nudge is a nudge. Wrapping would move it the length of the course.
    expect(sketchOf(stepLesson(courseOf("ab|c"), "a", "up"))).toBe("ab|c");
  });

  it("steps a module", () => {
    expect(sketchOf(stepModule(courseOf("ab|c|d"), "m2", "up"))).toBe("c|ab|d");
    expect(sketchOf(stepModule(courseOf("ab|c|d"), "m2", "down"))).toBe("ab|d|c");
  });

  it("does nothing for a module already at the end it is going to", () => {
    const course = courseOf("ab|c");
    expect(stepModule(course, "m1", "up")).toBe(course);
    expect(stepModule(course, "m2", "down")).toBe(course);
  });
});

describe("whether a step would do anything", () => {
  it("answers for a lesson, counting the modules either side", () => {
    const course = courseOf("ab|c");
    expect(canStepLesson(course, "a", "up")).toBe(false);
    expect(canStepLesson(course, "b", "up")).toBe(true);
    expect(canStepLesson(course, "b", "down")).toBe(true);
    expect(canStepLesson(course, "c", "down")).toBe(false);
  });

  it("answers for a module", () => {
    const course = courseOf("ab|c");
    expect(canStepModule(course, "m1", "up")).toBe(false);
    expect(canStepModule(course, "m1", "down")).toBe(true);
    expect(canStepModule(course, "m2", "down")).toBe(false);
  });

  it("answers no for something that is not there", () => {
    expect(canStepLesson(courseOf("ab"), "zz", "up")).toBe(false);
    expect(canStepModule(courseOf("ab"), "zz", "up")).toBe(false);
  });
});

describe("saying where something landed", () => {
  /**
   * "3 of 7" is no use when a lesson can change module: the number describes
   * a list the listener was not told they had left.
   */
  it("names the module when there is more than one", () => {
    expect(describeLessonSpot(courseOf("ab|c"), "b", words, locale)).toBe("B, now 2 of 2 in Module 1.");
  });

  it("leaves the module out when there is only one", () => {
    expect(describeLessonSpot(courseOf("abc"), "b", words, locale)).toBe("B, now 2 of 3.");
  });

  it("says where a module landed", () => {
    expect(describeModuleSpot(courseOf("ab|c"), "m2", words, locale)).toBe("Module 2, now 2 of 2.");
  });

  it("says nothing about something that is not there", () => {
    expect(describeLessonSpot(courseOf("ab"), "zz", words, locale)).toBe("");
    expect(describeModuleSpot(courseOf("ab"), "zz", words, locale)).toBe("");
  });
});

describe("the order that gets sent", () => {
  it("is every module with its lesson ids, in order", () => {
    expect(orderOf(courseOf("ab|c"))).toEqual([
      { id: "m1", lessonIds: ["a", "b"] },
      { id: "m2", lessonIds: ["c"] },
    ]);
  });

  it("includes a module with nothing in it", () => {
    expect(orderOf(courseOf("ab||c"))).toEqual([
      { id: "m1", lessonIds: ["a", "b"] },
      { id: "m2", lessonIds: [] },
      { id: "m3", lessonIds: ["c"] },
    ]);
  });
});
