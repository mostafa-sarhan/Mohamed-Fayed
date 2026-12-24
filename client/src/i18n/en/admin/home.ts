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
  },

  questions: {
    title: "Questions",
    note: "Drag to reorder.",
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
    questionWording: "A question is missing its wording in one of the languages.",
    sceneCount: (wanted: string, marked: string) =>
      `The dark scene lights up exactly ${wanted} films; ${marked} are marked.`,
  },

  savedElsewhere: "This page was saved somewhere else while you had it open. Reload to see it.",
  notSavedTryAgain: "That didn\u2019t save. Try again.",
};
