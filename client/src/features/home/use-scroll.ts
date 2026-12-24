import { useEffect, useRef, useState } from "react";
import { prefersReducedMotion } from "../../lib/motion";

/**
 * One scroll loop for the whole page.
 *
 * Every section that moves as you scroll — the trailer that grows, the scene
 * where three films light up in turn, the card that follows the curriculum,
 * the words that come up one at a time — reads its position from here.
 *
 * **Why one loop and not one per section.** A scroll handler that does layout
 * work runs on the main thread between the frame being asked for and the
 * frame being drawn, and `getBoundingClientRect` forces the browser to finish
 * any pending layout before it can answer. Five sections each doing that, on
 * every scroll event, is five forced layouts per frame on a phone — the
 * difference between a page that moves and a page that stutters. So the
 * subscribers are a list, one `requestAnimationFrame` drives them all, and
 * the loop stops dead when nothing has moved.
 *
 * **What a subscriber may do.** Set a CSS custom property, a transform or an
 * opacity. Nothing else: those three are the only things the browser can
 * animate without laying the page out again, and the brief says so outright.
 * Writing `height` or `top` from in here would undo the whole arrangement.
 */

/** Called with the scroll position for this frame. */
type Subscriber = (scrollY: number) => void;

const subscribers = new Set<Subscriber>();
let frame = 0;
let lastY = -1;

function tick(): void {
  frame = 0;
  const y = window.scrollY;

  // Nothing moved: do no work at all, and do not ask for another frame. The
  // scroll listener will start the loop again when there is something to do.
  if (y !== lastY) {
    lastY = y;
    for (const run of subscribers) run(y);
  }

  if (subscribers.size > 0) frame = requestAnimationFrame(tick);
}

function wake(): void {
  if (frame === 0 && subscribers.size > 0) frame = requestAnimationFrame(tick);
}

/**
 * Runs `effect` on every frame in which the page has moved, and once on
 * mount.
 *
 * **Under `prefers-reduced-motion` it does not run at all.** Not once, not
 * with the current scroll position — not at all, and the loop is never
 * started.
 *
 * Running it once was the first version of this and it was wrong, in a way
 * worth recording: for a section whose effect is driven by how far it has
 * been scrolled *past*, the value at the top of the page is the state before
 * anything has happened. One pass at mount therefore pinned the scene's three
 * films behind a 94% black sheet and left the paragraphs at 14% grey —
 * exactly the opposite of what somebody asking for less movement wants, which
 * is the finished picture.
 *
 * So the finished state belongs in each section's initial state, where it can
 * be written down as what it is, and this hook simply stays out of the way.
 * Every caller already does it: `useState(() => prefersReducedMotion() ? …)`.
 */
export function useScroll(effect: Subscriber, enabled = true): void {
  // The newest effect, without re-subscribing on every render.
  const latest = useRef(effect);
  useEffect(() => {
    latest.current = effect;
  });

  useEffect(() => {
    if (!enabled) return;

    const run = (y: number): void => {
      latest.current(y);
    };

    if (prefersReducedMotion()) return;

    subscribers.add(run);
    lastY = -1; // Force one pass, so the section starts in the right place.
    wake();

    window.addEventListener("scroll", wake, { passive: true });
    window.addEventListener("resize", wake, { passive: true });

    return () => {
      subscribers.delete(run);
      window.removeEventListener("scroll", wake);
      window.removeEventListener("resize", wake);
      if (subscribers.size === 0 && frame !== 0) {
        cancelAnimationFrame(frame);
        frame = 0;
      }
    };
  }, [enabled]);
}

/**
 * How far an element has travelled through the viewport, from 0 to 1.
 *
 * 0 when its top edge is at the bottom of the screen, 1 when its bottom edge
 * reaches the top. The one measurement nearly every effect on this page is
 * built from, so it is written once.
 */
export function progressThrough(box: DOMRect, viewportHeight: number): number {
  const total = box.height + viewportHeight;
  if (total <= 0) return 0;
  return clamp((viewportHeight - box.top) / total);
}

/** How far a sticky section has been scrolled past, from 0 to 1. */
export function progressPinned(box: DOMRect, viewportHeight: number): number {
  const travel = box.height - viewportHeight;
  if (travel <= 0) return box.top <= 0 ? 1 : 0;
  return clamp(-box.top / travel);
}

export function clamp(value: number, low = 0, high = 1): number {
  /*
   * NaN comes out as the low end, not as NaN.
   *
   * Every effect on this page passes through here on its way to a transform
   * or an opacity, which makes this the one place worth being careful: a NaN
   * that gets past becomes `opacity: NaN`, which draws nothing and warns on
   * every animation frame. The comparisons below would let it through —
   * `NaN < 0` and `NaN > 1` are both false — so it is caught by name.
   */
  if (Number.isNaN(value)) return low;
  return value < low ? low : value > high ? high : value;
}

/**
 * True once the element has been on screen, and true from then on.
 *
 * For the things that happen once — a heading rising into place, a number
 * counting up, the gallery dealing its cards. They must not replay every time
 * somebody scrolls back past them, which is both distracting and, for the
 * counting numbers, a small lie about what is being counted.
 *
 * Under reduced motion it is true immediately, so whatever it gates is simply
 * already there.
 */
export function useSeen<T extends Element>(options?: { margin?: string }): {
  ref: React.RefObject<T>;
  seen: boolean;
} {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(() => prefersReducedMotion());

  useEffect(() => {
    if (seen) return;
    const element = ref.current;
    if (!element) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setSeen(true);
          observer.disconnect();
        }
      },
      { rootMargin: options?.margin ?? "0px 0px -12% 0px" },
    );

    observer.observe(element);
    return () => observer.disconnect();
  }, [seen, options?.margin]);

  return { ref, seen };
}
