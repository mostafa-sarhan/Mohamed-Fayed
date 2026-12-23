import { useEffect } from "react";

/**
 * Asks search engines to leave this page out while it is mounted.
 *
 * The dashboard's door is not secret — the guard is what protects it — but
 * there is nothing here anyone is meant to find by searching, and a sign-in
 * form indexed under the course's own name is a page people land on by
 * mistake. The holding page does the same thing for the same reason.
 *
 * A single-page app has one `index.html` and so one static `<head>`, which is
 * why this is a tag added and removed at runtime rather than markup.
 */
export function useRobotsNoindex(): void {
  useEffect(() => {
    const meta = document.createElement("meta");
    meta.name = "robots";
    meta.content = "noindex";
    document.head.appendChild(meta);

    return () => {
      meta.remove();
    };
  }, []);
}
