import { useEffect, useRef, useState } from "react";

/** Below this, a scroll is a wobble rather than a direction. */
const THRESHOLD = 6;

/** How far down the page the bar is allowed to hide at all. */
const FLOOR = 120;

/**
 * Hides the bar on the way down and brings it back on the way up.
 *
 * `locked` is what keeps it honest: while a menu is open, or while anything
 * inside the bar has focus, it stays put. A bar that slid away under an open
 * menu would take the menu with it, and one that vanished while someone was
 * tabbing through it would move focus off the screen — which is worse than
 * the few pixels of reading space the whole behaviour is there to win.
 */
export function useHideOnScroll(locked: boolean): boolean {
  const [hidden, setHidden] = useState(false);
  const lastY = useRef(0);

  useEffect(() => {
    lastY.current = window.scrollY;
  }, []);

  useEffect(() => {
    if (locked) {
      setHidden(false);
      return;
    }

    let frame = 0;

    const onScroll = (): void => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const y = window.scrollY;
        const movement = y - lastY.current;

        if (Math.abs(movement) < THRESHOLD) return;
        lastY.current = y;

        // Near the top it is always shown: the first thing someone sees on
        // arriving back at the top of a page should not be a bar sliding in.
        setHidden(y > FLOOR && movement > 0);
      });
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [locked]);

  return hidden && !locked;
}
