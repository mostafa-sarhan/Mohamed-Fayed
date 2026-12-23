import { useEffect } from "react";
import { useBlocker } from "react-router-dom";

/**
 * Asks before leaving a page with changes that have not been saved.
 *
 * Two different mechanisms, because there are two different kinds of leaving
 * and neither one covers the other:
 *
 * **Inside the app** — a link, the back button, the sidebar — is React
 * Router's `useBlocker`, which hands back a decision to make. That is the one
 * that can show a real dialog, in the site's own words.
 *
 * **Out of the browser** — closing the tab, a reload, typing another address
 * — is `beforeunload`, which cannot show anything of our own: the browser
 * shows its own wording and ignores whatever string is returned. It is worth
 * having anyway, because it is the only thing that catches a closed tab, and
 * the generic question is better than losing the work silently.
 *
 * `beforeunload` is registered only while there is something to lose. A
 * listener that is always there blocks the back-forward cache for the whole
 * page, which makes every ordinary navigation slower for a dialog that would
 * never have appeared.
 */
export function useUnsavedChanges(dirty: boolean) {
  const blocker = useBlocker(({ currentLocation, nextLocation }) => {
    if (!dirty) return false;
    // Not for a change of query string on the page we are already on: that is
    // this page talking to itself, not the owner leaving.
    return currentLocation.pathname !== nextLocation.pathname;
  });

  useEffect(() => {
    if (!dirty) return;

    const ask = (event: BeforeUnloadEvent): void => {
      event.preventDefault();
      // Required by older browsers; the string itself is never shown.
      event.returnValue = "";
    };

    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [dirty]);

  return blocker;
}
