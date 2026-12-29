/**
 * The home-page editor.
 *
 * English is the source of truth; ../../ar/admin/home.ts is its mirror.
 *
 * A note on the two languages in play here. The dashboard is read in one of
 * them, and the page being edited is written in both — so "English" and
 * "العربي" on the language tabs name the *content's* language and are not
 * translated: each one is written in the language it stands for, as it is on
 * the public site's own switch.
 */
import { counterFor } from "../../plural";

const count = counterFor("en");

export const home = {
  title: "Home page",
  subtitle: "Edit here and watch it change beside you. Visitors see it once you save.",
  notSaved: "Not saved",
  loading: "Loading\u2026",
  languageTabs: "Language",
  somethingEmpty: "Something in it is empty",
  /**
   * Shown under an Arabic box that holds no Arabic letters.
   *
   * A notice, not an error: it does not block saving and nothing is changed
   * for him. Some boxes are meant to hold Latin text — a brand, a handle —
   * and only he knows which. The live site has this today: the Arabic
   * mentor's name is saved as "Mohamed Fayed", so the Arabic home page
   * introduces him in English with nothing in the dashboard to say so.
   */
  noArabicHere: "This is the Arabic box, and there is no Arabic in it.",

  preview: {
    title: "The page",
    inArabic: "The Arabic page",
    inEnglish: "The English page",
    computer: "Computer",
    phone: "Phone",
    width: "Preview width",
  },

  shown: (n: number) => count(n, { one: "{n} showing", other: "{n} showing" }),
  move: (name: string) => `Move ${name}. Use the up and down arrow keys.`,
  moved: (name: string, place: string) => `${name} is now number ${place}.`,

  opening: {
    title: "Top of the page",
    note: "Trailer and headline",
    trailer: "The trailer",
    trailerNone: "A picture for now. Upload the video and it starts by itself.",
    trailerOn: "Starts by itself, silently. A press turns the sound on.",
    upload: "Upload the trailer",
    replace: "Change the trailer",
    remove: "Remove it",
    still: "Change its picture",
    headline: "Headline",
    headlineHint: "One line per line",
    under: "The text beside it",
    joinButton: "The join button",
  },

  work: {
    title: "Work videos",
    hint: "The star puts a video in the big scene; three have one. Drag to reorder, and press a video\u2019s picture to change it.",
    add: "Upload a new video",
    untitled: "Untitled video",
    caption: "Video name",
    change: (name: string) => `Change the video: ${name}`,
    star: (name: string) => `${name}: in the big scene`,
    starred: "Put the star on another video and it takes this one\u2019s place.",
    hide: (name: string) => `${name}: showing. Press to hide it.`,
    show: (name: string) => `${name}: hidden. Press to show it.`,
    hideStarred: "This one is in the big scene. Put the star on another first.",
    atLeast: "At least three videos have to stay on the page.",
    delete: (name: string) => `Delete ${name}`,
    deleteTitle: "Delete this video?",
    deleteBody: "It leaves the page once you save.",
    added: "Your video is first in the list. Give it a name in both languages.",
    lead: "The text above the videos",
  },

  audiences: {
    title: "Who it\u2019s for",
    note: "Two short texts",
    firstHeading: "First heading",
    firstBody: "First text",
    secondHeading: "Second heading",
    secondBody: "Second text",
  },

  mentor: {
    title: "About you",
    note: "Photo, text and numbers",
    photo: "Your photo",
    photoHint: "A dark background looks best",
    changePhoto: "Change the photo",
    name: "Name",
    about: "About you",
    firstNumber: "First number",
    secondNumber: "Second number",
    counts: "What it counts",
  },

  marks: {
    title: "Client logos",
    hint: "Press a logo to hide or show it. White on a clear background looks best.",
    add: "Add a logo",
    press: (name: string) => `Show ${name} on the page`,
    untitled: "Untitled logo",
    delete: (name: string) => `Delete ${name}`,
    deleteTitle: "Delete this logo?",
    deleteBody: "It leaves the page once you save.",
  },

  questions: {
    title: "Questions",
    count: (n: number) => count(n, { one: "{n} question", other: "{n} questions" }),
    number: (n: string) => `Question ${n}`,
    question: "Question",
    answer: "Answer",
    add: "New question",
    delete: (name: string) => `Delete ${name}`,
    deleteTitle: "Delete this question?",
    deleteBody: "It goes from both languages.",
  },

  /** Where the parts that are not here are edited. */
  elsewhere: {
    before: "Module names come from ",
    course: "Course",
    between: ", and the price from ",
    settings: "Settings",
  },

  /** What stops the page being saved. */
  missing: {
    kicker: "the opening line",
    headline: "the headline",
    joinButton: "the join button",
    mentorName: "your name",
    footerDescription: "the footer description",
    emptyBoth: (what: string) => `${what} is empty in both languages.`,
    emptyEnglish: (what: string) => `${what} is empty in English.`,
    emptyArabic: (what: string) => `${what} is empty in Arabic.`,
    boxInEnglish: "There\u2019s an empty box in English. Fill it in, then save.",
    boxInArabic: "There\u2019s an empty box in Arabic. Fill it in, then save.",
    filmCaption: "A video has no name in one of the languages.",
    filmNeedsFile: "A video has been added with no file chosen.",
    filmFailed: "One of the videos couldn\u2019t be read. Change it or delete it, then save.",
    logoNeedsFile: "A logo has been added with no picture chosen.",
    questionWording: "A question is missing its wording in one of the languages.",
    sceneCount: (wanted: string, marked: string) =>
      `The big scene takes exactly ${wanted} videos; ${marked} have a star.`,
  },

  /** Choosing, sending and failing to send a file. */
  upload: {
    sending: (percent: string) => `Uploading ${percent}`,
    cancel: "Cancel",
    retry: "Try again",
    preparing: (percent: string) => `Getting it ready ${percent}. You can save now.`,
    unreadable: "This video couldn\u2019t be read. Try an MP4.",
    wrongFilm: "Choose a video: MP4, MOV, M4V, WebM or MKV.",
    wrongPicture: "Choose a picture: PNG, JPEG or WebP.",
    pictureTooLarge: "That picture is over 10 MB. Choose a smaller one.",
    filmTooLarge: "That video is over 2 GB. Choose a smaller one.",
    noTools: "Videos can\u2019t be prepared on this server yet.",
    failed: "That didn\u2019t upload.",
    stopped: "Stopped.",
    done: "Uploaded. Save so visitors see it.",
  },

  leave: {
    title: "Leave without saving?",
    body: "The home page has changes you haven\u2019t saved. Leaving now loses them.",
    stay: "Stay here",
    go: "Leave",
  },

  saved: "Saved. Visitors see it now.",
  savedElsewhere: "This page was saved somewhere else while you had it open. Reload to see it.",
  notSavedTryAgain: "That didn\u2019t save. Try again.",
};
