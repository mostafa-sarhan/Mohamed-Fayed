import { useCallback, useEffect, useRef, useState } from "react";
import { useI18n } from "../../i18n/useI18n";
import { formatNumber } from "../../lib/relative-time";
import { prefersReducedMotion } from "../../lib/motion";
import { clamp, setVar, useFrame } from "../home/use-scroll";
import type { PublicLesson } from "./course.types";
import { clock, spoken } from "./lengths";
import { moduleNumber } from "./numbering";
import type { Way as WayData, WayModule } from "./use-outline";
import type { PlayRequest } from "./Doors";

/**
 * The way through the course: the section holds still while the modules pass
 * sideways.
 *
 * `position: sticky` and the home page's own frame loop, which is what makes
 * this behave rather than fight. It reads the scroll and moves the row; it
 * never takes the wheel, never calls `preventDefault`, and never scrolls the
 * page itself. Somebody who flicks past it flies past it, and the back
 * button, find-in-page and a screen reader's own navigation all still work —
 * which is not true of the usual "scroll-jacked" version of this effect.
 *
 * In Arabic the row travels the other way, because the reading does.
 *
 * On a phone, and under reduced motion, none of it runs: the section is an
 * ordinary block and the row is scrolled by hand. The CSS says so too, so
 * there is no moment where the script has not started and the layout is
 * wrong.
 */

/**
 * How much room one lesson row needs.
 *
 * The CSS's own `min-height` for a row. Everything *above* the rows used to
 * be a second constant here and is now measured, because it stopped being a
 * constant: the pinned panel is as tall as its contents, so how much room is
 * left for lesson rows depends on how tall the module headings came out in
 * this language, at this width, in this font — which is not something a
 * number in a file can know.
 */
const ROW_HEIGHT = 42;

type Props = {
  way: WayData;
  /** Ask the doors to play a free lesson. */
  onPlay: (request: PlayRequest) => void;
};

