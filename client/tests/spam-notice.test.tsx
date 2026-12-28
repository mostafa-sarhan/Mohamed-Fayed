import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SpamNotice } from "../src/components/auth/SpamNotice";
import { AuthProvider } from "../src/features/auth/AuthProvider";
import type { User } from "../src/features/auth/auth.types";
import { oweSpamNotice, spamNoticeOwed } from "../src/features/auth/spam-notice";
import { ThemeProvider } from "../src/features/theme/ThemeProvider";
import { useAuth } from "../src/features/auth/useAuth";
import { ChangeEmail } from "../src/components/auth/ChangeEmail";
import { resetRefreshState } from "../src/lib/api";
import { WithLanguage } from "./helpers/i18n";

type Responder = (url: string, init: RequestInit) => Response | Promise<Response>;

const urlOf = (input: RequestInfo | URL): string =>
  typeof input === "string" ? input : input instanceof URL ? input.href : input.url;

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const fail = (status: number, code: string): Response =>
  json(status, { error: { code, message: "server wording" } });

const UNVERIFIED: User = {
  id: "u1",
  name: null,
  email: "nadia@example.com",
  avatarUrl: null,
  role: "STUDENT",
  emailVerified: false,
  isEnrolled: false,
};

let calls: string[] = [];
let session: User | null = null;

function mockApi(responder: Responder = () => json(200, { ok: true })) {
  vi.stubGlobal(
    "fetch",
    vi.fn((input: RequestInfo | URL, init: RequestInit = {}) => {
      const url = urlOf(input);
      calls.push(`${init.method ?? "GET"} ${url}`);

      if (url.endsWith("/auth/me") || url.endsWith("/auth/refresh")) {
        return Promise.resolve(session ? json(200, session) : fail(401, "UNAUTHENTICATED"));
      }
      return Promise.resolve(responder(url, init));
    }),
  );
}

/** The box on its own, which is how both layouts mount it. */
function renderNotice(path = "/en/confirm-email", lang: "en" | "ar" = "en") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <ThemeProvider>
        <WithLanguage lang={lang}>
          <AuthProvider>
            <SpamNotice />
            <p>the page</p>
          </AuthProvider>
        </WithLanguage>
      </ThemeProvider>
    </MemoryRouter>,
  );
}

const box = () => screen.queryByRole("dialog");
const TITLE = "We’ve sent your confirmation email";

beforeEach(() => {
  calls = [];
  session = null;
  sessionStorage.clear();
  resetRefreshState();
});

afterEach(() => {
  vi.unstubAllGlobals();
  sessionStorage.clear();
  // Films added by hand are not React's to clean up, and one left behind with
  // `paused` false would hold the box shut for every test after it.
  for (const film of document.querySelectorAll("video, audio")) film.remove();
});

describe("the spam notice", () => {
  it("says what to do, and names the address the message went to", async () => {
    session = UNVERIFIED;
    oweSpamNotice("nadia@example.com");
    mockApi();
    renderNotice();

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(TITLE)).toBeInTheDocument();
    // The sentence the whole box exists for: where to look, and the press
    // that stops it happening again.
    expect(within(dialog).getByText(/open Spam and press “Not spam”/i)).toBeInTheDocument();
    expect(within(dialog).getByText("nadia@example.com")).toBeInTheDocument();

    // One way to dismiss it, and two ways out of the problem itself.
    expect(within(dialog).getByRole("button", { name: "Got it" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Send it again" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Wrong email?" })).toBeInTheDocument();
  });

  it("says the same thing in Arabic", async () => {
    session = UNVERIFIED;
    oweSpamNotice("nadia@example.com");
    mockApi();
    renderNotice("/ar/confirm-email", "ar");

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("بعتنالك إيميل التأكيد")).toBeInTheDocument();
    expect(within(dialog).getByText(/ليس رسالة غير مرغوب فيها/u)).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "تمام، فهمت" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "ابعته تاني" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "الإيميل غلط؟" })).toBeInTheDocument();
  });

  it("is shown once for one email, and does not come back", async () => {
    session = UNVERIFIED;
    oweSpamNotice("nadia@example.com");
    mockApi();
    const { unmount } = renderNotice();

    const dialog = await screen.findByRole("dialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Got it" }));
    await waitFor(() => {
      expect(box()).not.toBeInTheDocument();
    });

    // A reload, or any later page: nothing is owed any more.
    unmount();
    renderNotice("/en/course");
    expect(await screen.findByText("the page")).toBeInTheDocument();
    expect(box()).not.toBeInTheDocument();
  });

  /**
   * Closing is what pays the notice, not opening it.
   *
   * Somebody who reloads with the box on screen has not read it — and the
   * reason to show it at all is that it is read before the inbox is searched.
   */
  it("survives a reload that happens while it is still on screen", async () => {
    session = UNVERIFIED;
    oweSpamNotice("nadia@example.com");
    mockApi();
    const { unmount } = renderNotice();

    await screen.findByRole("dialog");
    unmount();
    renderNotice();

    expect(await screen.findByRole("dialog")).toBeInTheDocument();
  });

  it("shows nothing at all when no email has been sent", async () => {
    session = UNVERIFIED;
    mockApi();
    renderNotice();

    expect(await screen.findByText("the page")).toBeInTheDocument();
    expect(box()).not.toBeInTheDocument();
  });
});

