import { useCallback } from "react";
import { useLocation } from "react-router-dom";
import { useI18n } from "../../i18n/useI18n";
import { pagePath } from "../../routes/paths";
import type { SectionId } from "../../routes/sections";
import { useLinks } from "../../routes/use-links";

/**
 * Where a navigation link goes, which depends on the page it is drawn on.
 *
 * Everywhere on the site, these five links are sections of the home page.
 * On the course page two of them are not: the whole curriculum is on that
 * page, and so is the price, so "Curriculum" and "Pricing" should move down
 * it rather than carry somebody away to a shorter version of what they are
 * already reading. The other three have no counterpart there and still go
 * home.
 *
 * It is one hook rather than a prop threaded through the navbar because the
 * desktop bar, the phone sheet and the curriculum menu all need the same
 * answer, and three places working it out separately is three places to
 * forget.
 */
export function useNavTarget(): {
  /** Where this link goes from here. */
  target: (id: SectionId) => string;
  /** True on the course page, where the curriculum needs no menu. */
  onCoursePage: boolean;
} {
  const { lang } = useI18n();
  const { section } = useLinks();
  const { pathname } = useLocation();

  const onCoursePage = pathname === pagePath(lang, "course");

  const target = useCallback(
    (id: SectionId): string => {
      if (!onCoursePage) return section(id);
      if (id === "course") return `${pagePath(lang, "course")}#lessons`;
      if (id === "price") return `${pagePath(lang, "course")}#pay`;
      return section(id);
    },
    [onCoursePage, lang, section],
  );

  return { target, onCoursePage };
}
