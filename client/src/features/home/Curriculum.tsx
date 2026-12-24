import { useId, useRef, useState } from "react";
import { curriculumModules } from "../../components/layout/curriculum-menu";
import { useI18n } from "../../i18n/useI18n";
import { prefersReducedMotion } from "../../lib/motion";
import type { HomeContent } from "./content.types";
import { clamp, useScroll, useSeen } from "./use-scroll";

/**
 * The eight modules, one open at a time, with a green card that follows the
 * open one down the list.
 *
 * The list is an accordion and nothing more clever than that: a button per
 * module with `aria-expanded`, and the panel it controls underneath it. The
 * card is decoration drawn beside it — a number and a bar that slide to
 * wherever the open module is — and it says nothing a reader needs, because
 * the module it is pointing at is already open and already says it.
 *
 * The modules come from the same file the navbar's menu reads. One list.
 */
export function Curriculum({ content }: { content: HomeContent }) {
  const { lang } = useI18n();
  const modules = curriculumModules(lang);
  const [open, setOpen] = useState(0);
  const panelId = useId();

  const { ref, seen } = useSeen<HTMLElement>();

  return (
    <section
      ref={ref}
      id="course"
      className="mx-auto max-w-[1440px] scroll-mt-24 px-4 py-[clamp(64px,9vw,140px)] nav:px-20"
    >
      <h2 className="text-balance text-[clamp(32px,4.6vw,68px)] font-medium leading-[1.25] ltr:leading-[1.04] ltr:tracking-[-0.04em]">
        {content.curriculum.headingLines.map((line, index) => (
          <span key={line} className="block overflow-clip pb-[0.06em]">
            <span
              className="block transition-[transform,opacity] duration-[800ms] ease-[cubic-bezier(.2,.7,.2,1)] motion-reduce:transition-none"
              style={{
                transitionDelay: `${String(index * 100)}ms`,
                transform: seen ? "translateY(0)" : "translateY(108%)",
                opacity: seen ? 1 : 0,
              }}
            >
              {line}
            </span>
          </span>
        ))}
      </h2>

      <div className="mt-[clamp(32px,4vw,64px)] grid gap-10 nav:grid-cols-[1fr_320px] nav:items-start">
        <ol className="list-none p-0">
          {modules.map((module, index) => {
            const isOpen = index === open;
            return (
              <li key={module.title} className="border-t border-line last:border-b">
                <h3 className="m-0">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    aria-controls={`${panelId}-${String(index)}`}
                    onClick={() => setOpen(isOpen ? -1 : index)}
                    className="flex w-full cursor-pointer items-center gap-4 border-0 bg-transparent py-5 text-start text-[clamp(18px,1.7vw,26px)] font-medium text-ink"
                  >
                    <span className="w-7 flex-none text-[14px] tabular-nums text-muted">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <span className="flex-1">{module.title}</span>
                    <svg
                      width="20"
                      height="20"
                      viewBox="0 0 20 20"
                      aria-hidden="true"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.6"
                      strokeLinecap="round"
                      className={`flex-none text-muted transition-transform duration-300 motion-reduce:transition-none ${
                        isOpen ? "rotate-45" : ""
                      }`}
                    >
                      <path d="M10 4v12M4 10h12" />
                    </svg>
                  </button>
                </h3>

                {/* `grid-template-rows` from 0fr to 1fr, so the panel opens to
                    the height of its own content without anybody measuring
                    it, and closes to nothing. `hidden` would make it
                    unanimatable; a fixed max-height would be a guess. */}
                <div
                  id={`${panelId}-${String(index)}`}
                  className={`grid transition-[grid-template-rows] duration-300 ease-out motion-reduce:transition-none ${
                    isOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
                  }`}
                >
                  <div className="overflow-clip">
                    <div className="ps-11 pb-6 pe-2">
                      <p className="text-[clamp(15px,1.15vw,17px)] leading-[1.6] text-muted">
                        {module.summary}
                      </p>

                      <ul className="mt-3.5 flex list-none flex-wrap gap-x-2 gap-y-2 p-0">
                        {module.points.map((point) => (
                          <li
                            key={point}
                            className="rounded-full bg-chip px-3 py-1.5 text-[13px] text-muted"
                          >
                            {point}
                          </li>
                        ))}
                      </ul>

                      <p className="mt-4 text-[13px] uppercase tracking-[0.1em] text-muted rtl:tracking-normal">
                        {content.curriculum.outcomeLabel}
                      </p>
                      <p className="mt-1 text-[clamp(16px,1.3vw,20px)] font-medium">
                        {module.outcome}
                      </p>
                    </div>
                  </div>
                </div>
              </li>
            );
          })}
        </ol>

        <FollowingCard count={modules.length} open={open} />
      </div>
    </section>
  );
}

/**
 * The green card that follows the open module.
 *
 * Sticky, so it stays beside the list while the list is scrolled, and the
 * number inside it changes to whichever module is open. Hidden below 900px:
 * on a phone it would be a card above a list saying what is open in the list,
 * which the list already shows.
 *
 * `aria-hidden`, because every word on it is a restatement of the open
 * module's own heading.
 */
function FollowingCard({ count, open }: { count: number; open: number }) {
  const card = useRef<HTMLDivElement>(null);
  const [glow, setGlow] = useState(() => (prefersReducedMotion() ? 1 : 0));

  useScroll(() => {
    const element = card.current;
    if (!element) return;
    const box = element.getBoundingClientRect();

    /*
     * Full strength once it is properly in view, so it arrives rather than
     * being there from the top of the page.
     *
     * The height is checked before it is divided by. A window with no height
     * sounds impossible and is not: a page rendered in a frame that is
     * `display: none` — which is how the dashboard's preview hides on a
     * phone — measures zero, and `0 / 0` is NaN. An opacity of NaN draws
     * nothing and warns in the console on every frame.
     */
    const height = window.innerHeight;
    setGlow(height <= 0 ? 1 : clamp((height - box.top) / (height * 0.55)));
  });

  const shown = open < 0 ? 0 : open;

  return (
    <div
      ref={card}
      aria-hidden="true"
      className="sticky top-28 hidden overflow-clip rounded-[20px] bg-accent p-6 text-on-accent nav:block"
      style={{ opacity: 0.25 + 0.75 * glow }}
    >
      <div className="overflow-clip">
        <span
          className="block text-[86px] font-medium leading-none transition-transform duration-500 ease-[cubic-bezier(.2,.7,.2,1)] motion-reduce:transition-none"
          style={{ transform: `translateY(${String(-shown * 100)}%)` }}
        >
          {Array.from({ length: count }, (_, index) => (
            <span key={index} className="block tabular-nums">
              {String(index + 1).padStart(2, "0")}
            </span>
          ))}
        </span>
      </div>

      <div className="mt-6 h-1 rounded-full bg-on-accent/25">
        <div
          className="h-full rounded-full bg-on-accent transition-[width] duration-500 ease-out motion-reduce:transition-none"
          style={{ width: `${String(((shown + 1) / count) * 100)}%` }}
        />
      </div>
    </div>
  );
}