describe("who never sees the spam notice", () => {
  it("not a confirmed account, which is every Google account", async () => {
    // Google vouches for the address, so the server marks it confirmed on the
    // way in and such an account is never in the state this box is for. One
    // test covers both because there is one rule.
    session = { ...UNVERIFIED, emailVerified: true };
    oweSpamNotice("nadia@example.com");
    mockApi();
    renderNotice();

    expect(await screen.findByText("the page")).toBeInTheDocument();
    await waitFor(() => {
      expect(calls).toContain("GET /api/auth/me");
    });
    expect(box()).not.toBeInTheDocument();
  });

  it("not the owner", async () => {
    session = { ...UNVERIFIED, role: "OWNER" };
    oweSpamNotice("owner@example.com");
    mockApi();
    renderNotice();

    expect(await screen.findByText("the page")).toBeInTheDocument();
    await waitFor(() => {
      expect(calls).toContain("GET /api/auth/me");
    });
    expect(box()).not.toBeInTheDocument();
  });

  it("not a signed-out visitor", async () => {
    oweSpamNotice("nadia@example.com");
    mockApi();
    renderNotice();

    expect(await screen.findByText("the page")).toBeInTheDocument();
    expect(box()).not.toBeInTheDocument();
  });

  it("not while the session is still being read", () => {
    session = UNVERIFIED;
    oweSpamNotice("nadia@example.com");
    mockApi();
    renderNotice();

    // A box that appeared and then vanished for a confirmed account would be
    // worse than waiting a moment for the answer.
    expect(box()).not.toBeInTheDocument();
  });
});

describe("never in the way of paying", () => {
  /**
   * The join page carries the payment, and paying does not wait for a
   * confirmed address. A modal over the card fields is the one place this
   * notice could cost real money.
   */
  it("stays away from the page the payment is on", async () => {
    session = UNVERIFIED;
    oweSpamNotice("nadia@example.com");
    mockApi();
    renderNotice("/en/join");

    expect(await screen.findByText("the page")).toBeInTheDocument();
    await waitFor(() => {
      expect(calls).toContain("GET /api/auth/me");
    });
    expect(box()).not.toBeInTheDocument();
  });

  /**
   * And it is still owed afterwards.
   *
   * The trip out to XPay tears the whole application down and builds it again
   * on the way back, so this is the one state that has to live outside React
   * — and the result page is where there is nothing left to interrupt.
   */
  it("appears on the page XPay sends him back to", async () => {
    session = UNVERIFIED;
    oweSpamNotice("nadia@example.com");
    mockApi();

    // The join page first, where it is refused.
    const { unmount } = renderNotice("/en/join");
    expect(await screen.findByText("the page")).toBeInTheDocument();
    expect(box()).not.toBeInTheDocument();
    unmount();

    // Then back from XPay, with nothing in memory carried across.
    renderNotice("/en/payment/sess_123");
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
  });
});

