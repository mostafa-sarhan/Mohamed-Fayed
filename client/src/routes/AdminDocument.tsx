import { useEffect, type ReactNode } from "react";
import { ADMIN_LANG, dirOf } from "../i18n/lang";

/**
 * Marks the document as the dashboard's.
 *
 * The dashboard is English, left to right, and keeps the palette it already
 * had — `data-area` is what tokens.css reads to decide which of the two
 * palettes applies, and the inline script in index.html has already set all
 * three before first paint. This only covers the case that script cannot:
 * arriving at /admin without a page load.
 *
 * It sits in the route element rather than inside AdminApp so that the
 * dashboard's own chunk is untouched by any of this.
 */
export function AdminDocument({ children }: { children: ReactNode }) {
  useEffect(() => {
    const root = document.documentElement;
    root.lang = ADMIN_LANG;
    root.dir = dirOf(ADMIN_LANG);
    root.dataset["area"] = "admin";
  }, []);

  return <>{children}</>;
}