export function Way({ way, onPlay }: Props) {
  const { t, locale, dir } = useI18n();
  const section = useRef<HTMLElement>(null);
  const pin = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLOListElement>(null);
  const rail = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);

  /**
   * How many lesson rows fit without the section having to scroll.
   *
   * Measured from the window rather than assumed, because the thing it is
   * protecting against is a module of twenty lessons in a 700px-high window
   * — where "show them all" means the last eight are below the fold of a
   * section that does not scroll, which is to say unreachable.
   */
  const [fits, setFits] = useState(99);
  useEffect(() => {
    const measure = (): void => {
      const panelEl = pin.current;
      const row = track.current;
      if (panelEl === null || row === null) return;

      /*
       * Everything in the panel that is not a lesson row.
       *
       * The track is as tall as its tallest module, so taking that module's
       * list out of the panel's height leaves exactly the overhead: the
       * padding, the heading, the gaps, the biggest number-and-title block,
       * and the rule at the bottom. Subtracting the list means the answer
       * does not depend on how many rows are being shown, so this cannot
       * chase its own tail.
       */
      const lists = [...row.children].map(
        (item) => item.querySelector<HTMLElement>(".cp-lessons")?.offsetHeight ?? 0,
      );
      const tallest = lists.length === 0 ? 0 : Math.max(...lists);
      const overhead = panelEl.offsetHeight - tallest;

      const room = window.innerHeight - overhead;
      setFits(Math.max(3, Math.floor(room / ROW_HEIGHT)));
    };

    measure();
    window.addEventListener("resize", measure);
    void document.fonts?.ready.then(measure);
    return () => window.removeEventListener("resize", measure);
  }, [way.modules]);

  /* -- the sideways travel ------------------------------------------------- */

  /**
   * How far the row has to move, and how tall the section must be for it.
   *
   * The section is as tall as **the pinned panel** plus the distance the row
   * has to travel, so the whole journey happens while it is pinned and the
   * page carries on normally at both ends.
   *
   * The panel, not one screen. Those are the same thing for a course full of
   * lessons, which is the only shape the design was drawn against — and they
   * are nothing like the same thing for a course with modules and no lessons
   * yet, where the panel holds a heading, eight names and a rule. Measuring
   * one screen there gave a section four screens tall to carry four hundred
   * pixels of writing, most of it empty, with the heading floating in the
   * middle of it. So the panel is measured and the section follows it.
   */
  const [far, setFar] = useState(0);
  const panel = useRef(0);
  /** Where the panel comes to rest: see `rest` below. */
  const held = useRef(0);
  const position = useRef(0);

  const wide = useCallback(
    (): boolean => window.innerWidth >= 900 && !prefersReducedMotion(),
    [],
  );

  /**
   * How much of the screen the bar at the top covers.
   *
   * Measured rather than written down, because the bar carries the launch
   * strip above it when an offer is running and does not when it is not.
   * Zero if there is no bar, which is what the tests see.
   */
  const bar = useCallback((): number => {
    const header = document.querySelector("header");
    return header === null ? 0 : Math.round(header.getBoundingClientRect().height);
  }, []);

  useEffect(() => {
    const size = (): void => {
      const element = section.current;
      const row = track.current;
      if (element === null || row === null) return;

      if (!wide()) {
        setFar(0);
        panel.current = 0;
        element.style.height = "";
        row.style.transform = "";
        return;
      }

      /* Measured with the section's own height cleared, so what comes back
         is the panel's natural height and not the one set last time. */
      element.style.height = "";
      element.style.removeProperty("--rest");
      const tall = pin.current?.offsetHeight ?? window.innerHeight;
      panel.current = tall;

      /*
       * Where it rests: centred in what is left of the screen, and never
       * underneath the bar at the top of it.
       *
       * A panel shorter than the screen that sticks at zero puts its heading
       * behind the navigation bar and leaves the rest of the screen empty
       * below it. Centring the spare room reads the way the full-height
       * panel always did; the `max` is for the case where there is less
       * spare room than bar, when clearing the bar matters more than being
       * centred.
       */
      const spare = Math.max(0, window.innerHeight - tall);
      const rest = Math.round(Math.max(bar(), spare / 2));
      held.current = rest;
      element.style.setProperty("--rest", `${String(rest)}px`);

      const distance = Math.max(0, row.offsetWidth - window.innerWidth);
      setFar(distance);
      element.style.height = `${String(tall + rest + distance * 1.05)}px`;
    };

    size();
    window.addEventListener("resize", size);
    /*
     * Web fonts change how wide the row is, so it is measured again once they
     * have landed. Without this the travel is short by a few hundred pixels
     * and the last module never quite arrives.
     *
     * Optional because `document.fonts` is not everywhere — jsdom has no
     * font loading at all — and a missing API here means one re-measure
     * fewer, not a page that fails to draw.
     */
    void document.fonts?.ready.then(size);

    /*
     * And again when the bar at the top changes height.
     *
     * The launch strip arrives with the offer, a request after first paint,
     * and it makes the bar twenty-odd pixels taller. Measuring once left the
     * panel resting that much too high, with the heading behind the strip.
     *
     * Optional because `ResizeObserver` is not in jsdom; without it the page
     * measures once and on the next resize, which is what it did before.
     */
    const header = document.querySelector("header");
    const watch =
      header !== null && typeof ResizeObserver === "function"
        ? new ResizeObserver(() => size())
        : null;
    watch?.observe(header as Element);

    return () => {
      window.removeEventListener("resize", size);
      watch?.disconnect();
    };
  }, [wide, bar, way.modules.length]);

  useFrame(section, () => {
    const element = section.current;
    const row = track.current;
    if (element === null || row === null || !wide()) return;

    const travelled = element.offsetHeight - (panel.current || window.innerHeight) - held.current;
    /* It comes to rest `held` pixels down the screen, so that is where the
       journey starts counting from, not the top of the screen. */
    const above = held.current - element.getBoundingClientRect().top;
    const target = travelled <= 0 ? 0 : clamp(above / travelled);

    // Eased towards the target rather than set to it, so the row goes on
    // settling for a moment after the wheel stops — the same easing the home
    // page's sections use.
    position.current += (target - position.current) * 0.13;
    if (Math.abs(target - position.current) < 0.0004) position.current = target;

    const sign = dir === "rtl" ? 1 : -1;
    row.style.transform = `translate3d(${String(sign * position.current * far)}px,0,0)`;
    light(position.current);
  });

  /** Which module is lit, and how far along the rail is. */
  const light = useCallback(
    (through: number) => {
      const row = track.current;
      if (row === null) return;

      const middle = through * Math.max(1, row.children.length - 1);
      setActive(Math.round(middle));
      if (rail.current !== null) setVar(rail.current, "--through", through);
    },
    [],
  );

  /* On a phone the row is scrolled by hand, and the rail follows that. */
  const onScroll = (): void => {
    const row = track.current;
    if (row === null || wide()) return;
    const most = row.scrollWidth - row.clientWidth;
    if (most > 0) light(Math.abs(row.scrollLeft) / most);
  };

  /**
   * Tabbing to a lesson brings its module into view.
   *
   * Without this, a keyboard reader tabs into the row, the browser scrolls
   * the focused thing into view sideways — and the pinned section, which is
   * positioned by scroll *down* the page, does not follow. They end up
   * looking at a module that is not the one they are on.
   */
  const onFocus = (index: number): void => {
    const element = section.current;
    const row = track.current;
    if (element === null || row === null) return;

    if (!wide()) {
      (row.children[index] as HTMLElement | undefined)?.scrollIntoView({
        behavior: prefersReducedMotion() ? "auto" : "smooth",
        block: "nearest",
        inline: "start",
      });
      return;
    }

    const steps = Math.max(1, row.children.length - 1);
    const travelled =
      element.offsetHeight - (panel.current || window.innerHeight) - held.current;
    const wanted = (index / steps) * travelled + element.offsetTop - held.current;
    window.scrollTo({ top: wanted, behavior: prefersReducedMotion() ? "auto" : "smooth" });
  };

  /*
   * The sentence beside the heading, and what it is allowed to claim.
   *
   * The full one needs all three figures to be real. Before the course is
   * published, or before a lesson has a measured length, it falls back to the
   * one thing that is certainly true — how many modules there are — rather
   * than printing a zero or a dash where a number should be.
   */
  const anySentence = way.modules.some((module) => module.summary !== null);

  const time = spoken(way.secondsTotal, locale, t.course.way);
  const summary =
    way.isLive && way.lessonsTotal > 0 && time !== null
      ? t.course.way.summary(
          way.modules.length,
          formatNumber(way.modules.length, locale),
          way.lessonsTotal,
          formatNumber(way.lessonsTotal, locale),
          time,
        )
      : t.course.way.summaryModulesOnly(
          way.modules.length,
          formatNumber(way.modules.length, locale),
        );

  return (
    <section ref={section} id="lessons" className="cp-way">
      <div ref={pin} className="cp-pin">
        <div className="cp-way-head cp-wide">
          <h2>{t.course.way.heading}</h2>
          <p>{summary}</p>
        </div>

        <ol ref={track} className="cp-track" onScroll={onScroll}>
          {way.modules.map((module, index) => (
            <Module
              key={module.key}
              module={module}
              number={moduleNumber(index)}
              /* Space is kept for the sentence only when some module in the
                 row has one: a module with none shows none — nothing is read
                 out and nothing is drawn — but the lesson lists stay level
                 across the row rather than stepping up and down as the
                 modules pass. */
              reserve={anySentence}
              lit={index === active}
              fits={fits}
              onPlay={onPlay}
              onFocus={() => onFocus(index)}
            />
          ))}
        </ol>

        <div ref={rail} className="cp-rail" aria-hidden="true">
          <i />
        </div>
      </div>
    </section>
  );
}

