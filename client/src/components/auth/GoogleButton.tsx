import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { GOOGLE_CLIENT_ID } from "../../config/env";
import { useI18n } from "../../i18n/useI18n";
import { useTheme } from "../../features/theme/useTheme";
import {
  loadGoogleIdentity,
  preconnectGoogle,
  type GoogleIdApi,
} from "../../lib/google-identity";
import { GoogleButtonPlaceholder } from "./GoogleButtonPlaceholder";
import { OrDivider } from "./OrDivider";

/**
 * The button Google draws, and the "or" rule under it.
 *
 * The markup is Google's own: their script renders it into this container, so
 * the logo, the wording and the consent flow are theirs rather than a copy of
 * them. What is ours is the frame — the width it takes, the theme it is drawn
 * in, what stands in its place until it arrives, and the fact that it is
 * simply absent when it cannot work.
 */

/**
 * Google's own maximum, which is why this number is here at all.
 *
 * The design draws the Google button the same width as the email field below
 * it — 560px in the form column. Google will not do it: asked for 560 it
 * draws 400 and sets `width: 400px` inline on its own element, measured in a
 * real browser. The markup is theirs, so that is the end of the argument.
 *
 * So the button is 400 and centred over the fields rather than flush with
 * them. Asking for more would not make it wider; it would only make the
 * placeholder that stands in for it the wrong size, and the swap — which this
 * whole component exists to make invisible — would jump.
 */
const MAX_WIDTH = 400;

/**
 * The height of Google's large pill, held from the first paint.
 *
 * The placeholder fills it and the real button replaces it, so nothing below
 * ever moves — the fields do not jump down the page when Google arrives.
 */
const RESERVED_HEIGHT = 44;

/**
 * How long to wait before giving up.
 *
 * Long enough for a bad mobile connection, short enough that nobody sits
 * looking at a shimmer wondering whether it is broken. After this the button
 * and its divider go away and the email form is the whole page, which is a
 * complete way to sign in rather than a degraded one.
 */
export const GSI_TIMEOUT_MS = 8000;

type Props = {
  /** Called with Google's ID token once someone has signed in. */
  onCredential: (credential: string) => void;
};

export function GoogleButton({ onCredential }: Props) {
  const { theme } = useTheme();
  const { lang } = useI18n();
  const wrapper = useRef<HTMLDivElement>(null);
  const target = useRef<HTMLDivElement>(null);
  const [api, setApi] = useState<GoogleIdApi | null>(null);
  const [painted, setPainted] = useState(false);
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

  /* Open the connection as soon as this page exists, not when the script is
     asked for. Only ever reached from the two routes that have a button. */
  useEffect(() => {
    if (GOOGLE_CLIENT_ID) preconnectGoogle();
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

  /* Give up after a while, however far it got. */
  useEffect(() => {
    if (!GOOGLE_CLIENT_ID || painted) return;

    const timer = setTimeout(() => setUnavailable(true), GSI_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [painted]);

  /* Track the column width, so Google's button and the placeholder standing
     in for it are both exactly as wide as the fields below.

     Before paint, not after: measuring afterwards means the placeholder is
     drawn once at its default width and then again at the real one, and on a
     narrow screen that second draw slides its contents sideways. Small, but
     it is a layout shift, and the whole point of the placeholder is that
     nothing moves. */
  useLayoutEffect(() => {
    const element = wrapper.current;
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
  }, []);

  /* Draw it, and draw it again when the theme or the width changes. */
  useEffect(() => {
    const element = target.current;
    if (!api || !element) return;

    // renderButton appends; without this a theme change would stack a second
    // button under the first. Both happen in one tick, so nothing is painted
    // in between and the swap is invisible.
    element.replaceChildren();

    api.renderButton(element, {
      type: "standard",
      shape: "pill",
      size: "large",
      text: "continue_with",
      logo_alignment: "center",
      theme: theme === "dark" ? "filled_black" : "outline",
      width,
      /* Follow the page, not the browser: an Arabic page gets an Arabic
         button whatever the device is set to. `lang` is in the deps, so
         pressing the language switch redraws it — renderButton cannot
         re-translate a button it has already drawn, and the replaceChildren
         above is what makes redrawing safe. */
      locale: lang,
    });
  }, [api, theme, width, lang]);

  /* Wait for Google to actually draw something before taking the placeholder
     away. renderButton returning is not the same as a button on the screen,
     and swapping on the former is how a gap appears. */
  useEffect(() => {
    if (!api || painted) return;

    let frame = 0;
    const check = (): void => {
      const drawn = target.current?.firstElementChild;
      if (drawn && drawn.getBoundingClientRect().height > 0) {
        setPainted(true);
        return;
      }
      frame = requestAnimationFrame(check);
    };

    frame = requestAnimationFrame(check);
    return () => cancelAnimationFrame(frame);
  }, [api, painted]);

  // No client id configured, or the script never arrived in time. Both mean
  // the same thing to the person in front of it: there is no Google button,
  // and the email form below is all there is. The divider goes with it — an
  // "or" on its own separates nothing.
  if (!GOOGLE_CLIENT_ID || unavailable) return null;

  return (
    <>
      <div
        ref={wrapper}
        data-gsi-slot=""
        aria-busy={!painted}
        // Height held from the first paint, so the swap below moves nothing.
        style={{ minHeight: RESERVED_HEIGHT }}
        className="relative flex w-full justify-center"
      >
        <div ref={target} />
        {painted ? null : <GoogleButtonPlaceholder width={width} />}
      </div>
      <OrDivider />
    </>
  );
}
