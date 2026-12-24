import { useEffect, useRef } from "react";
import { GOOGLE_CLIENT_ID } from "../../config/env";
import { loadGoogleIdentity } from "../../lib/google-identity";

/**
 * One Tap: the card offering whichever Google account the browser already
 * knows about.
 *
 * **On the sign-in and sign-up pages, and nowhere else.** That restriction is
 * the whole design of it. On these two screens somebody arrived meaning to
 * sign in, and being shown the account they already have is the shortest
 * version of what they came to do. On the home page the same card is an
 * interruption: a box over the course they are reading about, asking for
 * something they have not asked to do, from a third party, before they have
 * decided anything. So this component is mounted by two pages by hand rather
 * than put into the layout, which would quietly put it on all of them.
 *
 * It renders nothing of its own. Google draws the card into `parentId` when
 * there is one to draw, and when there is not — no client id, no Google
 * session, a browser that blocks third-party storage, somebody who dismissed
 * it — nothing at all happens and the page is exactly as complete as it was.
 * There is no fallback to write, because One Tap is never the only way in:
 * the button and the email form are both right there.
 */
export function GoogleOneTap({
  onCredential,
  parentId,
}: {
  onCredential: (credential: string) => void;
  /** The element Google draws the card into, so it does not float over the header. */
  parentId: string;
}) {
  // Google keeps the callback from the call that initialised it, so the live
  // one is held in a ref rather than re-initialising on every render.
  const latest = useRef(onCredential);
  useEffect(() => {
    latest.current = onCredential;
  }, [onCredential]);

  useEffect(() => {
    const clientId = GOOGLE_CLIENT_ID;
    if (!clientId) return;

    let active = true;
    let api: Awaited<ReturnType<typeof loadGoogleIdentity>> | null = null;

    void loadGoogleIdentity()
      .then((loaded) => {
        if (!active) return;
        api = loaded;

        loaded.initialize({
          client_id: clientId,
          callback: (response) => {
            if (response.credential) latest.current(response.credential);
          },
          /*
           * Never signed in by a card appearing. `auto_select` would sign
           * somebody in without a press at all, which is a thing that should
           * not happen to anybody, and `cancel_on_tap_outside` means a click
           * anywhere else dismisses it rather than trapping the page.
           */
          auto_select: false,
          cancel_on_tap_outside: true,
          ux_mode: "popup",
          prompt_parent_id: parentId,
          itp_support: true,
        });

        /*
         * Feature-checked, not assumed.
         *
         * `loaded` is a third party's object off a script tag, so what it
         * actually carries is whatever Google served this morning. One Tap is
         * the optional half of a library whose other half — the button — is
         * what people need; a `prompt` that is missing or renamed must leave
         * the sign-in page working, not throw inside an effect and take the
         * form down with it.
         */
        if (typeof loaded.prompt === "function") loaded.prompt();
      })
      .catch(() => {
        // Blocked, offline, or unreachable. The button handles the same
        // failure by removing itself; here there is simply no card.
      });

    return () => {
      active = false;
      // Leaving the page closes the card. Without this it outlives the route
      // that asked for it and ends up over the home page.
      if (typeof api?.cancel === "function") api.cancel();
    };
  }, [parentId]);

  return null;
}
