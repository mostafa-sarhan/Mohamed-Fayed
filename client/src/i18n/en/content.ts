/**
 * The full content page: every module, and every lesson under it.
 *
 * Two rules. **No module or lesson
 * name is here** — those are the owner's, they come from the server, and the
 * page prints them exactly as he typed them. **No figure is here** — the
 * counts and the lengths are the server's, and the functions below take them
 * already formatted and only put words round them.
 *
 * The marks beside a lesson carry words as well as a shape, because a
 * padlock, a triangle and a tick say nothing to somebody listening. Each one
 * says what it means *and what pressing it does*: "locked, opens with the
 * course" rather than "locked", because the row is a link and a reader
 * deserves to know where it goes before they follow it.
 */
export const content = {
  /** The tab's title and the line a shared link unfurls with. */
  meta: {
    title: "Course content",
    description:
      "Every module in the course and every lesson inside it, with its length — and the lessons you can watch for free.",
  },

  /** The heading, as the design writes it: a sentence, with its full stop. */
  heading: "Course content.",

  /**
   * "8 modules, 39 lessons, 6 hours 44 minutes" — under the heading.
   *
   * Each figure arrives twice, as a count and as the count formatted for this
   * language, for the same reason as everywhere else: English needs the count
   * only to choose a plural, Arabic needs it to choose between four forms,
   * and printing the raw count would skip `Intl`.
   */
  summary: (
    modules: number,
    modulesText: string,
    lessons: number,
    lessonsText: string,
    time: string,
  ) =>
    `${modulesText} ${modules === 1 ? "module" : "modules"}, ${lessonsText} ${
      lessons === 1 ? "lesson" : "lessons"
    }, ${time}`,

  /** Before the lessons are out, or measured: no length is claimed. */
  summaryNoTime: (modules: number, modulesText: string, lessons: number, lessonsText: string) =>
    `${modulesText} ${modules === 1 ? "module" : "modules"}, ${lessonsText} ${
      lessons === 1 ? "lesson" : "lessons"
    }`,
  /** Modules that have no lessons in them yet. */
  summaryModulesOnly: (modules: number, modulesText: string) =>
    `${modulesText} ${modules === 1 ? "module" : "modules"}`,

  /** On a module's own line: "6 lessons, 62 minutes", and "2 free lessons" over it. */
  lessons: (count: number, formatted: string) => `${formatted} ${count === 1 ? "lesson" : "lessons"}`,
  freeLessons: (count: number, formatted: string) =>
    `${formatted} free ${count === 1 ? "lesson" : "lessons"}`,
  /** Between the two facts on that line. */
  comma: ", ",
  /**
   * A module that has a name but nothing a student can open yet.
   *
   * The public lists keep such a module, on purpose — it shows the shape of
   * the course — but a student's own list drops it, so what the home page
   * promises and what a paying student finds were two different lists with
   * nothing to explain the gap. This is the explanation.
   */
  beingPrepared: "Still being prepared",

  /** "6 hours 44 minutes", and "44 minutes" for a course under an hour. */
  hoursAndMinutes: (
    hours: number,
    hoursText: string,
    minutes: number,
    minutesText: string,
  ) =>
    `${hoursText} ${hours === 1 ? "hour" : "hours"} ${minutesText} ${
      minutes === 1 ? "minute" : "minutes"
    }`,
  hours: (hours: number, hoursText: string) => `${hoursText} ${hours === 1 ? "hour" : "hours"}`,
  minutes: (minutes: number, minutesText: string) =>
    `${minutesText} ${minutes === 1 ? "minute" : "minutes"}`,

  /* -- the mark at the start of a row -------------------------------------- */

  marks: {
    /**
     * Read out in place of the padlock. It says where the row goes, because
     * the row is a link to the payment section and not a dead end.
     */
    locked: "Locked, opens with the course",
    /** Beside a free lesson, in place of the green triangle. */
    free: "Free, play",
    /** A lesson a student has, and has not finished. */
    play: "Play",
    /** A lesson a student has marked finished. */
    done: "Finished",
  },

  /** The word printed beside a free lesson's length, as the design has it. */
  freeWord: "Free",

  /**
   * The whole row, as one sentence, for somebody listening.
   *
   * The row holds a number, a name, a mark and a length, and a screen reader
   * reading them as four separate things makes a list of 39 lessons into 156
   * fragments. One label per row says the number, the name and what the mark
   * means, in that order.
   */
  row: (number: string, title: string, mark: string) => `${number}. ${title}, ${mark}`,

  /* -- the green box at the end -------------------------------------------- */

  /** Not drawn at all for a student who already has the course. */
  end: {
    heading: "Ready to open all of it?",
    detail: "Pay once. The lessons are yours for life.",
    join: "Join the course",
  },

  /** The film a free lesson opens under itself would not play. */
  trouble: "This lesson will not play right now.",

  /** The server did not answer. Not the same as "nothing is published". */
  failed: {
    heading: "We could not load the content.",
    detail: "Check your connection and try again.",
    again: "Try again",
  },

  /** Under the list, while nobody can buy yet and the owner can be reached. */
  soon: {
    heading: "Want to know when it opens?",
    detail: "Send us a message and we will tell you.",
  },

  /** Read out while the rows are still grey. */
  loading: "Loading the course content",
};
