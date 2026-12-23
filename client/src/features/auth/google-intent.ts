import { prefetchGoogleIdentity, preconnectGoogle } from "../../lib/google-identity";
import { GOOGLE_INTENT_PATHS } from "../../routes/paths";

/**
 * Starts loading Google's script the moment someone looks like they are
 * heading for a page that has a Google button.
 *
 * The script is the slowest thing on those pages and nothing about it depends
 * on the page being open yet. Hovering "Sign in" in the navbar, tabbing to it,
 * or touching it is a good enough signal: by the time the route mounts, the
 * script is usually already in the cache.
 *
 * Deliberately not on load. The home page does not talk to Google because
 * somebody might later sign in — it talks to Google because somebody is
 * visibly on their way there.
 */

/*
 * Both languages' sign-in and sign-up addresses, and the two old ones without
 * a language — someone following "/login" from an old link is heading for the
 * same page and should get the same head start. Generated from the one list
 * of pages, so a new language is covered without touching this file.
 */
const AUTH_PATHS = GOOGLE_INTENT_PATHS;

/** Same-origin links only; an external href is never one of our routes. */
function pointsAtAuth(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;

  const link = target.closest("a[href]");
  if (!(link instanceof HTMLAnchorElement)) return false;
  if (link.origin !== window.location.origin) return false;

  return AUTH_PATHS.has(link.pathname);
}

/**
 * Watches for that intent, once.
 *
 * Capture phase, because pointerenter and focus do not bubble. Passive,
 * because this never cancels anything. The listeners take themselves off at
 * the first hit: the work is one load per page lifetime, so after that every
 * pointer move spent asking "was that a sign-in link?" would be wasted.
 */
export function watchForGoogleIntent(): () => void {
  const events = ["pointerenter", "focus", "touchstart"] as const;
  let done = false;

  const onIntent = (event: Event): void => {
    if (done || !pointsAtAuth(event.target)) return;
    done = true;
    stop();
    preconnectGoogle();
    prefetchGoogleIdentity();
  };

  const stop = (): void => {
    for (const name of events) {
      document.removeEventListener(name, onIntent, { capture: true });
    }
  };

  for (const name of events) {
    document.addEventListener(name, onIntent, { capture: true, passive: true });
  }

  return stop;
}
