import { useEffect, useRef, useState } from "react";
import { prefersReducedMotion } from "../../lib/motion";

/** How long the figure takes to travel, in the design's own easing. */
const DURATION = 600;

/**
 * A number that rolls to its new value instead of jumping to it.
 *
 * It is on the page's largest element — the price, set at up to 520px — and
 * the moment it matters is the moment a coupon is accepted. A figure that
 * size changing between two frames reads as a glitch; the same figure
 * counting down over half a second reads as the discount being applied,
 * which is what actually happened.
 *
 * It returns a number and nothing else: what the page prints is still the
 * server's figure, formatted by the page's own formatter. Under reduced
 * motion it is the target, immediately.
 */
export function useRolling(target: number): number {
  const [shown, setShown] = useState(target);
  const from = useRef(target);
  const frame = useRef(0);

  useEffect(() => {
    if (prefersReducedMotion()) {
      from.current = target;
      setShown(target);
      return;
    }

    const start = from.current;
    if (start === target) return;

    const began = performance.now();

    const step = (now: number): void => {
      const through = Math.min(1, (now - began) / DURATION);
      // Cubic ease-out: fast away, gentle into place.
      const eased = 1 - (1 - through) ** 3;
      const value = Math.round(start + (target - start) * eased);

      from.current = value;
      setShown(value);

      if (through < 1) frame.current = requestAnimationFrame(step);
    };

    frame.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame.current);
  }, [target]);

  return shown;
}