describe("never over a playing film", () => {
  /**
   * The home page plays a showreel and a piece to camera, and a modal that
   * locks the scroll and takes the keyboard in the middle of one — with the
   * sound carrying on behind the dark layer — is an interruption, not a
   * notice. It waits for the film instead.
   */
  function addFilm(playing: boolean): HTMLVideoElement {
    const film = document.createElement("video");
    // A player with controls, which is what the trailer is. The site's muted
    // looping wallpaper does not count; see `use-nothing-playing`.
    film.controls = true;
    // jsdom has no playback, so `paused` is defined rather than played.
    Object.defineProperty(film, "paused", { value: !playing, configurable: true });
    document.body.append(film);
    return film;
  }

  it("waits while a film is playing", async () => {
    session = UNVERIFIED;
    oweSpamNotice("nadia@example.com");
    mockApi();
    addFilm(true);
    renderNotice("/en/");

    expect(await screen.findByText("the page")).toBeInTheDocument();
    await waitFor(() => {
      expect(calls).toContain("GET /api/auth/me");
    });
    expect(box()).not.toBeInTheDocument();
  });

  it("appears as soon as the film is paused", async () => {
    session = UNVERIFIED;
    oweSpamNotice("nadia@example.com");
    mockApi();
    const film = addFilm(true);
    renderNotice("/en/");

    expect(await screen.findByText("the page")).toBeInTheDocument();
    expect(box()).not.toBeInTheDocument();

    Object.defineProperty(film, "paused", { value: true, configurable: true });
    film.dispatchEvent(new Event("pause"));

    expect(await screen.findByRole("dialog")).toBeInTheDocument();
  });

  it("shows over a film that is merely sitting there paused", async () => {
    session = UNVERIFIED;
    oweSpamNotice("nadia@example.com");
    mockApi();
    addFilm(false);
    renderNotice("/en/");

    expect(await screen.findByRole("dialog")).toBeInTheDocument();
  });

  /**
   * The picture beside every sign-in form is not a film being watched.
   *
   * This is why the rule is about what somebody is watching rather than what
   * is moving. Nearly every page here runs a muted, looping, `aria-hidden`
   * film behind something, the confirm page included — so "anything playing"
   * did not delay the notice, it cancelled it for good, everywhere. Walking
   * the real sign-up in a browser is what found it.
   */
  it("shows over the muted looping picture beside the form", async () => {
    session = UNVERIFIED;
    oweSpamNotice("nadia@example.com");
    mockApi();

    const decoration = document.createElement("video");
    decoration.muted = true;
    decoration.loop = true;
    decoration.setAttribute("aria-hidden", "true");
    Object.defineProperty(decoration, "paused", { value: false, configurable: true });
    document.body.append(decoration);

    renderNotice();

    expect(await screen.findByRole("dialog")).toBeInTheDocument();
  });
});

describe("the two ways out of the problem", () => {
  it("sends the email again, and says so", async () => {
    session = UNVERIFIED;
    oweSpamNotice("nadia@example.com");
    mockApi();
    renderNotice();

    const dialog = await screen.findByRole("dialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Send it again" }));

    await waitFor(() => {
      expect(calls).toContain("POST /api/auth/resend-verification");
    });
    // The box stays: it is already saying the thing a resend needs said.
    expect(await within(dialog).findByText("Sent ✓")).toBeInTheDocument();
    expect(box()).toBeInTheDocument();
  });

  it("reports a send that failed, rather than claiming one that did not happen", async () => {
    session = UNVERIFIED;
    oweSpamNotice("nadia@example.com");
    mockApi((url) =>
      url.endsWith("/auth/resend-verification")
        ? fail(500, "SERVER_ERROR")
        : json(200, { ok: true }),
    );
    renderNotice();

    const dialog = await screen.findByRole("dialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Send it again" }));

    expect(
      await within(dialog).findByText("That did not send. Try again in a moment."),
    ).toBeInTheDocument();
  });

  /** A rate limit means several are already on their way: not a failure. */
  it("does not call a rate limit a failure", async () => {
    session = UNVERIFIED;
    oweSpamNotice("nadia@example.com");
    mockApi((url) =>
      url.endsWith("/auth/resend-verification") ? fail(429, "RATE_LIMITED") : json(200, { ok: true }),
    );
    renderNotice();

    const dialog = await screen.findByRole("dialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Send it again" }));

    expect(await within(dialog).findByText("Sent ✓")).toBeInTheDocument();
    expect(
      within(dialog).queryByText("That did not send. Try again in a moment."),
    ).not.toBeInTheDocument();
  });

  it("opens the form for correcting the address", async () => {
    session = UNVERIFIED;
    oweSpamNotice("nadia@example.com");
    mockApi();
    renderNotice();

    const dialog = await screen.findByRole("dialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Wrong email?" }));

    expect(await within(dialog).findByLabelText(/right email/i)).toBeInTheDocument();
  });
});

