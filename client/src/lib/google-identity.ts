/**
 * Loading Google Identity Services, once, and only where it is wanted.
 *
 * The script is not in index.html on purpose. It is a third party on every
 * page it appears on, so it loads on the two routes that have a Google button
 * and nowhere else — the home page should not be talking to Google because
 * somebody might later sign in.
 */

/** What Google hands back when someone finishes signing in. */
export type GoogleCredentialResponse = { credential?: string };

export type GoogleButtonOptions = {
  type: "standard" | "icon";
  shape: "rectangular" | "pill" | "circle" | "square";
  size: "small" | "medium" | "large";
  text: "signin_with" | "signup_with" | "continue_with" | "signin";
  logo_alignment: "left" | "center";
  theme: "outline" | "filled_blue" | "filled_black";
  width: number;
  /**
   * The language of the button's own wording. Left unset, Google follows the
   * browser's locale, which puts an Arabic or German button on an English
   * page depending on who is looking at it.
   */
  locale: string;
};

export type GoogleIdApi = {
  initialize(config: {
    client_id: string;
    callback: (response: GoogleCredentialResponse) => void;
    ux_mode?: "popup" | "redirect";
    auto_select?: boolean;
    cancel_on_tap_outside?: boolean;
    /**
     * Where One Tap is drawn. Left unset it floats over the top corner of
     * the page, which on these two screens would land on the theme switch.
     */
    prompt_parent_id?: string;
    itp_support?: boolean;
  }): void;
  renderButton(parent: HTMLElement, options: GoogleButtonOptions): void;
  disableAutoSelect(): void;
  /**
   * One Tap: the card offering the Google account the browser already knows.
   * Offered on the sign-in and sign-up pages only — nowhere else does
   * somebody arrive meaning to sign in, and a card that appears over a page
   * they came to read is an interruption rather than a shortcut.
   */
  prompt(listener?: (notification: GoogleNotification) => void): void;
  cancel(): void;
};

/** What `prompt` reports about the card it did or did not show. */
export type GoogleNotification = {
  isNotDisplayed?: () => boolean;
  isSkippedMoment?: () => boolean;
  isDismissedMoment?: () => boolean;
};

type GoogleGlobal = { accounts?: { id?: GoogleIdApi } };

declare global {
  interface Window {
    google?: GoogleGlobal;
  }
}

export const GSI_SRC = "https://accounts.google.com/gsi/client";
export const GSI_ORIGIN = "https://accounts.google.com";

let pending: Promise<GoogleIdApi> | null = null;
let preconnected = false;

/**
 * Opens the connection to Google before anything needs it.
 *
 * DNS, TCP and TLS to a new origin is most of what a cold load spends waiting,
 * and none of it depends on knowing what we are going to ask for. Called from
 * the two routes that have a button and from the moment someone looks like
 * they are heading for one — never from the home page on its own, which has
 * no business talking to Google.
 *
 * Deliberately no `crossorigin`: the script is fetched as an ordinary classic
 * script, and an anonymous preconnect would warm a connection it cannot use.
 */
export function preconnectGoogle(): void {
  if (preconnected || typeof document === "undefined") return;
  preconnected = true;

  const link = document.createElement("link");
  link.rel = "preconnect";
  link.href = GSI_ORIGIN;
  link.dataset["gsiPreconnect"] = "true";
  document.head.append(link);
}

/**
 * Resolves with Google's API, or rejects if the script cannot be had.
 *
 * Shared across callers and across both pages: one promise per page load, so
 * moving between /login and /register does not fetch it twice, and two
 * components asking at once get the same answer.
 */
export function loadGoogleIdentity(): Promise<GoogleIdApi> {
  pending ??= new Promise<GoogleIdApi>((resolve, reject) => {
    // In the head before the script tag, so the connection is at least no
    // later than the request that needs it.
    preconnectGoogle();

    const ready = window.google?.accounts?.id;
    if (ready) {
      resolve(ready);
      return;
    }

    const script = document.createElement("script");
    script.src = GSI_SRC;
    script.async = true;
    script.defer = true;

    script.addEventListener("load", () => {
      const api = window.google?.accounts?.id;
      // Loaded but not what we expected: treat it as unavailable rather than
      // reaching into an object that may not be there.
      if (api) resolve(api);
      else reject(new Error("Google Identity Services loaded without an API."));
    });

    script.addEventListener("error", () => {
      // Offline, blocked by an extension, or unreachable from this country.
      // The caller hides the button; the email form is unaffected.
      reject(new Error("Google Identity Services could not be loaded."));
    });

    document.head.append(script);
  });

  return pending;
}

/**
 * Starts the load without caring about the answer.
 *
 * For the moment someone hovers a sign-in link: by the time the page mounts
 * the script is usually already there, and if they never click, a request to
 * an origin they were about to visit costs nothing.
 */
export function prefetchGoogleIdentity(): void {
  void loadGoogleIdentity().catch(() => {
    // The button's own load will fail the same way and handle it there.
  });
}

/** Test seam: forget the cached load so the next call starts over. */
export function resetGoogleIdentity(): void {
  pending = null;
  preconnected = false;
  for (const link of document.querySelectorAll("link[data-gsi-preconnect]")) link.remove();
}
