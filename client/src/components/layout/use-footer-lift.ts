import { useEffect, useState } from "react";

/** Clear air kept between the button and the top edge of the footer. */
const GAP = 16;
/** The button never rides higher than this from the top of the screen. */
const MIN_TOP = 12;

/**
 * How far the floating WhatsApp button must rise to stay off the footer.
 *
 * The button is fixed to the bottom corner and the footer puts links in that
 * same corner, so the two meet at the end of every page. It used to fade out
 * there, which went wrong twice: on a short page the footer is already on
 * screen when the page opens, so the button was never seen at all, and the
 * fade left a link in the page that no one could read or reach.
 *
 * So it rises instead. The lift is whatever it takes to keep the button's
 * bottom edge `GAP` above the footer's top edge, and nothing more, so on a
 * long page it stays in its corner and only moves at the end.
 *
 * Where the footer is taller than the screen — which it is on a 320px phone —
 * keeping clear of it would push the button off the top, so the lift stops at
 * `MIN_TOP`. Staying on screen is the more important of the two.
 */
export function useFooterLift(button: HTMLElement | null): number {
  const [lift, setLift] = useState(0);

  useEffect(() => {
    if (button === null) return;

    let frame = 0;

    const measure = () => {
      frame = 0;
      const footer = document.querySelector("footer");
      if (footer === null) {
        setLift(0);
        return;
      }
      // Read the resting place from the element itself rather than repeating
      // the breakpoints here: `bottom` comes from the classes, and the lift is
      // a margin, so neither reading moves when the other changes.
      const resting = Number.parseFloat(getComputedStyle(button).bottom) || 0;
      const bottomEdge = window.innerHeight - resting;
      const wanted = bottomEdge - (footer.getBoundingClientRect().top - GAP);
      const most = bottomEdge - button.offsetHeight - MIN_TOP;
      setLift(Math.max(0, Math.min(wanted, most)));
    };

    const ask = () => {
      if (frame === 0) frame = requestAnimationFrame(measure);
    };

    measure();
    window.addEventListener("scroll", ask, { passive: true });
    window.addEventListener("resize", ask);
    // The footer arrives with the page's data and grows as it fills, and the
    // page above it changes height as images land; both move the edge we are
    // measuring against.
    const watcher = new ResizeObserver(ask);
    watcher.observe(document.body);

    return () => {
      if (frame !== 0) cancelAnimationFrame(frame);
      window.removeEventListener("scroll", ask);
      window.removeEventListener("resize", ask);
      watcher.disconnect();
    };
  }, [button]);

  return lift;
}
