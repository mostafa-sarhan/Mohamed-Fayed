import { useCallback, useEffect, useRef, useState } from "react";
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
 *   in the scene plus one in the gallery is the most that can be genuinely
 *   looked at. Beyond that, films wait their turn.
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
  playing.delete(video);
}

export type FilmState = {
  /** Attach to the <video>. */
  ref: React.RefObject<HTMLVideoElement>;
  /** Pass straight to the element: "none" until it is worth loading. */
  preload: "none" | "metadata";
  /** True while it is actually running, for a play/pause control's label. */
  running: boolean;
  /**
   * True only when somebody pressed pause on this film.
   *
   * Distinct from `!running`, which is also true of a film that is simply not
   * the one being shown. A play symbol over every card that is not the
   * current one reads as six paused films; the symbol belongs on the one film
   * a person actually stopped.
   */
  pausedByHand: boolean;
  /** For a control that lets somebody stop one film without stopping the rest. */
  toggle: () => void;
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
}: {
  wanted: boolean;
  /** Where the film is most itself; playback starts here rather than at 0. */
  startAt?: number;
}): FilmState {
  const ref = useRef<HTMLVideoElement>(null);
  const [near, setNear] = useState(false);
  const [running, setRunning] = useState(false);
  /** Set when somebody presses pause: their decision outranks the section's. */
  const [stoppedByHand, setStoppedByHand] = useState(false);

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
      const should = onScreen && wanted && !stoppedByHand;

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
        void element.play().then(
          () => setRunning(true),
          () => {
            // A browser may still refuse — low power mode, a data saver.
            // The poster stays, and nothing is broken.
            release(element);
            setRunning(false);
          },
        );
        return;
      }

      element.pause();
      release(element);
      setRunning(false);
    };

    const observer = new IntersectionObserver(
      (entries) => {
        onScreen = entries.some((entry) => entry.isIntersecting);
        settle();
      },
      { threshold: 0.1 },
    );

    observer.observe(element);
    settle();

    return () => {
      observer.disconnect();
      element.pause();
      release(element);
    };
  }, [wanted, stoppedByHand, startAt, still]);

  /* Leaving the page, or the tab being hidden, stops everything. */
  useEffect(() => {
    const element = ref.current;
    if (!element) return;

    const onHidden = (): void => {
      if (document.visibilityState === "hidden") {
        element.pause();
        release(element);
        setRunning(false);
      }
    };

    document.addEventListener("visibilitychange", onHidden);
    return () => document.removeEventListener("visibilitychange", onHidden);
  }, []);

  const toggle = useCallback(() => {
    setStoppedByHand((was) => !was);
  }, []);

  return {
    ref,
    preload: near && !still ? "metadata" : "none",
    running,
    pausedByHand: stoppedByHand,
    toggle,
  };
}
