import { useEffect, useState } from "react";

/**
 * Whether no film or sound is playing anywhere on the page.
 *
 * There is one box on this site that may appear over whatever somebody is
 * doing, and a film is the one thing it must never appear over: the home page
 * plays a showreel and the mentor's piece to camera, and a modal that steals
 * focus and locks scrolling in the middle of either is not a notice, it is an
 * interruption that also pauses nothing and leaves the sound running behind
 * the dark layer.
 *
 * `play` and `pause` do not bubble, so there is nothing to listen for on
 * `document` the ordinary way — but they do go through the capture phase,
 * which reaches every media element on the page including ones added later,
 * with no list to keep and no polling. `ended` and `emptied` are listened for
 * too: a film that runs to its end fires `ended` and, in some browsers,
 * nothing else.
 *
 * The answer is recomputed from the document rather than counted up and down,
 * because a count drifts — an element removed while playing fires no `pause`
 * and would hold the box shut for the rest of the visit.
 */
/*
 * `volumechange` is in the list because muting is one of the two ways a film
 * stops counting without stopping: the other is pressing pause.
 */
const WATCHED_EVENTS = ["play", "playing", "pause", "ended", "emptied", "volumechange"];

export function useNothingPlaying(): boolean {
  const [quiet, setQuiet] = useState(() => !anythingPlaying());

  useEffect(() => {
    const look = (): void => {
      setQuiet(!anythingPlaying());
    };

    for (const event of WATCHED_EVENTS) document.addEventListener(event, look, true);

    // Once on mount as well: an autoplaying film may already have started
    // before this ran, and its `play` is then in the past.
    look();

    return () => {
      for (const event of WATCHED_EVENTS) document.removeEventListener(event, look, true);
    };
  }, []);

  return quiet;
}

/**
 * A film or a sound that somebody is actually watching, running right now.
 *
 * `paused` is false from the moment play is asked for, which is what matters
 * here — the box must not land on somebody who has just pressed play and is
 * waiting for the first frame.
 *
 * Wallpaper does not count, and most of the film on this site is wallpaper.
 * The hero, the scene, the gallery tiles and the picture beside every sign-in
 * form are all `muted loop` and most are `aria-hidden`: nobody pressed play on
 * them, nobody can hear them, and they never stop. Treating those as "a film
 * is playing" does not protect anybody — it silently cancels the notice for
 * good on every page that has one, which is nearly every page.
 *
 * What is left is the real thing, and both halves of the test are on the site
 * today: the trailer is a `controls` player somebody pressed play on, and
 * anything with its sound up is being listened to. Fullscreen and
 * picture-in-picture count whatever else is true of them, because a film
 * filling the screen is unambiguous.
 */
function anythingPlaying(): boolean {
  const media = document.querySelectorAll<HTMLMediaElement>("video, audio");
  for (const element of media) {
    if (element.paused || element.ended) continue;
    if (beingWatched(element)) return true;
  }
  return false;
}

function beingWatched(element: HTMLMediaElement): boolean {
  // Something to drive it with: it is a player, not a backdrop.
  if (element.controls) return true;
  // Audible: somebody is listening, whether or not they chose to be.
  if (!element.muted && element.volume > 0) return true;
  return (
    document.fullscreenElement === element || document.pictureInPictureElement === element
  );
}
