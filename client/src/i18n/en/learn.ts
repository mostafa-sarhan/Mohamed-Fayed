/**
 * The student's course: the lesson list, the player and what it says when
 * something goes wrong.
 *
 * Nothing here ever shows a student's name. The only thing on a student's
 * screen that identifies them is their email address, and the one place it
 * appears is the mark over the picture.
 */
export const learn = {
  title: "The course",
  /** The bar across the top of the course. */
  progress: (percent: number) => `${percent}% done`,
  lessonsDone: (done: number, total: number) => `${done} of ${total} lessons`,
  contents: "Course content",
  /* `number` arrives already written — "00", "07", "11" — from
     features/course/numbering, which is what numbers the modules on the
     course page too. The two lists must agree. */
  moduleLabel: (number: string, done: number, total: number) =>
    `Module ${number}, ${done} of ${total}`,
  myAccount: "My account",

  lesson: {
    about: "About this lesson",
    files: "Lesson files",
    previous: "Previous",
    /**
     * Where "next" goes on the last lesson there is.
     *
     * It used to go nowhere: a grey box saying "Next" that could not be
     * pressed, at the exact moment somebody had finished everything
     * available. The course page is where they belong — it is the one that
     * says how far through they are and what is left.
     */
    backToCourse: "Back to the course",
    next: "Next",
    markFinished: "Mark as finished",
    markUnfinished: "Finished",
    saving: "Saving…",
    help: "Need help?",
    /** Said once, over a lesson that has never been opened. */
    welcome: "Welcome. This is your first lesson.",
  },

  player: {
    label: "Lesson video",
    play: "Play",
    pause: "Pause",
    seek: "Position in the video",
    speed: "Speed",
    quality: "Quality",
    auto: "Auto",
    mute: "Mute",
    unmute: "Unmute",
    fullScreen: "Full screen",
    exitFullScreen: "Leave full screen",
  },

  trouble: {
    retry: "Try again",
    network: {
      title: "The video stopped loading.",
      detail: "Your place is saved. Check your connection and try again.",
    },
    format: {
      title: "This browser cannot play the video.",
      detail: "Try a different browser, or open the course on your phone.",
    },
    access: {
      title: "This course is no longer open on this account.",
      detail: "If you think this is a mistake, message us and we will look into it.",
    },
  },

  /** What the course says before there is anything in it. */
  empty: {
    title: "The first lessons are on their way.",
    detail: "Nothing is ready to watch yet. We will email you the moment it is.",
  },

  /** Somebody who is signed in but has not bought the course. */
  notEnrolled: {
    title: "You do not have the course yet.",
    detail: "Join the course to watch the lessons.",
    action: "Join the course",
  },
};
