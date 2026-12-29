import { useEffect, useMemo, type ReactNode } from "react";
import { DICTIONARIES } from "./dictionaries";
import { dirOf, localeOf, type Lang } from "./lang";
import { LanguageContext, type LanguageValue } from "./LanguageContext";
import { rememberLang } from "./storage";

/**
 * Holds the language of everything under it, and keeps the document in step.
 *
 * The language comes from the address rather than from state: it is in the
 * first segment of every public route, so the page someone opened, the one
 * they bookmarked and the one they came back to are the same page in the same
 * language, and the back button moves between languages the way it moves
 * between pages.
 *
 * The inline script in index.html has already set `lang` and `dir` on <html>
 * from that same segment, before first paint. This effect is what keeps them
 * right afterwards, when the router changes the address without the document
 * being reloaded.
 */
export function LanguageProvider({ lang, children }: { lang: Lang; children: ReactNode }) {
  useEffect(() => {
    const root = document.documentElement;
    root.lang = lang;
    root.dir = dirOf(lang);
    // Which of the two palettes tokens.css applies. The public site has its
    // own; the dashboard keeps the one it already had.
    root.dataset["area"] = "site";
    // So "/" and the old language-less addresses send this visitor back here
    // next time. Storage may be blocked, in which case this does nothing and
    // the visit carries on.
    rememberLang(lang);
  }, [lang]);

  const value = useMemo<LanguageValue>(
    () => ({
      lang,
      dir: dirOf(lang),
      locale: localeOf(lang),
      t: DICTIONARIES[lang],
      // The site's language is its address, so its switch is a link and
      // there is nothing here to call. See LanguageValue.setLang.
      setLang: () => {
        /* The address decides, in LanguageRoute. */
      },
    }),
    [lang],
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}
