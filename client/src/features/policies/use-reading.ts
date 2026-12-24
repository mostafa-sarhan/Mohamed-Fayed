import { useEffect, useState } from "react";

/**
 * Which answer is being read, for the index beside it to mark.
 *
 * The last section whose top has passed two fifths of the way down the
 * screen. Measured on scroll rather than with an IntersectionObserver, and
 * deliberately: the sections are different heights and several are shorter
 * than the viewport, so "is it intersecting" is true for three of them at
 * once and the answer would depend on which observer entry arrived last.
 * One line that is either above the mark or below it has one answer.
 *
 * Passive, and it reads `getBoundingClientRect` only — no writes, so nothing
 * here forces a second layout per frame.
 *
 * `ids` must be stable across renders — memoised by the caller — or the
 * listener is torn down and rebuilt on every frame it causes.
 */
export function useReading(ids: readonly string[]): string | null {
  const [reading, setReading] = useState<string | null>(ids[0] ?? null);

  useEffect(() => {
    const look = (): void => {
      const mark = window.innerHeight * 0.4;
      let current = ids[0] ?? null;

      for (const id of ids) {
        const section = document.getElementById(id);
        if (section && section.getBoundingClientRect().top < mark) current = id;
      }

      setReading(current);
    };

    look();
    window.addEventListener("scroll", look, { passive: true });
    window.addEventListener("resize", look, { passive: true });

    return () => {
      window.removeEventListener("scroll", look);
      window.removeEventListener("resize", look);
    };
  }, [ids]);

  return reading;
}
