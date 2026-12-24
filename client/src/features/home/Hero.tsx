import { useRef } from "react";
import { Link } from "react-router-dom";
import { useI18n } from "../../i18n/useI18n";
import { prefersReducedMotion } from "../../lib/motion";
import type { Fact, HomeContent } from "./content.types";
import { clamp, progressThrough, useScroll, useSeen } from "./use-scroll";

/**
 * The opening: the promise, the paragraph, the two ways in, and the trailer
 * still that grows as you scroll past it.
 *
 * The heading rises a line at a time on first paint. It is a `<h1>` with the
 * lines inside it, each clipped by its own wrapper, so what rises is the text
 * itself and what a screen reader hears is one heading — not three.
 */
export function Hero({
  content,
  joinHref,
  instapayHref,
}: {
  content: HomeContent;
  /** Where "Join the course" goes. One function decides; see destinations.ts. */
  joinHref: string;
  instapayHref: string | null;
}) {
  const { hero } = content;
  const { seen, ref } = useSeen<HTMLElement>({ margin: "0px" });

  return (
    <section
      ref={ref}
      className="mx-auto grid max-w-[1440px] gap-x-12 gap-y-7 px-4 pb-10 pt-[clamp(40px,7vw,96px)] nav:grid-cols-[1.05fr_1fr] nav:items-end nav:px-20"
    >
      <h1 className="text-balance text-[clamp(34px,5.4vw,78px)] font-medium leading-[1.3] ltr:leading-[1.02] ltr:tracking-[-0.045em]">
        {hero.headingLines.map((line, index) => (
          // overflow-clip on the wrapper is what makes the line appear from
          // nowhere rather than sliding in from under the header.
          <span key={line} className="block overflow-clip pb-[0.06em]">
            <span
              className="block transition-[transform,opacity] duration-[900ms] ease-[cubic-bezier(.2,.7,.2,1)] motion-reduce:transition-none"
              style={{
                transitionDelay: `${String(index * 110)}ms`,
                transform: seen ? "translateY(0)" : "translateY(104%)",
                opacity: seen ? 1 : 0,
              }}
            >
              {line}
            </span>
          </span>
        ))}
      </h1>

      <div className="max-w-[46em]">
        <p className="text-[clamp(16px,1.25vw,19px)] leading-[1.7] text-muted">{hero.body}</p>

        <div className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-3">
          <JoinButton to={joinHref}>{hero.join}</JoinButton>
          {instapayHref === null ? null : (
            <a
              href={instapayHref}
              className="text-[15px] font-medium underline underline-offset-4 hover:text-ink"
            >
              {hero.instapay}
            </a>
          )}
        </div>
      </div>
    </section>
  );
}

/** The green pill with the arrow tile, as the design's `.go` draws it. */
export function JoinButton({
  to,
  children,
  className = "",
}: {
  to: string;
  children: string;
  className?: string;
}) {
  return (
    <Link
      to={to}
      className={`group inline-flex h-[60px] items-center gap-5 rounded-[14px] bg-accent pe-2 ps-[22px] text-[17px] font-semibold text-on-accent transition-colors duration-200 hover:bg-accent-2 ${className}`}
    >
      <span>{children}</span>
      <span className="grid h-11 w-11 flex-none place-items-center rounded-[9px] bg-accent-soft transition-transform duration-300 ease-out group-hover:translate-x-[4px] motion-reduce:transition-none rtl:group-hover:-translate-x-[4px]">
        <svg
          width="18"
          height="18"
          viewBox="0 0 20 20"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="rtl:-scale-x-100"
        >
          <path d="M4 10h12M11.5 5.5 16 10l-4.5 4.5" />
        </svg>
      </span>
    </Link>
  );
}

/**
 * The trailer still, which grows a little as it comes up the screen.
 *
 * The growth is a `scale` on the picture inside a clipped box, so the box
 * never changes size and nothing below it moves — a layout shift here would
 * be the worst kind, since it is the tallest thing on the page.
 *
 * **With no trailer filmed there is no play button.** The design draws one;
 * drawing it anyway would be a control that does nothing, which is worse than
 * a picture. A quiet line says what the space is for instead.
 */
export function Trailer({ content }: { content: HomeContent }) {
  const { trailer } = content;
  const { t } = useI18n();
  const box = useRef<HTMLDivElement>(null);
  const picture = useRef<HTMLImageElement>(null);

  useScroll(() => {
    const frame = box.current;
    const image = picture.current;
    if (!frame || !image) return;

    const seen = progressThrough(frame.getBoundingClientRect(), window.innerHeight);
    // 1.14 → 1.00 across the pass. Transform only: no layout, no paint of
    // anything but this element.
    image.style.transform = `scale(${String(1.14 - 0.14 * clamp(seen * 1.3)).slice(0, 6)})`;
  });

  return (
    <div className="mx-auto max-w-[1440px] px-4 nav:px-20">
      <div
        ref={box}
        className="relative aspect-[16/9] overflow-clip rounded-[18px] bg-chip nav:rounded-[26px]"
      >
        <img
          ref={picture}
          src={trailer.poster}
          alt={trailer.alt}
          width={1600}
          height={900}
          /*
           * The largest thing above the fold, and the one image worth
           * fetching before anything else.
           *
           * Spelled lowercase and spread, because React 18 does not know the
           * `fetchPriority` property and passes an unrecognised camelCase
           * prop through with a warning. The attribute itself is what the
           * browser reads, and this is the attribute.
           */
          {...{ fetchpriority: "high" }}
          decoding="async"
          className="absolute inset-0 h-full w-full object-cover will-change-transform"
          style={prefersReducedMotion() ? undefined : { transform: "scale(1.14)" }}
        />

        {trailer.src === null ? (
          <p
            role="status"
            className="absolute inset-x-4 bottom-4 mx-auto w-fit rounded-full bg-overlay px-4 py-2 text-[13px] text-white backdrop-blur-sm"
          >
            {trailer.pending}
          </p>
        ) : (
          <button
            type="button"
            /* It does not follow the mouse. A play button that slides away
               from the pointer is a joke the second time and an obstacle
               every time after that. */
            className="absolute inset-0 m-auto flex h-fit w-fit items-center gap-3 rounded-full bg-overlay px-5 py-3.5 text-[15px] font-medium text-white backdrop-blur-[14px] transition-colors duration-200 hover:bg-black/60"
          >
            <span className="grid h-7 w-7 place-items-center rounded-full bg-white text-black">
              <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" fill="currentColor">
                <path d="M3 1.6 10 6 3 10.4z" />
              </svg>
            </span>
            {trailer.play}
          </button>
        )}
      </div>

      <p className="sr-only">{t.common.brand}</p>
    </div>
  );
}

/** The four facts, as a description list, because that is what they are. */
export function Facts({ facts }: { facts: Fact[] }) {
  return (
    <dl className="mx-auto mt-[clamp(40px,6vw,90px)] grid max-w-[1440px] gap-x-10 gap-y-7 px-4 nav:grid-cols-4 nav:px-20">
      {facts.map((fact) => (
        <div key={fact.id} className="border-t border-line pt-4">
          <dt className="text-[13px] uppercase tracking-[0.1em] text-muted rtl:tracking-normal">
            {fact.term}
          </dt>
          <dd className="mt-2 text-[clamp(16px,1.2vw,18px)] leading-[1.55]">{fact.detail}</dd>
        </div>
      ))}
    </dl>
  );
}
