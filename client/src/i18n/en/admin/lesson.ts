/**
 * One lesson: its text, its video and its files.
 *
 * English is the source of truth; ../../ar/admin/lesson.ts is its mirror.
 *
 * Two sentences here relay the server's own wording — the video size limit
 * and the disk-space refusal both arrive as finished English sentences with
 * figures in them. English passes them through; Arabic says the same thing
 * without the figures, because the server sends no code to rebuild them from.
 */
import { counterFor } from "../../plural";

const count = counterFor("en");

export const lesson = {
  heading: "Lesson",
  loading: "Loading\u2026",
  notFound: "Lesson not found",
  notFoundBody:
    "There is no lesson with that address. It may have been deleted, or the link may be out of " +
    "date.",
  /** Named, because the sidebar has a "Course" link too. */
  backLabel: "Back to the course",
  back: "\u2190 Course",

  /** "Module 2 · Foundations · lesson 3". */
  where: (moduleNumber: string, moduleTitle: string, lessonNumber: string) =>
    `Module ${moduleNumber} · ${moduleTitle} · lesson ${lessonNumber}`,

  deleteLesson: "Delete lesson",
  saveChanges: "Save changes",
  saved: "Saved.",
  notSaved: "That didn\u2019t save.",
  notSavedSwitch: "That didn\u2019t save, so the switch is as it was.",
  didntWork: "That didn\u2019t work.",
  needsTitle: "A lesson needs a title.",

  title: "Title",
  description: "What the student will learn",
  optional: "(optional)",
  module: "Module",
  movingIt: "Moving it puts it at the end of that module.",

  published: "Published",
  publishedNote: "Students can see this lesson once its video is ready.",
  isPublished: "Published.",
  isHidden: "Hidden from students.",
  freePreview: "Free preview",
  freePreviewNote: "Anyone can watch this lesson before paying.",
  previewOn: "Free preview on.",
  previewOff: "Free preview off.",

  /** Why students cannot see it yet, when that is the case. */
  hidden: {
    unpublished: "Students can\u2019t see this lesson because it isn\u2019t published.",
    no_video:
      "Students can\u2019t see this lesson yet: it has no video. Publishing it now is fine \u2014 " +
      "it appears as soon as the video is ready.",
    video_not_ready: "Students can\u2019t see this lesson yet: its video is still being processed.",
  },

  /** Leaving with something unfinished. */
  leave: {
    unsavedTitle: "Leave without saving?",
    uploadingTitle: "Leave while a file is uploading?",
    stay: "Stay here",
    go: "Leave",
    unsavedBody: "This lesson has changes that haven\u2019t been saved. Leaving now loses them.",
    uploadingBody: (name: string) =>
      `${name} hasn\u2019t finished uploading. Leaving now cancels it, and nothing is saved.`,
    closingTab: "A video is still uploading. Closing this tab will stop it.",
  },

  /** -- the files card ----------------------------------------------- */
  files: {
    title: "Files for this lesson",
    add: "Add file",
    choose: "Choose a file to add to this lesson",
    full: (most: string) =>
      `This lesson has the most files it can have (${most}). Remove one to add another.`,
    uploadingLabel: (name: string) => `Uploading ${name}`,
    remove: "Remove",
    removeFile: (title: string) => `Remove ${title}`,
    added: (name: string) => `${name} added.`,
    removed: (title: string) => `${title} removed.`,
    notRemoved: "That file wasn\u2019t removed.",
    empty:
      "Nothing yet. Worksheets, prompt templates, reference packs \u2014 anything a student " +
      "should be able to download.",

    /** Why a file was refused. */
    failures: {
      tooLarge: (name: string, mb: string) =>
        `${name} is over ${mb} MB, which is the largest a file can be.`,
      typeRefused: (name: string, allowed: string) =>
        `${name} isn\u2019t a kind of file students can be given. Allowed: ${allowed}.`,
      contentMismatch: (name: string) =>
        `${name} isn\u2019t really the kind of file its name says it is.`,
      tooMany: (most: string) =>
        `This lesson already has ${most} files, which is the most it can have.`,
      noName: "That file has no name the server could read.",
      lessonGone: "This lesson is no longer there, so the file wasn\u2019t saved.",
      cancelled: (name: string) => `${name} was cancelled.`,
      unreachable: (name: string) =>
        `${name} couldn\u2019t be uploaded \u2014 the server didn\u2019t answer.`,
      generic: (name: string) => `${name} could not be uploaded.`,
    },
  },

  /** -- the video card ------------------------------------------------ */
  video: {
    title: "Video",
    choose: "Choose a video file",
    dragHere: "Drag a video here",
    formats: "MP4, MOV, M4V, WebM or MKV.",
    chooseFile: "Choose file",
    replace: "Replace",
    removeVideo: "Remove video",
    removed: "The video has been removed.",
    /** The fallback name, before the server has said what it is called. */
    yourVideo: "Your video",
    playerLabel: (title: string) => `Video for ${title}`,
    /** What the browser falls back to, and what it says when it gives up. */
    noPlayer: "Your browser cannot play this video.",
    cannotPlay: "This video could not be played in this browser.",
    stillPlayingLabel: (title: string) => `The video currently on ${title}`,
    stillPlaying:
      "Students are still watching the video that is on the lesson now. It stays until the new " +
      "one is ready.",

    notAVideo: (name: string) => `${name} is not a kind of video this site can prepare.`,
    partWay: (name: string) =>
      `This lesson is part-way through uploading \u201c${name}\u201d. Choose that same file to ` +
      "carry on, or cancel it first.",

    /** The pill. */
    paused: "Paused",
    reconnecting: "Reconnecting",
    uploadFailed: "Upload failed",

    /** The states under it. */
    keepTabOpen: "Keep this tab open until it finishes.",
    nothingLost: (why: string) => `${why} Nothing has been lost \u2014 it will carry on from here.`,
    retrying: (seconds: string, attempt: string) =>
      `Connection lost. Trying again in ${seconds}s (attempt ${attempt}).`,
    preparing: "Preparing it for streaming. You can leave this page; it carries on.",
    couldNotPrepare: "This video could not be prepared.",
    resume: "Resume",
    tryAgain: "Try again",
    clear: "Clear",
    cancelUpload: "Cancel the upload",
    chooseTheFile: "Choose the file",
    alreadyOnServer: (percent: string, size: string) =>
      `${percent}% of ${size} is already on the server. Choose the same file again to carry on ` +
      "from there.",
    uploadingLabel: (name: string) => `Uploading ${name}`,
    preparingLabel: (name: string) => `Preparing ${name}`,

    /** The engine's own two words for why it stopped. */
    connectionDropping: "The connection keeps dropping.",
    cancelled: "Cancelled.",

    /** Why an upload was refused. */
    failures: {
      toolsMissing:
        "This server cannot prepare videos yet \u2014 ffmpeg is not installed on it. Everything " +
        "else still works.",
      /** The server's sentence, which carries the limit. */
      tooLarge: (serverSaid: string) => serverSaid,
      typeRefused: (name: string) =>
        `${name} is not a kind of video this site can prepare. Use MP4, MOV, M4V, WebM or MKV.`,
      notAVideo: (name: string) =>
        `${name} does not contain a video the server could read. It may be damaged.`,
      checkFailed: (name: string) =>
        `The server couldn\u2019t check ${name} just now. Nothing has been lost \u2014 the whole ` +
        "file is on the server. Try again in a few minutes.",
      /** The server's sentence, which carries the figures. */
      notEnoughSpace: (serverSaid: string) => serverSaid,
      uploadInProgress: "This lesson already has a different video uploading. Cancel that one first.",
      uploadGone:
        "This upload is no longer on the server. It may have expired, or been cancelled in " +
        "another tab.",
      lessonGone: "This lesson is no longer there, so the video wasn\u2019t saved.",
      chunkTooLarge: "The browser sent more than the server takes in one piece.",
      cancelled: (name: string) => `${name} was cancelled.`,
      unreachable: (name: string) =>
        `${name} couldn\u2019t be uploaded \u2014 the server didn\u2019t answer.`,
      generic: (name: string) => `${name} could not be uploaded.`,
    },

    /** How long is left, rounded up and deliberately vague. */
    lessThanAMinute: "less than a minute left",
    minutesLeft: (n: number) =>
      count(n, { one: "about {n} minute left", other: "about {n} minutes left" }),
    hoursLeft: (n: number) =>
      count(n, { one: "about {n} hour left", other: "about {n} hours left" }),
  },
};
