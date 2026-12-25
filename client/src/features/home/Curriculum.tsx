import { useEffect, useId, useRef, useState } from "react";
import { useI18n } from "../../i18n/useI18n";
import { prefersReducedMotion } from "../../lib/motion";
import { formatNumber } from "../../lib/relative-time";
import { useLinks } from "../../routes/use-links";
import { moduleNumber } from "../course/numbering";
import { useWay, type WayModule } from "../course/use-outline";
import type { HomeContent } from "./content.types";
import { JoinButton, RisingLines } from "./parts";
import { clamp, useFrame, useSeen } from "./use-scroll";

/** How long the card takes to empty before the next module comes in. */
const SWAP_MS = 230;

/** How many lesson names a module shows before "+n". */
const NAMES = 5;

/** The scroll at either end of the held section that chooses nothing new. */
const BEFORE = 0.03;
const WALK = 0.89;

const isWide = (): boolean => window.innerWidth >= 900;

/** Held only where there is room to hold it, and for somebody who wants movement. */
const canHold = (): boolean => isWide() && window.innerHeight >= 520 && !prefersReducedMotion();

/**
 * What is in the course. On a computer the names are a list, a green card
 * beside it shows the chosen one, and the whole section holds still while the
 * scroll walks through them. On a phone each name opens its own details.
 *
 * The names, the sentences and the lessons are the owner's, from the same
 * outline the content page reads, in his order. The built-in list stands in
 * only while nothing is published.
 */
