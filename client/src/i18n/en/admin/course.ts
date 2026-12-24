/**
 * The course: its modules, its lessons, and the order they are in.
 *
 * English is the source of truth; ../../ar/admin/course.ts is its mirror.
 *
 * The announcements — "Lesson 3 of 8 in Foundations" — are read out by a
 * screen reader after a move, so they are whole sentences rather than words
 * a component glues together: the order of the parts is not the same in the
 * two languages.
 */
import { counterFor } from "../../plural";

const count = counterFor("en");

export const course = {
  title: "Course",
  loading: "Loading\u2026",
  /** "Course title · 4 modules · 18 lessons · 2 free to watch". */
  summary: (title: string, modules: string, lessons: string, free: string) =>
    `${title} · ${modules} · ${lessons} · ${free} free to watch`,
  modules: (n: number) => count(n, { one: "{n} module", other: "{n} modules" }),
  lessons: (n: number) => count(n, { one: "{n} lesson", other: "{n} lessons" }),

  noCourse:
    "There is no course on this site yet. One is created when the site is first set up, so if " +
    "you are seeing this, the database has been reset \u2014 run the seed again and it will come " +
    "back.",

  published: "Published",
  publishedOn: "Students can see the course.",
  publishedOff: "The course is off the site and nobody new can buy it.",
  isPublished: "The course is published.",
  isUnpublished: "The course is off the site.",

  addModule: "Add module",
  addLesson: "Add lesson",
  dismiss: "Dismiss",

  emptyTitle: "Start with your first module",
  emptyBody:
    "A module is a group of lessons \u2014 \u201cFoundations\u201d, \u201cAI visuals\u201d. " +
    "Lessons go inside one.",

  /** One module's card. */
  module: {
    /** Its accessible name: "Module 2: Foundations". */
    label: (number: string, title: string) => `Module ${number}: ${title}`,
    more: (title: string) => `More for ${title}`,
    rename: "Rename",
    delete: "Delete module",
    noLessons: "No lessons yet.",
  },

  lesson: {
    freePreview: "Free preview",
    /** Each switch names its lesson: seven identical ones say nothing. */
    freePreviewFor: (title: string) => `Free preview for ${title}`,
    previewOn: "Free preview on.",
    previewOff: "Free preview off.",
    edit: "Edit",
    editLesson: (title: string) => `Edit ${title}`,
    hidden: "Hidden",
    file: "file",
    files: "files",
  },

  /** The two moves, which work where dragging does not. */
  move: {
    up: (label: string) => `Move ${label} up`,
    down: (label: string) => `Move ${label} down`,
  },

  /** Read out after a move. */
  spot: {
    lesson: (title: string, place: string) => `${title}, now ${place}.`,
    lessonIn: (title: string, place: string, module: string) =>
      `${title}, now ${place} in ${module}.`,
    module: (title: string, place: string) => `${title}, now ${place}.`,
    /** "3 of 8". */
    place: (at: string, total: string) => `${at} of ${total}`,
    /** When the row has no title to name. */
    aLesson: "Lesson",
    aModule: "Module",
  },

  /** How a lesson's video is described, in one place. */
  video: {
    ready: "Ready",
    processing: "Processing",
    uploading: "Uploading",
    failed: "Video failed",
    none: "No video",
    /** "Uploading 42%". */
    withPercent: (label: string, percent: string) => `${label} ${percent}%`,
  },

  /** What went wrong, said as "nothing changed" rather than as a code. */
  notSaved: "That didn\u2019t save.",
  notSavedSilent: "That didn\u2019t save \u2014 the server didn\u2019t answer.",
  courseAsItWas: "The course is as it was.",
  orderNotSaved: "The new order wasn\u2019t saved. Put back as it was.",
  orderNotSavedOffline:
    "The new order wasn\u2019t saved \u2014 the server didn\u2019t answer. Put back as it was.",
  switchAsItWas: "The switch is as it was.",
  changedElsewhere:
    "The course changed somewhere else, so the new order wasn\u2019t saved. Here it is as it " +
    "stands now.",
  moduleNotEmpty: "That module still has lessons in it. Move or delete them first.",
  didntWork: "That didn\u2019t work.",

  /** The dialogs. */
  dialogs: {
    addModule: "Add module",
    renameModule: "Rename module",
    moduleTitle: "Module title",
    moduleTitlePlaceholder: "Foundations",
    moduleAdded: (title: string) => `${title} added.`,
    moduleRenamed: "Module renamed.",
    moduleDeleted: "Module deleted.",

    addLesson: "Add lesson",
    adding: "Adding\u2026",
    lessonTitle: "Lesson title",
    lessonTitlePlaceholder: "Your first prompt",
    lessonHint: (module: string) =>
      `It goes at the end of ${module}, hidden from students until you publish it.`,
    lessonAdded: (title: string) => `${title} added.`,

    deleteModuleTitle: "Delete this module?",
    moveLessonsFirst: "Move its lessons first",
    deleting: "Deleting\u2026",
    stillHas: (lessons: string) =>
      `still has ${lessons} in it. Move them to another module or delete them, then delete this ` +
      "one.",
    moduleEmpty: "is empty, so nothing of the course goes with it. This cannot be undone.",

    deleteLessonTitle: "Delete this lesson?",
    deleteLesson: "Delete lesson",
    lessonGoes: "goes, and so does its video",
    andItsFiles: (files: string) => ` and its ${files}`,
    cannotBeUndone: ". This cannot be undone.",
    watchedWarning: (students: string) =>
      `${students} watched part of this lesson. Their progress in it goes too.`,
    studentsWatched: (n: number) =>
      count(n, { one: "{n} student has", other: "{n} students have" }),
    files: (n: number) => count(n, { one: "{n} file", other: "{n} files" }),

    unpublishTitle: "Take the course off the site?",
    unpublish: "Unpublish",
    unpublishBody: "New visitors won\u2019t see the course and nobody new can buy it.",
    unpublishBody2:
      "Students who already have access keep everything they have \u2014 every lesson they " +
      "could watch before, they can still watch. Publishing it again puts it back on the site.",

    removeVideoTitle: "Remove this video?",
    removeVideo: "Remove video",
    removing: "Removing\u2026",
    removeVideoBody:
      "Students will no longer see this lesson: a lesson needs a video that is ready to watch " +
      "before anybody can see it, published or not.",
    removeVideoBody2:
      "The prepared video is deleted from the server and cannot be brought back. Uploading it " +
      "again means preparing it again.",
  },
};
