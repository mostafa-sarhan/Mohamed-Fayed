import { useEffect, useState } from "react";

/**
 * Whether the page's footer is on screen.
 *
 * The floating WhatsApp button is fixed to the bottom corner, and the footer
 * puts links in that same corner: between about 900 and 1080 wide the circle
 * sat on top of "Privacy Policy" in English and «سياسة الخصوصية» in Arabic,
 * at several of the scroll positions a reader stops at. Padding cannot fix
 * that — the button floats over whatever the viewport's corner happens to
 * hold, not over the end of the document — so the button has to yield.
 *
 * An observer on the footer rather than a scroll handler: no work on any
 * frame where nothing crosses the edge.
 */
export function useFooterOnScreen(): boolean {
  const [onScreen, setOnScreen] = useState(false);

  useEffect(() => {
    const footer = document.querySelector("footer");
    if (footer === null) return;

    const watcher = new IntersectionObserver(
      ([entry]) => {
        if (entry !== undefined) setOnScreen(entry.isIntersecting);
      },
      // A little early, so the circle is gone before it reaches the links
      // rather than fading as it crosses them.
      { rootMargin: "0px 0px -24px 0px" },
    );
    watcher.observe(footer);
    return () => {
      watcher.disconnect();
    };
  }, []);

  return onScreen;
}
