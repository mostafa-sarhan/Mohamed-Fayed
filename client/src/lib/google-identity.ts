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
  }): void;
  renderButton(parent: HTMLElement, options: GoogleButtonOptions): void;
  disableAutoSelect(): void;
};

type GoogleGlobal = { accounts?: { id?: GoogleIdApi } };

declare global {
  interface Window {
    google?: GoogleGlobal;
  }
}

export const GSI_SRC = "https://accounts.google.com/gsi/client";

let pending: Promise<GoogleIdApi> | null = null;

/**
 * Resolves with Google's API, or rejects if the script cannot be had.
 *
 * Shared across callers and across both pages: one promise per page load, so
 * moving between /login and /register does not fetch it twice, and two
 * components asking at once get the same answer.
 */
export function loadGoogleIdentity(): Promise<GoogleIdApi> {
  pending ??= new Promise<GoogleIdApi>((resolve, reject) => {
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

/** Test seam: forget the cached load so the next call starts over. */
export function resetGoogleIdentity(): void {
  pending = null;
}
