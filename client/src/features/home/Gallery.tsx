import { useCallback, useEffect, useRef, useState } from "react";
import { prefersReducedMotion } from "../../lib/motion";
import type { HomeContent, Work } from "./content.types";
import { useFilm } from "./use-film";
import { useSeen } from "./use-scroll";

/**
 * The work slider: three films at a time, the middle one full size, moving
 * along by itself.
 *
 * **It keeps moving under the mouse.** That is deliberate and is the one
 * thing here most likely to be read as a bug. A carousel that stops when the
 * pointer happens to cross it stops for everybody whose cursor is resting
 * where the page happens to scroll past, which on a phone-sized window is
 * most people — and it never restarts, because the pointer never leaves.
 * What a person can do is press a film, which pauses *that film*, and press
 * an arrow or a key, which moves the slider and tells it to wait.
 *
 * **It stops when it is off screen**, because a timer moving things nobody
 * is looking at is a timer spending a battery.
 */

/** How long each card holds the middle. */
const EVERY_MS = 2100;

/** How long the slider waits after somebody moves it by hand. */
const AFTER_A_PRESS_MS = 6000;

export function Gallery({ content }: { content: HomeContent }) {
  const { gallery, works } = content;
  const count = works.length;

  const [centre, setCentre] = useState(0);
  const [pausedUntil, setPausedUntil] = useState(0);
  const { ref: seenRef, seen } = useSeen<HTMLDivElement>({ margin: "0px 0px -20% 0px" });
  const onScreen = useRef(true);

  const still = prefersReducedMotion();

  const go = useCallback(
    (step: number, byHand: boolean) => {
      setCentre((at) => (at + step + count) % count);
      if (byHand) setPausedUntil(Date.now() + AFTER_A_PRESS_MS);
    },
    [count],
  );

  /* The clock. One interval for the whole slider, stopped when it is not on
     screen and while a press is still being respected. */
  useEffect(() => {
    if (still) return;

    const timer = window.setInterval(() => {
      if (!onScreen.current) return;
      if (Date.now() < pausedUntil) return;
      if (document.visibilityState === "hidden") return;
      setCentre((at) => (at + 1) % count);
    }, EVERY_MS);

    return () => window.clearInterval(timer);
  }, [count, pausedUntil, still]);

  /* Whether anybody can see it. */
  const track = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = track.current;
    if (!element) return;

    const observer = new IntersectionObserver(
      (entries) => {
        onScreen.current = entries.some((entry) => entry.isIntersecting);
      },
      { threshold: 0.2 },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  /* A swipe. Horizontal only: a vertical drag has to scroll the page, which
     is why `touch-action: pan-y` is on the element and why the threshold
     here is generous. */
  const start = useRef<{ x: number; y: number } | null>(null);
  const onTouchStart = (event: React.TouchEvent): void => {
    const touch = event.touches[0];
    if (touch) start.current = { x: touch.clientX, y: touch.clientY };
  };
  const onTouchEnd = (event: React.TouchEvent): void => {
    const from = start.current;
    const touch = event.changedTouches[0];
    start.current = null;
    if (!from || !touch) return;

    const dx = touch.clientX - from.x;
    const dy = touch.clientY - from.y;
    if (Math.abs(dx) < 42 || Math.abs(dx) < Math.abs(dy)) return;

    // The track is forced LTR so the maths is the same in both languages;
    // see the comment on the element.
    go(dx < 0 ? 1 : -1, true);
  };

  const onKeyDown = (event: React.KeyboardEvent): void => {
    if (event.key === "ArrowRight") {
      event.preventDefault();
      go(1, true);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      go(-1, true);
    }
  };

  return (
    <section className="mx-auto max-w-[1440px] px-4 pt-[clamp(64px,8vw,128px)] nav:px-20">
      <p className="mx-auto max-w-[34em] text-center text-[clamp(18px,1.55vw,23px)] leading-[1.6] text-muted">
        {gallery.lead}
      </p>

      <div
        ref={seenRef}
        className="relative mx-auto mt-[clamp(34px,4vw,60px)] max-w-[1040px]"
      >
        <div
          ref={track}
          role="group"
          aria-roledescription="carousel"
          aria-label={gallery.label}
          tabIndex={0}
          onKeyDown={onKeyDown}
          onTouchStart={onTouchStart}
          onTouchEnd={onTouchEnd}
          /*
           * Forced left-to-right, in both languages.
           *
           * The cards are positioned by a signed offset from the middle, and
           * in a right-to-left page `translateX(+1)` goes the other way — so
           * "next" and the right arrow key would disagree with each other in
           * Arabic. Pinning the track to LTR makes one set of numbers correct
           * everywhere; the captions inside are turned back.
           */
          dir="ltr"
          style={{ touchAction: "pan-y" }}
          className="relative overflow-clip rounded-[14px] pb-[54px] outline-offset-4"
        >
          {/* Holds the height from the first paint, so nothing below moves
              when the cards arrive. Same aspect as a card. */}
          <div className="invisible aspect-[9/16] w-[calc((100%-32px)/3)] nav:w-[calc((100%-32px)/3)]" />

          {works.map((work, index) => (
            <Card
              key={work.id}
              work={work}
              offset={shortestWay(index, centre, count)}
              dealt={seen || still}
              label={gallery.playPause}
            />
          ))}
        </div>

        <Arrow side="start" label={gallery.previous} onClick={() => go(-1, true)} />
        <Arrow side="end" label={gallery.next} onClick={() => go(1, true)} />
      </div>
    </section>
  );
}

/**
 * How many places away a card is, counted the short way round.
 *
 * Without this, going from the last card to the first would send every card
 * travelling the whole width of the list in the opposite direction.
 */
function shortestWay(index: number, centre: number, count: number): number {
  const raw = index - centre;
  const half = count / 2;
  if (raw > half) return raw - count;
  if (raw < -half) return raw + count;
  return raw;
}

function Card({
  work,
  offset,
  dealt,
  label,
}: {
  work: Work;
  /** 0 is the middle; ±1 the shoulders; beyond that, out of sight. */
  offset: number;
  /** False until the slider has been seen, so the cards deal in. */
  dealt: boolean;
  label: string;
}) {
  const middle = offset === 0;
  const far = Math.abs(offset) > 1;
  const film = useFilm({ wanted: middle, startAt: work.startAt });

  return (
    <figure
      className="absolute top-0 m-0 w-[calc((100%-32px)/3)] transition-[transform,opacity] duration-[750ms] ease-[cubic-bezier(.2,.7,.2,1)] motion-reduce:transition-none max-nav:w-[66%]"
      style={{
        left: "calc((100% - (100% - 32px) / 3) / 2)",
        transform: dealt
          ? `translateX(calc(${String(offset)} * (100% + 16px))) scale(${middle ? "1" : "0.93"})`
          : `translateX(0) scale(0.72) rotate(${String(offset * 5)}deg)`,
        opacity: dealt ? (far ? 0 : 1) : 0,
        zIndex: middle ? 2 : 1,
      }}
      // Out of sight and out of the way: a card nobody can see is not a stop
      // on the tab journey either.
      {...(far ? { "aria-hidden": true, inert: "" as unknown as boolean } : {})}
    >
      <div className="relative aspect-[9/16] overflow-clip rounded-[14px] bg-[#111]">
        <video
          ref={film.ref}
          src={work.src}
          poster={work.poster}
          muted
          loop
          playsInline
          preload={film.preload}
          aria-hidden="true"
          tabIndex={-1}
          className="absolute inset-0 h-full w-full object-cover"
        />

        {/* Pressing a film pauses that film and nothing else: the slider
            carries on, and the other two keep running.

            The symbol is drawn on hover, on focus, and on a film somebody
            actually stopped — not on every card that happens not to be the
            one in the middle, which would read as six paused films. */}
        <button
          type="button"
          onClick={film.toggle}
          aria-label={label}
          aria-pressed={film.pausedByHand}
          className="group absolute inset-0 grid w-full place-items-center text-white outline-offset-[-6px] transition-opacity duration-300"
        >
          <span
            className={`grid h-[76px] w-[76px] place-items-center rounded-full bg-black/35 backdrop-blur-[14px] transition-[opacity,scale] duration-300 group-hover:scale-100 group-hover:opacity-100 group-focus-visible:scale-100 group-focus-visible:opacity-100 motion-reduce:transition-none ${
              film.pausedByHand ? "scale-100 opacity-100" : "scale-125 opacity-0"
            }`}
          >
            <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true" fill="currentColor">
              {film.pausedByHand ? (
                <path d="M7 3.6 21 13 7 22.4z" />
              ) : (
                <path d="M8 4h4v18H8zM14 4h4v18h-4z" />
              )}
            </svg>
          </span>
        </button>
      </div>

      <figcaption className="flex justify-between gap-3 whitespace-nowrap pt-3 text-[15px] font-medium rtl:[direction:rtl]">
        {work.caption}
        <span className="text-muted">{work.index}</span>
      </figcaption>
    </figure>
  );
}

/**
 * One of the two arrows.
 *
 * `start` and `end` rather than left and right: the track is pinned LTR but
 * the arrows belong to the page, so in Arabic "previous" sits on the right
 * where the previous thing is.
 */
function Arrow({
  side,
  label,
  onClick,
}: {
  side: "start" | "end";
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className={`absolute top-[calc(50%-26px)] z-[4] grid h-12 w-12 -translate-y-1/2 place-items-center rounded-[11px] border border-white/50 bg-black/25 text-white backdrop-blur-[16px] transition-[background-color,scale] duration-200 hover:bg-black/50 active:scale-90 motion-reduce:transition-none ${
        side === "start" ? "start-3.5" : "end-3.5"
      }`}
    >
      <svg
        width="18"
        height="18"
        viewBox="0 0 20 20"
        aria-hidden="true"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={side === "start" ? "rotate-180 rtl:rotate-0" : "rtl:rotate-180"}
      >
        <path d="M7 4l6 6-6 6" />
      </svg>
    </button>
  );
}
