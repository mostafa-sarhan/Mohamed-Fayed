import { useEffect, useState } from "react";

/**
 * How tall the phone's buy bar is, right now.
 *
 * The footer ends in a strip that has to sit directly on top of that bar,
 * with nothing between them. The bar is fixed to the bottom of the screen,
 * so what keeps the strip clear of it is padding under the footer — and that
 * padding has to be the bar's height exactly. A pixel less and the bar covers
 * the strip; a pixel more and there is a band of empty page under it.
 *
 * Measured rather than written down, because the bar's height is not a fixed
 * number: it holds a price that arrives late, it grows a line when an offer
 * is running, and its bottom padding is `env(safe-area-inset-bottom)`, which
 * is 0 on one phone and 34 on another. The old footer used 104px, which was
 * right on the phone it was read off.
 *
 * Returns 0 when there is no bar, which is every screen above the phone
 * breakpoint and every page a student who owns the course is looking at.
 */
/**
 * One pixel less than the bar, so the strip ends under it and never above it.
 *
 * Neither edge lands on a whole pixel: the bar's height comes from its text,
 * the strip's bottom comes from everything above it, and both are laid out in
 * fractions. Measured at seven widths the two fell within half a pixel of
 * each other either way, and half a pixel on the wrong side is a line of page
 * showing between them — at 393px in English that is exactly what it was.
 *
 * Less, not more. The space is below the strip, so adding to it pushes the
 * strip up and away from the bar; taking from it lets the strip down behind
 * the bar, which is opaque, so the hairline it costs cannot be seen. Measured
 * both ways before settling on the sign: a pixel added widened every gap.
 */
const TUCK = -1;

export function useBarHeight(): number {
  const [height, setHeight] = useState(0);

  useEffect(() => {
    let frame = 0;

    const measure = (): void => {
      frame = 0;
      const bar = document.querySelector("[data-buy-bar]");
      setHeight(bar === null ? 0 : Math.ceil(bar.getBoundingClientRect().height) + TUCK);
    };

    const later = (): void => {
      // One measurement a frame: a ResizeObserver that calls back while the
      // page is being laid out can otherwise run several times in a row for
      // the same change.
      if (frame === 0) frame = window.requestAnimationFrame(measure);
    };

    measure();

    /*
     * Watched two ways, because the bar both changes size and comes and goes.
     *
     * A ResizeObserver sees it grow when the price lands; it does not see a
     * bar that was not there when the observer was made. A MutationObserver
     * on the body catches it appearing and disappearing — which happens on
     * every navigation between a page that sells the course and one that
     * does not.
     */
    const sizes = new ResizeObserver(later);
    const bar = document.querySelector("[data-buy-bar]");
    if (bar !== null) sizes.observe(bar);

    const tree = new MutationObserver(() => {
      const now = document.querySelector("[data-buy-bar]");
      sizes.disconnect();
      if (now !== null) sizes.observe(now);
      later();
    });
    tree.observe(document.body, { childList: true, subtree: true });

    window.addEventListener("resize", later);
    window.addEventListener("orientationchange", later);

    return () => {
      if (frame !== 0) window.cancelAnimationFrame(frame);
      sizes.disconnect();
      tree.disconnect();
      window.removeEventListener("resize", later);
      window.removeEventListener("orientationchange", later);
    };
  }, []);

  return height;
}
