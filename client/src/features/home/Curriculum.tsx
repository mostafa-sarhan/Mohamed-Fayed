import { useEffect, useId, useRef, useState } from "react";
import {
  curriculumModules,
  type CurriculumModule,
} from "../../components/layout/curriculum-menu";
import { useI18n } from "../../i18n/useI18n";
import { prefersReducedMotion } from "../../lib/motion";
import type { HomeContent } from "./content.types";
import { RisingLines } from "./parts";
import { useFrame, useSeen } from "./use-scroll";

/** How long the card takes to empty before the next module comes in. */
const SWAP_MS = 230;

const isWide = (): boolean => window.innerWidth >= 900;

/**
 * The eight modules. On a computer the names are a tall list and a green card
 * beside it shows whichever one is in the middle of the screen. On a phone
 * each name opens its own details underneath.
 *
 * The modules come from the same file the navbar's menu reads. One list.
 */
export function Curriculum({ content }: { content: HomeContent }) {
  const { lang } = useI18n();
  const modules = curriculumModules(lang);
  const [active, setActive] = useState(0);
  const { ref: heading, seen } = useSeen<HTMLHeadingElement>();
  const list = useRef<HTMLOListElement>(null);
  /** While a press is scrolling the page, the scroll does not choose. */
  const heldUntil = useRef(0);
  const id = useId();
  const outcomeLabel = content.curriculum.outcomeLabel;

  useFrame(list, (height) => {
    if (!list.current || !isWide() || performance.now() < heldUntil.current) return;
    let nearest = 0;
    let distance = Number.POSITIVE_INFINITY;
    Array.from(list.current.children).forEach((row, index) => {
      const box = row.getBoundingClientRect();
      const away = Math.abs(box.top + box.height / 2 - height / 2);
      if (away < distance) {
        distance = away;
        nearest = index;
      }
    });
    setActive(nearest);
  });

  const press = (index: number, button: HTMLElement): void => {
    if (!isWide()) {
      setActive((was) => (was === index ? -1 : index));
      return;
    }
    heldUntil.current = performance.now() + 900;
    setActive(index);
    const box = button.getBoundingClientRect();
    window.scrollTo({
      top: window.scrollY + box.top + box.height / 2 - window.innerHeight / 2,
      behavior: prefersReducedMotion() ? "auto" : "smooth",
    });
  };

  return (
    <section id="course" className="hm-curriculum">
      <div className="hm-wide">
        <h2 ref={heading} className={`hm-rise ${seen ? "is-in" : ""}`}>
          <RisingLines lines={content.curriculum.headingLines} />
        </h2>

        <div className="hm-modules">
          <ol ref={list}>
            {modules.map((module, index) => (
              <li key={module.title} className={index === active ? "is-on" : ""}>
                <button
                  type="button"
                  aria-expanded={index === active}
                  aria-controls={`${id}-${String(index)}`}
                  onClick={(event) => press(index, event.currentTarget)}
                >
                  {module.title}
                </button>
                <div id={`${id}-${String(index)}`} className="hm-details">
                  <div>
                    <Details module={module} outcomeLabel={outcomeLabel} />
                  </div>
                </div>
              </li>
            ))}
          </ol>

          <ModuleCard modules={modules} active={active} outcomeLabel={outcomeLabel} />
        </div>
      </div>
    </section>
  );
}

function ModuleCard({
  modules,
  active,
  outcomeLabel,
}: {
  modules: CurriculumModule[];
  active: number;
  outcomeLabel: string;
}) {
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

  const module = modules[shown];
  if (module === undefined) return null;

  return (
    <div className={`hm-green ${changing ? "is-changing" : ""}`}>
      <div className="hm-number" aria-hidden="true">
        <span>{shown + 1}</span>
      </div>
      <div className="hm-green-body">
        <Details module={module} outcomeLabel={outcomeLabel} />
      </div>
    </div>
  );
}

function Details({ module, outcomeLabel }: { module: CurriculumModule; outcomeLabel: string }) {
  return (
    <>
      <p>{module.summary}</p>
      <ul>
        {module.points.map((point) => (
          <li key={point}>{point}</li>
        ))}
      </ul>
      <small>{outcomeLabel}</small>
      <strong>{module.outcome}</strong>
    </>
  );
}