function Module({
  module,
  number,
  reserve,
  lit,
  fits,
  onPlay,
  onFocus,
}: {
  module: WayModule;
  number: string;
  reserve: boolean;
  lit: boolean;
  fits: number;
  onPlay: (request: PlayRequest) => void;
  onFocus: () => void;
}) {
  const { t, locale } = useI18n();
  const [all, setAll] = useState(false);

  /*
   * A module may hold more lessons than fit on a screen that does not
   * scroll. Show what fits and offer the rest; never cut a row off with no
   * way to reach it.
   */
  const tooMany = module.lessons.length > fits;
  const shown = tooMany && !all ? module.lessons.slice(0, fits) : module.lessons;

  return (
    <li className={lit ? "is-on" : ""} onFocus={onFocus}>
      <div className="cp-number" aria-hidden="true">
        {number}
      </div>
      {/* `dir="auto"` on every name the owner typed, here and on each lesson
          row. He writes some in Arabic and some in English — "AI Tools",
          "أساسيات الذكاء الاصطناعي" — and the page's own direction is no
          guide to which. Left to inherit, an English name inside the Arabic
          page has its trailing punctuation thrown to the wrong end. */}
      <h3 dir="auto">{module.title}</h3>
      {module.summary === null ? (
        reserve ? (
          <p aria-hidden="true" />
        ) : null
      ) : (
        <p dir="auto">{module.summary}</p>
      )}

      {module.lessons.length === 0 ? null : (
        <>
          <ul className="cp-lessons">
            {shown.map((lesson) => (
              <LessonRow key={lesson.id} lesson={lesson} onPlay={onPlay} />
            ))}
          </ul>

          {/*
            * Outside the list, not the last item in it.
            *
            * A screen reader counts the items and reads "list, 7 items"; a
            * button to lengthen the list is not one of the lessons, and
            * counting it as one makes every module claim a lesson it does
            * not have. The design never needed this control — its longest
            * module fits — so there is nothing here to copy, only the rule
            * that the list is a list of lessons.
            */}
          {tooMany ? (
            <button
              type="button"
              className="cp-more"
              aria-expanded={all}
              onClick={() => setAll((was) => !was)}
            >
              {all
                ? t.course.way.showFewer
                : t.course.way.showAll(formatNumber(module.lessons.length, locale))}
            </button>
          ) : null}
        </>
      )}
    </li>
  );
}

