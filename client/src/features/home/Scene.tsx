import { useRef, useState } from "react";
import { prefersReducedMotion } from "../../lib/motion";
import type { HomeContent, Work } from "./content.types";
import { useFilm } from "./use-film";
import { clamp, progressPinned, useScroll } from "./use-scroll";

/**
 * The dark stretch: three films side by side, each lighting up in turn as the
 * page is scrolled through it.
 *
 * It is a tall section with a sticky screen inside it, which is what gives
 * the effect its length without anything actually moving down the page: the
 * section is 220vh of scroll and the screen stays put for all of it, so the
 * scroll position becomes a dial from 0 to 1 and the three panels take a
 * third of it each.
 *
 * On a phone only the middle film is drawn. Three nine-by-sixteen films side
 * by side at 390px wide is three slivers, and a sliver of a commercial is not
 * a commercial.
 */
export function Scene({ content }: { content: HomeContent }) {
  const section = useRef<HTMLElement>(null);
  const [lit, setLit] = useState<[number, number, number]>(() =>
    // Reduced motion: the finished state, which is all three lit. The scroll
    // loop will not run, so this is the only value it ever has.
    prefersReducedMotion() ? [1, 1, 1] : [0, 0, 0],
  );
  const [headingIn, setHeadingIn] = useState(() => prefersReducedMotion());

  const films = content.scene.workIds
    .map((id) => content.works.find((work) => work.id === id))
    .filter((work): work is Work => work !== undefined);

  useScroll(() => {
    const element = section.current;
    if (!element) return;

    const through = progressPinned(element.getBoundingClientRect(), window.innerHeight);

    /*
     * Each panel takes a third of the pass and fades over the first half of
     * its own third, so the three light up one after another with a pause
     * between rather than all easing up together.
     */
    const next = [0, 1, 2].map((i) => clamp((through - i * 0.26 - 0.06) / 0.2)) as [
      number,
      number,
      number,
    ];

    setLit((was) =>
      was[0] === next[0] && was[1] === next[1] && was[2] === next[2] ? was : next,
    );
    setHeadingIn(through > 0.12);
  });

  return (
    <section
      ref={section}
      id="work"
      // 220vh of scroll for a screen that does not move: the length is the
      // effect. `svh` so a phone's shrinking address bar does not change it
      // mid-scroll.
      className="relative h-[220svh] bg-black text-white"
    >
      <div className="sticky top-0 h-svh overflow-clip">
        <div className="flex h-full">
          {films.map((work, index) => (
            <Panel
              key={work.id}
              work={work}
              lit={lit[index] ?? 0}
              // Only the middle one on a phone; three slivers is no gallery.
              className={index === 1 ? "" : "hidden nav:block"}
            />
          ))}
        </div>

        {/* The floor the words sit on, so they clear contrast over whatever
            the films are doing at that moment. */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 top-[55%] bg-gradient-to-b from-transparent to-black/70"
        />

        <h2 className="absolute inset-x-4 bottom-[clamp(28px,7vh,72px)] z-[2] overflow-clip text-[clamp(32px,6vw,92px)] font-medium leading-[1.25] nav:inset-x-20 ltr:leading-[1.02] ltr:tracking-[-0.04em]">
          {content.scene.headingLines.map((line, index) => (
            <span key={line} className="block overflow-clip pb-[0.06em]">
              <span
                className="block transition-[transform,opacity] duration-[800ms] ease-[cubic-bezier(.2,.7,.2,1)] motion-reduce:transition-none"
                style={{
                  transitionDelay: `${String(index * 90)}ms`,
                  transform: headingIn ? "translateY(0)" : "translateY(110%)",
                  opacity: headingIn ? 1 : 0,
                }}
              >
                {line}
              </span>
            </span>
          ))}
        </h2>
      </div>
    </section>
  );
}

/**
 * One of the three. The film runs underneath the whole time it is on screen;
 * what changes is the black sheet over it, which is an opacity and therefore
 * free.
 */
function Panel({
  work,
  lit,
  className,
}: {
  work: Work;
  lit: number;
  className: string;
}) {
  // Wanted as soon as it has begun to light: a film that starts only once the
  // panel is fully lit would start on an empty frame, with the viewer
  // watching.
  const film = useFilm({ wanted: lit > 0.02, startAt: work.startAt });

  return (
    <div className={`relative h-full flex-1 overflow-clip bg-black ${className}`}>
      <video
        ref={film.ref}
        src={work.src}
        poster={work.poster}
        muted
        loop
        playsInline
        preload={film.preload}
        // Decoration: the caption in the gallery below names every one of
        // these, and a screen reader being read three film descriptions
        // mid-scroll is noise, not information.
        aria-hidden="true"
        tabIndex={-1}
        className="absolute inset-0 h-full w-full object-cover"
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-black"
        style={{ opacity: 0.94 - 0.94 * lit }}
      />
    </div>
  );
}
