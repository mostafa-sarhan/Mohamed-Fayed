/**
 * The home-page editor.
 *
 * English is the source of truth; ../../ar/admin/home.ts is its mirror.
 *
 * A note on the two languages in play here. The dashboard is read in one of
 * them, and the page being edited is written in both — so "English" and
 * "العربية" on the language tabs name the *content's* language and are not
 * translated: each one is written in the language it stands for, as it is on
 * the public site's own switch.
 */
export const home = {
  title: "Home page",
  subtitle: "What visitors see before they sign up. Both languages, side by side with the page.",
  notSaved: "Not saved",
  loading: "Loading\u2026",
  preview: "The page, as it would be",
  languageTabs: "Language",
  nothingHere: "Nothing here yet.",
  nothingInOther: "Nothing in the other language yet.",

  /** "3 films", for the sentence about the dark scene. */
  filmCount: (n: number) => `${new Intl.NumberFormat("en-GB").format(n)} film${n === 1 ? "" : "s"}`,
  sceneMarked: (marked: string, total: string) =>
    `${marked} of ${total} marked for the dark scene.`,
  sceneMustBe: (total: string) => ` The page cannot be saved until it is exactly ${total}.`,

  /** The cards, in the order the page has them. */
  opening: {
    title: "The opening",
    kicker: "Line above the headline",
    headline: "Headline",
    headlineHint:
      "One line per line. Where it breaks is a decision, not an accident of width.",
    under: "Line under it (optional)",
    joinButton: "The join button",
  },

  work: {
    title: "The work",
    note: (films: string) => `The dark scene lights up ${films}. Drag to reorder.`,
    untitled: "Untitled film",
    caption: "Caption",
    showOnPage: "Show on the page",
    inScene: "In the dark scene",
    lead: "Line above the films",
    add: "Add a film",
    preparing: "Preparing this film\u2026",
    delete: "Remove this film",
  },

  mentor: {
    title: "The mentor",
    name: "Name",
    nameHint: "One line per line, as the design breaks it.",
    role: "What they do (optional)",
    about: "About them (optional)",
  },

  marks: {
    title: "Client marks",
    note: "Drag to reorder.",
    untitled: "Untitled",
    whose: "Whose mark it is",
    showOnPage: "Show on the page",
    add: "Add a mark",
    delete: "Remove this mark",
  },

  /** The two panels under the films. */
  audiences: {
    title: "Who it is for",
    note: "Two panels, side by side on the page.",
    heading: "Heading",
    body: "What it says",
    first: "First panel",
    second: "Second panel",
  },

  /** The two figures beside the mentor. */
  numbers: {
    title: "The two figures",
    note: "Shown beside the mentor. Leave the number empty to drop one.",
    value: "The number",
    suffix: "After it",
    suffixHint: "A plus sign, usually. Left as it is in both languages.",
    label: "What it counts",
    first: "First figure",
    second: "Second figure",
  },

  questions: {
    title: "Questions",
    note: "Drag to reorder.",
    add: "Add a question",
    delete: "Remove this question",
    untitled: "Untitled question",
    question: "Question",
    answer: "Answer",
    showOnPage: "Show on the page",
  },

  footer: {
    title: "The footer",
    description: "What the site is, in a sentence",
  },

  /** What stops the page being saved. */
  missing: {
    kicker: "the opening line",
    headline: "the headline",
    joinButton: "the join button",
    mentorName: "the mentor\u2019s name",
    footerDescription: "the footer description",
    emptyBoth: (what: string) => `${what} is empty in both languages.`,
    emptyEnglish: (what: string) => `${what} is empty in English.`,
    emptyArabic: (what: string) => `${what} is empty in Arabic.`,
    filmCaption: "A film has no caption in one of the languages.",
    filmNeedsFile: "A film has been added with no video chosen.",
    logoNeedsFile: "A client mark has been added with no picture chosen.",
    questionWording: "A question is missing its wording in one of the languages.",
    sceneCount: (wanted: string, marked: string) =>
      `The dark scene lights up exactly ${wanted} films; ${marked} are marked.`,
  },

  /** Choosing, sending and failing to send a file. */
  upload: {
    choose: "Choose a file",
    drop: "or drop one here",
    sending: (percent: string) => `Sending\u2026 ${percent}`,
    cancel: "Stop sending",
    retry: "Try again",
    replace: "Replace",
    remove: "Remove",
    film: "Film",
    trailer: "The trailer",
    poster: "The still over the trailer",
    photo: "The mentor\u2019s photo",
    logo: "A client\u2019s mark",
    pictureHint: "PNG, JPEG or WebP, up to 10 MB.",
    filmHint: "MP4, MOV, M4V, WebM or MKV.",
    failed: "That didn\u2019t send.",
    stopped: "Stopped.",
  },

  savedElsewhere: "This page was saved somewhere else while you had it open. Reload to see it.",
  notSavedTryAgain: "That didn\u2019t save. Try again.",
};