function LessonRow({
  lesson,
  onPlay,
}: {
  lesson: PublicLesson;
  onPlay: (request: PlayRequest) => void;
}) {
  const { t, locale } = useI18n();
  const length = clock(lesson.durationSec, locale);

  return (
    <li>
      {lesson.isFree ? (
        <PlayGlyph label={t.course.way.free} />
      ) : (
        <LockGlyph label={t.course.way.locked} />
      )}
      <bdi dir="auto">{lesson.title}</bdi>
      {lesson.isFree ? (
        <button
          type="button"
          onClick={() => onPlay({ lessonId: lesson.id, at: Date.now() })}
        >
          {t.course.way.watch}
        </button>
      ) : null}
      {length === null ? null : <span className="cp-length">{length}</span>}
    </li>
  );
}

/*
 * The two marks beside a lesson's name, each with a word behind it.
 *
 * A padlock is not self-explanatory to a screen reader and neither is a
 * triangle, so each carries the word it stands for — "Free", "Part of the
 * paid course" — rather than being hidden and leaving the row ambiguous.
 */
function PlayGlyph({ label }: { label: string }) {
  return (
    <svg width="15" height="15" viewBox="0 0 20 20" role="img" aria-label={label}>
      <path d="M5 3v14l12-7z" fill="currentColor" />
    </svg>
  );
}

function LockGlyph({ label }: { label: string }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 20 20"
      role="img"
      aria-label={label}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
    >
      <rect x="4" y="9" width="12" height="8.5" rx="2" />
      <path d="M6.5 9V6.5a3.5 3.5 0 0 1 7 0V9" />
    </svg>
  );
}
