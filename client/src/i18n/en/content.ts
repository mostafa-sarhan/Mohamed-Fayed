/**
 * The full content page: every module, and every lesson under it.
 *
 * The same two rules as the course page's dictionary. **No module or lesson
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

  /** Before a lesson has a measured length there is nothing honest to add. */
  summaryModulesOnly: (modules: number, modulesText: string) =>
    `${modulesText} ${modules === 1 ? "module" : "modules"}`,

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

  /* -- when there is nothing to show --------------------------------------- */

  /**
   * The course is not published, or the server did not answer.
   *
   * One sentence and a way back, rather than an empty page: from here the two
   * look the same, and in both cases the honest thing to say is that the
   * lessons are not listed yet and the course page is where to go.
   */
  empty: {
    heading: "The lessons are not listed yet.",
    detail: "The course page has what there is, and the modules it covers.",
    back: "Go to the course page",
  },

  /** Read out while the rows are still grey. */
  loading: "Loading the course content",
};
