import { useEffect, useRef, useState } from "react";
import { prefersReducedMotion } from "../../lib/motion";

/**
 * When a film on this page is allowed to load, and when it is allowed to
 * play.
 *
 * There are ten short films on the home page. Decoded all at once they are
 * more video than a phone has decoders for, and the browser's answer to that
 * is not an error — it is to drop frames in whichever one it feels like,
 * which looks exactly like a slow site. So this file holds the whole policy,
 * in one place, and every film on the page obeys it:
 *
 * - **Nothing loads until it is nearly on screen.** `preload="none"` until
 *   the film is within a screen's height, then `metadata`. A poster carries
 *   the page until then, so the gallery is a gallery of stills before it is
 *   anything else and reads at once on a cold load.
 * - **Nothing plays unless it is on screen.** Off screen it is paused, not
 *   hidden: a paused film costs nothing and a playing one costs a decoder.
 * - **At most four play at once.** The brief's number, and a good one: three
 *   in the scene or three in the gallery, and one to spare while the page
 *   moves from one to the other. Beyond that, films wait their turn.
 * - **Nothing plays under `prefers-reduced-motion`.** The poster is the
 *   finished state. This is not a degraded view: it is what somebody who
 *   asked for less movement asked for.
 *
 * Muted and `playsInline` throughout, which is also what makes autoplay
 * allowed at all — a browser refuses to start a film with sound, and refusing
 * is the right default.
 */

/** The most films allowed to run at the same time. */
const MOST_AT_ONCE = 4;

/** How far ahead of the viewport a film starts loading. */
const LOAD_MARGIN = "100% 0px";

const playing = new Set<HTMLVideoElement>();

/** Films that want to play and were refused, waiting for a turn. */
const waiting = new Set<() => void>();

/**
 * Asks for permission to play. Returns false when the page is already at its
 * limit — the caller leaves the poster up, which is a perfectly good picture.
 */
function claim(video: HTMLVideoElement): boolean {
  if (playing.has(video)) return true;
  if (playing.size >= MOST_AT_ONCE) return false;
  playing.add(video);
  return true;
}

function release(video: HTMLVideoElement): void {
  if (!playing.delete(video) || waiting.size === 0) return;
  // A decoder is free: whoever was refused one asks again.
  const asked = [...waiting];
  waiting.clear();
  queueMicrotask(() => asked.forEach((ask) => ask()));
}

export type FilmState = {
  /** Attach to the <video>. */
  ref: React.RefObject<HTMLVideoElement>;
  /** Pass straight to the element: "none" until it is worth loading. */
  preload: "none" | "metadata";
};

/**
 * One film's share of the policy above.
 *
 * `wanted` is the section's opinion — "this is the card in the middle", "this
 * panel has lit up". It is necessary but not sufficient: the film also has to
 * be on screen, motion has to be allowed, and there has to be a decoder
 * going spare.
 */
export function useFilm({
  wanted,
  startAt = 0,
  src,
}: {
  wanted: boolean;
  /** Where the film is most itself; playback starts here rather than at 0. */
  startAt?: number;
  /** Given where the file itself may change, so the new one starts too. */
  src?: string;
}): FilmState {
  const ref = useRef<HTMLVideoElement>(null);
  const [near, setNear] = useState(false);

  const still = prefersReducedMotion();

  /* Near the screen: worth loading. */
  useEffect(() => {
    const element = ref.current;
    if (!element || near) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setNear(true);
          observer.disconnect();
        }
      },
      { rootMargin: LOAD_MARGIN },
    );

    observer.observe(element);
    return () => observer.disconnect();
  }, [near]);

  /* On the screen: may play, if everything else agrees. */
  useEffect(() => {
    const element = ref.current;
    if (!element || still) return;

    let onScreen = false;

    const settle = (): void => {
      const should = onScreen && wanted && document.visibilityState === "visible";

      if (should && claim(element)) {
        // Start where the film is most itself. Only on a first play or after
        // a stop — never mid-run, which would stutter it every frame.
        if (element.currentTime < startAt - 0.05 || element.currentTime === 0) {
          try {
            element.currentTime = startAt;
          } catch {
            // Metadata is not in yet; it will start from the beginning this
            // once, which is a far smaller problem than throwing here.
          }
        }
        void element.play().catch(() => {
          // A browser may still refuse — low power mode, a data saver.
          // The poster stays, and nothing is broken.
          release(element);
        });
        return;
      }

      if (should) waiting.add(settle);
      element.pause();
      release(element);
    };

    const observer = new IntersectionObserver(
      (entries) => {
        onScreen = entries.some((entry) => entry.isIntersecting);
        settle();
      },
      { threshold: 0.1 },
    );

    observer.observe(element);
    // A hidden tab stops its films, and coming back starts them again.
    document.addEventListener("visibilitychange", settle);
    settle();

    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", settle);
      waiting.delete(settle);
      element.pause();
      release(element);
    };
  }, [wanted, startAt, still, src]);

  return {
    ref,
    preload: near && !still ? "metadata" : "none",
  };
}
