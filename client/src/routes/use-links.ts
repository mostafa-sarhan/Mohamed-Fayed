import { useCallback, useMemo } from "react";
import { useLocation, useNavigate, type NavigateOptions } from "react-router-dom";
import { useI18n } from "../i18n/useI18n";
import { otherLang, type Lang } from "../i18n/lang";
import { hrefTo, sectionHref, type Query } from "./links";
import { swapLang, type PageKey } from "./paths";
import type { SectionId } from "./sections";

/**
 * The link helper: addresses in the language being read.
 *
 * `to` is for anything that renders an href, `section` for the home page's
 * anchors, and `switchTo` for the language button — which keeps the page, its
 * query and its hash, and changes only the first segment.
 */
export function useLinks() {
  const { lang } = useI18n();
  const location = useLocation();

  const to = useCallback(
    (page: PageKey, query?: Query, hash?: string) => hrefTo(lang, page, query, hash),
    [lang],
  );

  const section = useCallback((id: SectionId) => sectionHref(lang, id), [lang]);

  /**
   * The same page in the other language, query and hash intact.
   *
   * Built from the live location rather than from a page key, because the
   * switch has to work on every address — including one carrying a reset
   * token, and including the catch-all.
   */
  const switchTo = useCallback(
    (next: Lang) => `${swapLang(location.pathname, next)}${location.search}${location.hash}`,
    [location.pathname, location.search, location.hash],
  );

  return useMemo(
    () => ({ lang, other: otherLang(lang), to, section, switchTo }),
    [lang, to, section, switchTo],
  );
}

/**
 * The navigation helper: the same addresses, for a move made in code rather
 * than by following a link.
 */
export function useGo() {
  const { lang } = useI18n();
  const navigate = useNavigate();

  return useCallback(
    async (page: PageKey, query?: Query, options?: NavigateOptions): Promise<void> => {
      await navigate(hrefTo(lang, page, query), options);
    },
    [lang, navigate],
  );
}
