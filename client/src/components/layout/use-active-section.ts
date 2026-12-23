import { useEffect, useState } from "react";
import { SECTION_IDS, type SectionId } from "../../routes/sections";

/**
 * Highlights whichever section is in view. Only runs on the home page; on any
 * other route nothing is current.
 */
export function useActiveSection(enabled: boolean): SectionId | null {
  const [active, setActive] = useState<SectionId | null>(null);

  useEffect(() => {
    if (!enabled) {
      setActive(null);
      return;
    }

    const sections = SECTION_IDS.map((id) => document.getElementById(id)).filter(
      (element): element is HTMLElement => element !== null,
    );
    if (sections.length === 0) return;

    const ratios = new Map<string, number>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          /**
           * A section with no height is a placeholder for a part of the home
           * page that has not been built yet, and nobody is reading it. It
           * has to be skipped explicitly: the spec gives a zero-area target
           * an intersection ratio of 1, so the first empty anchor on the page
           * would otherwise light up its link and never let go.
           */
          const empty = entry.boundingClientRect.height === 0;
          ratios.set(entry.target.id, !empty && entry.isIntersecting ? entry.intersectionRatio : 0);
        }
        let best: SectionId | null = null;
        let bestRatio = 0;
        for (const id of SECTION_IDS) {
          const ratio = ratios.get(id) ?? 0;
          if (ratio > bestRatio) {
            bestRatio = ratio;
            best = id;
          }
        }
        setActive(best);
      },
      // Discount the bar at the top and the bottom half of the viewport, so
      // the section you are reading is the one that counts.
      { rootMargin: "-120px 0px -45% 0px", threshold: [0, 0.2, 0.5, 0.8, 1] },
    );

    sections.forEach((section) => observer.observe(section));
    return () => observer.disconnect();
  }, [enabled]);

  return active;
}