describe("the box behaves like a box", () => {
  it("is a modal dialog, named and described by its own words", async () => {
    session = UNVERIFIED;
    oweSpamNotice("nadia@example.com");
    mockApi();
    renderNotice();

    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveAccessibleName(TITLE);
    expect(dialog).toHaveAccessibleDescription(/open Spam and press “Not spam”/i);
  });

  it("closes on Escape", async () => {
    session = UNVERIFIED;
    oweSpamNotice("nadia@example.com");
    mockApi();
    renderNotice();

    await screen.findByRole("dialog");
    await userEvent.keyboard("{Escape}");

    await waitFor(() => {
      expect(box()).not.toBeInTheDocument();
    });
  });

  it("puts the keyboard inside itself", async () => {
    session = UNVERIFIED;
    oweSpamNotice("nadia@example.com");
    mockApi();
    renderNotice();

    const dialog = await screen.findByRole("dialog");
    await waitFor(() => {
      expect(dialog.contains(document.activeElement)).toBe(true);
    });
  });
});

/**
 * What owes the notice in the first place.
 *
 * Both are recorded where the server's answer arrives rather than in the
 * forms that asked — there are two sign-up forms and three places to correct
 * an address, and a sixth one added later would otherwise go without.
 */
describe("what a confirmation email is owed for", () => {
  it("is owed by signing up", async () => {
    mockApi((url) =>
      url.endsWith("/auth/register") ? json(201, UNVERIFIED) : json(200, { ok: true }),
    );

    // Through the provider, which is where registering and the notice meet.
    let signUp: ((input: { email: string; password: string }) => Promise<unknown>) | null = null;
    function Probe() {
      signUp = useAuth().signUp;
      return null;
    }
    render(
      <MemoryRouter>
        <ThemeProvider>
          <WithLanguage>
            <AuthProvider>
              <Probe />
            </AuthProvider>
          </WithLanguage>
        </ThemeProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(signUp).not.toBeNull();
    });
    // The address is trimmed on the way in, so the box cannot name one with a
    // stray space that no inbox will match.
    await signUp!({ email: "  nadia@example.com  ", password: "a-password-12" });

    expect(spamNoticeOwed()).toBe("nadia@example.com");
  });

  it("is owed again by correcting the address, for the new one", async () => {
    session = UNVERIFIED;
    oweSpamNotice("typo@example.com");
    mockApi((url) =>
      url.endsWith("/auth/change-email") ? json(200, { ok: true }) : json(200, { ok: true }),
    );

    render(
      <MemoryRouter>
        <ThemeProvider>
          <WithLanguage>
            <AuthProvider>
              <ChangeEmail email="typo@example.com" onClose={() => undefined} />
            </AuthProvider>
          </WithLanguage>
        </ThemeProvider>
      </MemoryRouter>,
    );

    const field = await screen.findByLabelText(/right email/i);
    await userEvent.clear(field);
    await userEvent.type(field, "nadia@example.com");
    await userEvent.type(screen.getByLabelText(/password/i), "a-password-12");
    await userEvent.click(screen.getByRole("button", { name: /save/i }));

    await waitFor(() => {
      expect(calls).toContain("POST /api/auth/change-email");
    });
    // The new address, not the one with the typo in it: a notice naming the
    // old one would send somebody to search an inbox the mail is not in.
    await waitFor(() => {
      expect(spamNoticeOwed()).toBe("nadia@example.com");
    });
  });

  it("is not owed by a Google sign-in, which has nothing to confirm", async () => {
    mockApi((url) =>
      url.endsWith("/auth/google")
        ? json(200, { ...UNVERIFIED, emailVerified: true })
        : json(200, { ok: true }),
    );

    let google: ((credential: string) => Promise<unknown>) | null = null;
    function Probe() {
      google = useAuth().signInWithGoogle;
      return null;
    }
    render(
      <MemoryRouter>
        <ThemeProvider>
          <WithLanguage>
            <AuthProvider>
              <Probe />
            </AuthProvider>
          </WithLanguage>
        </ThemeProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(google).not.toBeNull();
    });
    await google!("a-credential");

    expect(spamNoticeOwed()).toBeNull();
  });
});
