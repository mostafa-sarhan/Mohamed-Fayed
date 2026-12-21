import { useEffect } from "react";
import { BRAND_NAME } from "../components/layout/nav-links";

/**
 * Sets the document title while a page is mounted and puts the previous one
 * back on the way out, so a route that sets no title of its own is not left
 * wearing another page's.
 */
export function usePageTitle(title: string): void {
  useEffect(() => {
    const previous = document.title;
    document.title = `${title} — ${BRAND_NAME}`;
    return () => {
      document.title = previous;
    };
  }, [title]);
}
