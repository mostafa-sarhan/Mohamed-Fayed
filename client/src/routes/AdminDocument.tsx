import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { DICTIONARIES } from "../i18n/dictionaries";
import { dirOf, localeOf, type Lang } from "../i18n/lang";
import { LanguageContext, type LanguageValue } from "../i18n/LanguageContext";
import { preferredAdminLang, rememberAdminLang } from "../i18n/storage";

/**
 * The dashboard's language, direction and palette.
 *
 * This is the dashboard's `LanguageProvider`, and it differs from the site's
 * in exactly one way: there is no language in the address to read it from.
 * Dashboard addresses are bookmarked, reloaded and pasted into support
 * replies, and adding a segment to them would break every one that exists —
 * so the choice lives in this browser instead, and the switch in the top bar
 * calls `setLang` rather than following a link.
 *
 * The inline script in index.html has already set `lang`, `dir`, `data-theme`
 * and `data-area` from that same remembered value before the first paint, so
 * there is no frame drawn in the wrong language or the wrong direction. The
 * effect below is what keeps them right afterwards, when the switch moves
 * without the document being reloaded.
 *
 * It sits in the route element, outside the lazy chunk, so the dashboard's
 * own code is untouched by any of it — and so a test that mounts `AdminApp`
 * directly gets the English fallback context rather than this. See
 * `FALLBACK_LANG`.
 */
export function AdminDocument({ children }: { children: ReactNode }) {
  // Read once, at mount. The inline script has already applied the same
  // answer to the document, so this is only React catching up with it.
  const [lang, setLangState] = useState<Lang>(() => preferredAdminLang());

  useEffect(() => {
    const root = document.documentElement;
    root.lang = lang;
    root.dir = dirOf(lang);
    // Which of the two palettes tokens.css applies. The dashboard keeps the
    // one it has always had, in either language.
    root.dataset["area"] = "admin";
  }, [lang]);

  const setLang = useCallback((next: Lang): void => {
    setLangState(next);
    // Storage may be blocked — private mode, a sandboxed frame — in which
    // case this visit still switches and the next one starts in Arabic.
    rememberAdminLang(next);
  }, []);

  const value = useMemo<LanguageValue>(
    () => ({
      lang,
      dir: dirOf(lang),
      locale: localeOf(lang),
      t: DICTIONARIES[lang],
      setLang,
    }),
    [lang, setLang],
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}
