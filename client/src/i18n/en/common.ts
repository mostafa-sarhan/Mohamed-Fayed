/**
 * Wording shared by more than one area, and the few strings the chrome itself
 * needs. English is the source of truth: every type in src/i18n is derived
 * from this folder, so a key added here must be added to ar/ before the
 * project will typecheck.
 */
export const common = {
  /** The name is a name: it is not translated, only written in each script. */
  brand: "Mohamed Fayed",

  /** Document titles read "Sign in — Mohamed Fayed". */
  titleSeparator: " — ",

  /** The password field's reveal button. */
  show: "Show",
  hide: "Hide",

  /** The theme switch, in the bar and in both menus. */
  darkTheme: "Dark theme",
  darkThemeShort: "Dark",

  /**
   * The language switch. `label` is read out; `short` is what is drawn in the
   * 44px button — the name of the language being offered, in that language.
   */
  languageLabel: { ar: "العربية", en: "English" },
  languageShort: { ar: "ع", en: "En" },
  languageRowLabel: "Language",

  /** In place of a page whose content could not be fetched. */
  notLoaded: "The page did not load.",
  tryAgain: "Try again",

  cancel: "Cancel",
  continue: "Continue",
  /** The way out of a page that is not part of a journey. */
  back: "Back",
  backToTop: "Back to top",
  comingSoon: {
    title: "Coming soon",
    heading: "Coming soon",
    body: "A course on AI visuals and AI video. Opening soon.",
    /** Read out in place of the spinner, which is the only thing moving. */
    spinnerLabel: "Opening soon",
  },

  openMenu: "Menu",
  closeMenu: "Close menu",
  mainNavLabel: "Main",
};
