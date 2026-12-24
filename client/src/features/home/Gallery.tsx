import { useCallback, useEffect, useRef, useState } from "react";
import { prefersReducedMotion } from "../../lib/motion";
import type { HomeContent, Work } from "./content.types";
import { useFilm } from "./use-film";

/** How long each film holds the middle. */
const EVERY_MS = 1500;

/** How far a finger has to travel sideways to count as a swipe. */
const SWIPE_PX = 36;

/** How long after the mouse leaves before the slider carries on. */
const RESUME_MS = 350;

/** A focus arriving this soon after a press came from that press, not a key. */
const FROM_PRESS_MS = 400;

/**
 * The work slider: three films, the middle one full size, moving by itself.
 *
 * It waits while a real mouse rests on it or the keyboard is somewhere inside
 * it, so nothing moves out from under a reader, and carries on a moment
 * after the mouse leaves. The film in the middle goes on playing throughout:
 * only a press on it pauses the picture itself.
 *
 * Only a real mouse counts. A touch has no hover to end, and a focus a tap
 * put there is not keyboard focus, so neither can leave the slider stopped
 * for good.
 */
export function Gallery({ content }: { content: HomeContent }) {
  const { gallery, works } = content;
  const count = works.length;
  const still = prefersReducedMotion();

  const slider = useRef<HTMLDivElement>(null);
  const [centre, setCentre] = useState(0);
  const [held, setHeld] = useState(false);
  const [onScreen, setOnScreen] = useState(false);
  const [mouseOver, setMouseOver] = useState(false);
  const [focusInside, setFocusInside] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [deal, setDeal] = useState<"waiting" | "dealing" | "dealt">(still ? "dealt" : "waiting");

  const go = useCallback(
    (steps: number) => {
      setHeld(false);
      setCentre((at) => (((at + steps) % count) + count) % count);
    },
    [count],
  );

  useEffect(() => {
    const element = slider.current;
    if (!element) return;
    const observer = new IntersectionObserver(
      (entries) => setOnScreen(entries.at(-1)?.isIntersecting === true),
      { threshold: 0.25 },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  /* The cards are dealt out the first time the slider is seen. */
  useEffect(() => {
    if (onScreen) setDeal((was) => (was === "waiting" ? "dealing" : was));
  }, [onScreen]);
  useEffect(() => {
    if (deal !== "dealing") return;
    const timer = window.setTimeout(() => setDeal("dealt"), 1200);
    return () => window.clearTimeout(timer);
  }, [deal]);

  /* Attended: a mouse resting on it, or the keyboard inside it. The wait
     outlasts the mouse by a moment, so crossing the slider on the way
     somewhere else does not make it lurch the instant the pointer is off. */
  const attended = mouseOver || focusInside;
  useEffect(() => {
    if (attended) {
      setWaiting(true);
      return;
    }
    if (!waiting) return;
    const timer = window.setTimeout(() => setWaiting(false), RESUME_MS);
    return () => window.clearTimeout(timer);
  }, [attended, waiting]);

  /* Restarted by every move, so a press is always followed by a full turn. */
  useEffect(() => {
    if (still || !onScreen || held || waiting || count < 2 || deal === "waiting") return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") setCentre((at) => (at + 1) % count);
    }, EVERY_MS);
    return () => window.clearInterval(timer);
  }, [centre, count, deal, held, onScreen, still, waiting]);

  /* A swipe on glass or a drag with the mouse. The click that follows one is
     not a press on a film. */
  const from = useRef<number | null>(null);
  const swiped = useRef(false);
  const pressedAt = useRef(0);
  const onPointerDown = (event: React.PointerEvent): void => {
    pressedAt.current = Date.now();
    // A finger or a pen has no hover to end afterwards.
    if (event.pointerType !== "mouse") setMouseOver(false);
    from.current = event.clientX;
    swiped.current = false;
  };
  const onPointerUp = (event: React.PointerEvent): void => {
    if (from.current === null) return;
    const travelled = event.clientX - from.current;
    from.current = null;
    if (Math.abs(travelled) <= SWIPE_PX) return;
    swiped.current = true;
    go(travelled < 0 ? 1 : -1);
  };

  const onKeyDown = (event: React.KeyboardEvent): void => {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    event.preventDefault();
    go(event.key === "ArrowRight" ? 1 : -1);
  };

  return (
    <section className="hm-gallery hm-wide">
      <p>{gallery.lead}</p>

      {/* Left to right in both languages: the cards are placed by a signed
          distance from the middle. The captions are turned back in CSS. */}
      <div
        ref={slider}
        dir="ltr"
        role="group"
        aria-roledescription="carousel"
        aria-label={gallery.label}
        tabIndex={0}
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerCancel={() => {
          from.current = null;
          setMouseOver(false);
        }}
        onPointerEnter={(event) => {
          if (event.pointerType === "mouse") setMouseOver(true);
        }}
        // Whatever the pointer was, it has gone: this can never stay true.
        onPointerLeave={() => setMouseOver(false)}
        onFocus={() => {
          // Focus a press put there goes away with the press, not with a key.
          if (Date.now() - pressedAt.current > FROM_PRESS_MS) setFocusInside(true);
        }}
        onBlur={() => setFocusInside(false)}
        className={`hm-slider is-${deal}`}
      >
        <div className="hm-track">
          {works.map((work, index) => {
            const offset = shortestWay(index, centre, count);
            return (
              <Card
                key={work.id}
                work={work}
                offset={offset}
                held={held && offset === 0}
                playing={deal !== "waiting"}
                label={gallery.playPause}
                onPress={() => {
                  if (swiped.current) return;
                  if (offset === 0) setHeld((was) => !was);
                  else go(offset);
                }}
              />
            );
          })}
        </div>

        <Arrow side="previous" label={gallery.previous} onClick={() => go(-1)} />
        <Arrow side="next" label={gallery.next} onClick={() => go(1)} />
      </div>
    </section>
  );
}

/** How many places away a card is, counted the short way round the ring. */
function shortestWay(index: number, centre: number, count: number): number {
  const ahead = (((index - centre) % count) + count) % count;
  return ahead > count / 2 ? ahead - count : ahead;
}

function Card({
  work,
  offset,
  held,
  playing,
  label,
  onPress,
}: {
  work: Work;
  /** 0 is the middle, 1 and -1 the shoulders, anything else is out of sight. */
  offset: number;
  held: boolean;
  playing: boolean;
  label: string;
  onPress: () => void;
}) {
  const far = Math.abs(offset) > 1;
  const film = useFilm({ wanted: playing && !far && !held, startAt: work.startAt, src: work.src });

  /* A card going from one end of the ring to the other jumps there unseen
     instead of flying across the front. */
  const before = useRef(offset);
  const jumps = Math.abs(offset - before.current) > 2;
  useEffect(() => {
    before.current = offset;
  }, [offset]);

  return (
    <figure
      className={`hm-card ${offset === 0 ? "is-middle" : ""} ${far ? "is-far" : ""} ${
        jumps ? "is-jumping" : ""
      } ${held ? "is-held" : ""}`}
      style={{ "--offset": offset } as React.CSSProperties}
      {...(far ? { "aria-hidden": true, inert: "" as unknown as boolean } : {})}
    >
      <div className="hm-film">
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
        />
        <button type="button" onClick={onPress} aria-label={label} aria-pressed={held}>
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path d="M3 1v18l16-9z" fill="currentColor" />
          </svg>
        </button>
      </div>
      <figcaption>
        {work.caption}
        <span>{work.index}</span>
      </figcaption>
    </figure>
  );
}

function Arrow({
  side,
  label,
  onClick,
}: {
  side: "previous" | "next";
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      // Its own press, not the start of a swipe.
      onPointerDown={(event) => event.stopPropagation()}
      aria-label={label}
      className={`hm-arrow is-${side}`}
    >
      <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true">
        <path
          d={side === "previous" ? "M12.5 4 6.5 10l6 6" : "M7.5 4l6 6-6 6"}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
        />
      </svg>
    </button>
  );
}