export function Curriculum({ content }: { content: HomeContent }) {
  const { t, lang } = useI18n();
  const { to } = useLinks();
  const { modules } = useWay(lang);
  const count = modules.length;

  const [active, setActive] = useState(0);
  const [held, setHeld] = useState(canHold);
  const { ref: heading, seen } = useSeen<HTMLHeadingElement>();
  const section = useRef<HTMLElement>(null);
  const names = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLOListElement>(null);
  /** While a press is scrolling the page, the scroll does not choose. */
  const waitUntil = useRef(0);
  const id = useId();

  useEffect(() => {
    const fit = (): void => setHeld(canHold());
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);

  useEffect(() => {
    if (!held && names.current) names.current.style.transform = "";
  }, [held]);

  useFrame(section, (height) => {
    if (held) walk(height);
    else if (isWide() && performance.now() >= waitUntil.current) chooseNearest(height);
  });

  /** How far through the held section the page is, and so which module. */
  function walk(height: number): void {
    const column = names.current;
    if (!section.current || !column) return;
    const box = section.current.getBoundingClientRect();
    if (box.top > height || box.bottom < 0) return;

    const through = clamp((-box.top / (box.height - height) - BEFORE) / WALK);
    // On a short screen the names are taller than their column, so they slide.
    const over = Math.max(0, column.offsetHeight - (column.parentElement?.clientHeight ?? 0));
    column.style.transform = `translateY(${String(-over * through)}px)`;
    if (performance.now() < waitUntil.current) return;
    setActive(Math.min(count - 1, Math.floor(through * count)));
  }

  /** Not held: whichever name is nearest the middle of the screen. */
  function chooseNearest(height: number): void {
    let nearest = 0;
    let distance = Number.POSITIVE_INFINITY;
    Array.from(list.current?.children ?? []).forEach((row, index) => {
      const box = row.getBoundingClientRect();
      const away = Math.abs(box.top + box.height / 2 - height / 2);
      if (away < distance) {
        distance = away;
        nearest = index;
      }
    });
    setActive(nearest);
  }

  /** The place on the page where this module is the chosen one. */
  function placeOf(index: number, button: HTMLElement): number {
    if (held && section.current) {
      const box = section.current.getBoundingClientRect();
      const along = BEFORE + (WALK * (index + 0.5)) / count;
      return window.scrollY + box.top + along * (box.height - window.innerHeight);
    }
    const box = button.getBoundingClientRect();
    return window.scrollY + box.top + box.height / 2 - window.innerHeight / 2;
  }

  const press = (index: number, button: HTMLElement): void => {
    if (!isWide()) {
      setActive((was) => (was === index ? -1 : index));
      return;
    }
    waitUntil.current = performance.now() + 900;
    setActive(index);
    window.scrollTo({
      top: placeOf(index, button),
      behavior: prefersReducedMotion() ? "auto" : "smooth",
    });
  };

  return (
    <section
      ref={section}
      id="course"
      className={`hm-curriculum ${held ? "is-held" : ""}`}
      style={{ "--count": count } as React.CSSProperties}
    >
      <div className="hm-wide">
        <div className="hm-modules">
          <div ref={names} className="hm-names">
            <h2 ref={heading} className={`hm-rise ${seen ? "is-in" : ""}`}>
              <RisingLines lines={content.curriculum.headingLines} />
            </h2>
            <ol ref={list}>
              {modules.map((module, index) => (
                <li key={module.key} className={index === active ? "is-on" : ""}>
                  <button
                    type="button"
                    aria-expanded={index === active}
                    aria-controls={`${id}-${String(index)}`}
                    onClick={(event) => press(index, event.currentTarget)}
                  >
                    <bdi dir="auto">{module.title}</bdi>
                  </button>
                  <div id={`${id}-${String(index)}`} className="hm-details">
                    <div>
                      <Details module={module} />
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          </div>

          <div className="hm-side">
            <JoinButton to={to("content")}>{t.nav.curriculum.seeContent}</JoinButton>
            <ModuleCard modules={modules} active={active} />
          </div>
        </div>
      </div>
    </section>
  );
}

function ModuleCard({ modules, active }: { modules: WayModule[]; active: number }) {
  const [shown, setShown] = useState(Math.max(0, active));
  const changing = active >= 0 && active !== shown;

  useEffect(() => {
    if (!changing) return;
    const timer = window.setTimeout(
      () => setShown(active),
      prefersReducedMotion() ? 0 : SWAP_MS,
    );
    return () => window.clearTimeout(timer);
  }, [active, changing]);

  // The owner's list may be shorter than the built-in one it takes over from.
  const at = Math.min(shown, modules.length - 1);
  const module = modules[at];
  if (module === undefined) return null;

  return (
    <div className={`hm-green ${changing ? "is-changing" : ""}`}>
      <div className="hm-number" aria-hidden="true">
        <span>{moduleNumber(at)}</span>
      </div>
      <div className="hm-green-body">
        <h3>
          <bdi dir="auto">{module.title}</bdi>
        </h3>
        <Details module={module} />
      </div>
    </div>
  );
}

function Details({ module }: { module: WayModule }) {
  const { t, locale } = useI18n();
  const { lessons } = module;
  const more = lessons.length - NAMES;

  const seconds = lessons.reduce((sum, lesson) => sum + (lesson.durationSec ?? 0), 0);
  const minutes = seconds === 0 ? null : Math.max(1, Math.round(seconds / 60));

  return (
    <>
      {module.summary === null ? null : <p dir="auto">{module.summary}</p>}
      {/*
       * A module with nothing in it yet says so.
       *
       * The public list keeps such a module and a student's own list drops
       * it, so the home page was promising a module that a paying student
       * never found, with nothing on the page to account for it. Saying it
       * is being prepared makes the two lists tell the same story.
       */}
      {lessons.length === 0 ? <small>{t.content.beingPrepared}</small> : (
        <>
          <ul>
            {lessons.slice(0, NAMES).map((lesson) => (
              <li key={lesson.id}>
                <bdi dir="auto">{lesson.title}</bdi>
              </li>
            ))}
            {more > 0 ? <li className="is-more">+{formatNumber(more, locale)}</li> : null}
          </ul>
          <small>
            {[
              t.content.lessons(lessons.length, formatNumber(lessons.length, locale)),
              ...(minutes === null
                ? []
                : [t.content.minutes(minutes, formatNumber(minutes, locale))]),
            ].join(t.content.comma)}
          </small>
        </>
      )}
    </>
  );
}
