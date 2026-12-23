import { useEffect } from "react";
import { useI18n } from "../i18n/useI18n";

/**
 * Sets the document title while a page is mounted and puts the previous one
 * back on the way out, so a route that sets no title of its own is not left
 * wearing another page's.
 *
 * The brand is taken from the dictionary rather than from a constant: it is
 * written in the script the reader is reading — "تسجيل الدخول — محمد فايد" —
 * and the tab is as much a part of the page as the heading is.
 */
export function usePageTitle(title: string): void {
  const { t } = useI18n();
  const brand = t.common.brand;
  const separator = t.common.titleSeparator;

  useEffect(() => {
    const previous = document.title;
    document.title = `${title}${separator}${brand}`;
    return () => {
      document.title = previous;
    };
  }, [title, brand, separator]);
}
