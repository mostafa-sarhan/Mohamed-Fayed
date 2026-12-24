import { useEffect, useRef, useState } from "react";
import { prefersReducedMotion } from "../../lib/motion";

/**
 * One animation loop for the whole page, and the arithmetic it runs on.
 *
 * A section subscribes with the element it lives in. It is called once a
 * frame, but only while that element is on or near the screen, and the loop
 * stops altogether when nothing is. Every effect eases towards where the
 * scroll says it should be, which is why this follows frames rather than
 * scroll events: the page goes on settling for a moment after the wheel
 * stops.
 *
 * A subscriber may set custom properties, classes and text. It never writes
 * a size or a position that would lay the page out again.
 *
 * Under `prefers-reduced-motion` nothing here runs. The finished state is in
 * home.css, under the same media query.
 */
type Subscriber = (viewportHeight: number) => void;

const running = new Set<Subscriber>();
let frame = 0;

function tick(): void {
  const height = window.innerHeight;
  for (const run of running) run(height);
  frame = running.size > 0 ? requestAnimationFrame(tick) : 0;
}

export function useFrame(ref: React.RefObject<Element>, effect: Subscriber): void {
  const latest = useRef(effect);
  useEffect(() => {
    latest.current = effect;
  });

  useEffect(() => {
    const element = ref.current;
    if (!element || prefersReducedMotion()) return;

    const run: Subscriber = (height) => latest.current(height);
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.at(-1)?.isIntersecting === true) {
          running.add(run);
          if (frame === 0) frame = requestAnimationFrame(tick);
        } else {
          running.delete(run);
        }
      },
      { rootMargin: "50% 0px" },
    );
    observer.observe(element);

    return () => {
      observer.disconnect();
      running.delete(run);
    };
  }, [ref]);
}

/** Sets a custom property to a number, short enough not to churn styles. */
export function setVar(element: HTMLElement, name: string, value: number): void {
  element.style.setProperty(name, value.toFixed(4));
}

export function clamp(value: number, low = 0, high = 1): number {
  // By name, because `NaN < 0` and `NaN > 1` are both false and an
  // `opacity: NaN` draws nothing without saying why.
  if (Number.isNaN(value)) return low;
  return value < low ? low : value > high ? high : value;
}

/** 0 before `from`, 1 after `to`, and an eased curve between them. */
export function smoothstep(value: number, from: number, to: number): number {
  const t = clamp((value - from) / (to - from));
  return t * t * (3 - 2 * t);
}

/** A studio strobe: one short flash, nearly dark again, then full light. */
export function strobe(value: number): number {
  if (value < 0.3) return 0;
  if (value < 0.36) return 0.5 * smoothstep(value, 0.3, 0.36);
  if (value < 0.42) return 0.5 - 0.4 * smoothstep(value, 0.36, 0.42);
  return 0.1 + 0.9 * smoothstep(value, 0.42, 0.86);
}

/**
 * True once the element has been on screen, and true from then on, for the
 * things that happen once. Under reduced motion it is true from the start.
 */
export function useSeen<T extends Element>(threshold = 0.35): {
  ref: React.RefObject<T>;
  seen: boolean;
} {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(() => prefersReducedMotion());

  useEffect(() => {
    const element = ref.current;
    if (seen || !element) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setSeen(true);
          observer.disconnect();
        }
      },
      { threshold },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [seen, threshold]);

  return { ref, seen };
}
