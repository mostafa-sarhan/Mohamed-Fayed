import { createContext } from "react";
import { FALLBACK_LANG, dirOf, localeOf, type Dir, type Lang } from "./lang";
import { DICTIONARIES } from "./dictionaries";
import type { Dictionary } from "./types";

export type LanguageValue = {
  lang: Lang;
  dir: Dir;
  /** For Intl. Arabic asks for Latin digits; see localeOf. */
  locale: string;
  /** The dictionary for this language. */
  t: Dictionary;
  /**
   * Switches language where there is no address to do it.
   *
   * The public site has no use for this: its language is the first segment
   * of the route, so its switch is a link and going there is what changes
   * the language. The dashboard's addresses carry no language — they are
   * bookmarked and pasted into support replies as they are — so its switch
   * calls this instead, and `AdminDocument` remembers the answer.
   *
   * Outside a provider it does nothing, which is the honest answer: there is
   * no language state above to change.
   */
  setLang: (lang: Lang) => void;
};

/**
 * English, and a real dictionary rather than a throwing stub.
 *
 * Nothing a person reads is drawn from here. Every page of the site has
 * `LanguageProvider` above it and every page of the dashboard has
 * `AdminDocument`, so this value is reached only by a component mounted on
 * its own — which in practice means one mounted by a test. English is the
 * right answer for that: it is the language those assertions are written in,
 * and it keeps a bare mount from depending on what some other test left in
 * localStorage.
 */
export const LanguageContext = createContext<LanguageValue>({
  lang: FALLBACK_LANG,
  dir: dirOf(FALLBACK_LANG),
  locale: localeOf(FALLBACK_LANG),
  t: DICTIONARIES[FALLBACK_LANG],
  setLang: () => {
    /* No provider above: there is no language state to change. */
  },
});
