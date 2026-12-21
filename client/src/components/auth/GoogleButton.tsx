import { useCallback, useEffect, useRef, useState } from "react";
import { GOOGLE_CLIENT_ID } from "../../config/env";
import { useTheme } from "../../features/theme/useTheme";
import { loadGoogleIdentity, type GoogleIdApi } from "../../lib/google-identity";
import { OrDivider } from "./OrDivider";

/**
 * The button Google draws, and the "or" rule under it.
 *
 * The markup is Google's own: their script renders it into this container, so
 * the logo, the wording and the consent flow are theirs rather than a copy of
 * them. What is ours is the frame — the width it takes, the theme it is drawn
 * in, and the fact that it is simply absent when it cannot work.
 */

/** The widest the design's column gets. */
const MAX_WIDTH = 400;

/**
 * Reserved while the script is in flight.
 *
 * Google's large pill is 44px of button; the 24px below it is the gap the
 * divider sits in. Holding the space means the email fields do not jump down
 * the page a moment after it is painted.
 */
const RESERVED_HEIGHT = 44;

type Props = {
  /** Called with Google's ID token once someone has signed in. */
  onCredential: (credential: string) => void;
};

export function GoogleButton({ onCredential }: Props) {
  const { theme } = useTheme();
  const container = useRef<HTMLDivElement>(null);
  const [api, setApi] = useState<GoogleIdApi | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [width, setWidth] = useState(MAX_WIDTH);

  // The callback Google keeps is the one from the render that initialised it,
  // so hold the current one in a ref rather than re-initialising on every
  // change of props.
  const latest = useRef(onCredential);
  useEffect(() => {
    latest.current = onCredential;
  }, [onCredential]);

  const handle = useCallback((response: { credential?: string }) => {
    // A response with no credential is a cancelled or failed sign-in. Google
    // has already closed its window; there is nothing to tell anyone.
    if (response.credential) latest.current(response.credential);
  }, []);

  /* Load the script and initialise, once. */
  useEffect(() => {
    // Copied into a local: an imported binding is not narrowed inside the
    // callback below.
    const clientId = GOOGLE_CLIENT_ID;
    if (!clientId) return;

    let active = true;

    loadGoogleIdentity()
      .then((loaded) => {
        if (!active) return;
        loaded.initialize({
          client_id: clientId,
          callback: handle,
          // A popup, so the page — and anything typed into the email form —
          // survives the round trip.
          ux_mode: "popup",
          // No One Tap, and nobody signed in by a prompt they did not ask for.
          auto_select: false,
          cancel_on_tap_outside: true,
        });
        setApi(loaded);
      })
      .catch(() => {
        if (active) setUnavailable(true);
      });

    return () => {
      active = false;
    };
  }, [handle]);

  /* Track the column width, so Google's button matches the fields above it. */
  useEffect(() => {
    const element = container.current;
    if (!element) return;

    const measure = (): void => {
      const measured = Math.round(element.getBoundingClientRect().width);
      if (measured > 0) setWidth(Math.min(measured, MAX_WIDTH));
    };

    measure();

    // Rotating a phone or dragging a window edge changes the column; without
    // this the button would keep its first width.
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [api]);

  /* Draw it, and draw it again when the theme or the width changes. */
  useEffect(() => {
    const element = container.current;
    if (!api || !element) return;

    // renderButton appends; without this a theme change would stack a second
    // button under the first.
    element.replaceChildren();

    api.renderButton(element, {
      type: "standard",
      shape: "pill",
      size: "large",
      text: "continue_with",
      logo_alignment: "center",
      theme: theme === "dark" ? "filled_black" : "outline",
      width,
      // Follow the page, not the browser. Read from <html> so that if the
      // site is ever translated, Google's button comes with it.
      locale: document.documentElement.lang || "en",
    });
  }, [api, theme, width]);

  // No client id configured, or the script never arrived. Both mean the same
  // thing to the person in front of it: there is no Google button, and the
  // email form below is all there is. A button that cannot work is worse.
  if (!GOOGLE_CLIENT_ID || unavailable) return null;

  return (
    <>
      <div
        ref={container}
        // The height is held whether or not the button has arrived, so nothing
        // below it moves when it does.
        style={{ minHeight: RESERVED_HEIGHT }}
        className="flex w-full justify-center"
      />
      <OrDivider />
    </>
  );
}
