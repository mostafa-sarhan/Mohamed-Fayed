import { useEffect } from "react";
import { useI18n } from "../i18n/useI18n";

/**
 * A page's own title with the brand after it: "Refund policy — Mohamed Fayed".
 *
 * The brand is taken from the dictionary rather than from a constant: it is
 * written in the script the reader is reading — "تسجيل الدخول — محمد فايد" —
 * and the tab is as much a part of the page as the heading is.
 *
 * Exported because `usePageMeta` needs the same sentence for `og:title`, and
 * a second copy of this line is how the tab and a pasted link start
 * disagreeing about what the page is called.
 */
export function useBrandedTitle(title: string): string {
  const { t } = useI18n();
  return `${title}${t.common.titleSeparator}${t.common.brand}`;
}

/**
 * Sets the document title while a page is mounted and puts the previous one
 * back on the way out, so a route that sets no title of its own is not left
 * wearing another page's.
 *
 * The tab and nothing else. A page that also wants a description and the
 * tags a pasted link unfurls with wants `usePageMeta`, which sets the title
 * itself — the two are never both used on one page.
 */
export function usePageTitle(title: string): void {
  const full = useBrandedTitle(title);

  useEffect(() => {
    const previous = document.title;
    document.title = full;
    return () => {
      document.title = previous;
    };
  }, [full]);
}
