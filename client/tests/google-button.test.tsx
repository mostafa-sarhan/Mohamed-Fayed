import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GOOGLE_CLIENT_ID } from "../src/config/env";
import { AuthLayout } from "../src/components/layout/AuthLayout";
import { AuthProvider } from "../src/features/auth/AuthProvider";
import { ThemeProvider } from "../src/features/theme/ThemeProvider";
import { WithLanguage } from "./helpers/i18n";
import { resetRefreshState } from "../src/lib/api";
import type { GoogleIdApi } from "../src/lib/google-identity";
import { SignInPage } from "../src/pages/SignInPage";
import { SignUpPage } from "../src/pages/SignUpPage";

/**
 * The loader is mocked throughout: the real one fetches a script from Google,
 * which a test has no business doing. What is tested is everything around
 * it — whether the button is offered at all, what it is drawn like, and what
 * happens to the credential it produces.
 */
vi.mock("../src/lib/google-identity", async () => {
  const actual = await vi.importActual<typeof import("../src/lib/google-identity")>(
    "../src/lib/google-identity",
  );
  return { ...actual, loadGoogleIdentity: vi.fn() };
});

const { loadGoogleIdentity } = await import("../src/lib/google-identity");
const loadMock = vi.mocked(loadGoogleIdentity);

const urlOf = (input: RequestInfo | URL): string =>
  typeof input === "string" ? input : input instanceof URL ? input.href : input.url;

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const fail = (status: number, code: string): Response =>
  json(status, { error: { code, message: "server wording" } });

const USER = {
  id: "u1",
  name: "Nadia",
  email: "nadia@example.com",
  avatarUrl: null,
  role: "STUDENT",
  emailVerified: true,
};

let calls: { url: string; body: string }[] = [];

function mockApi(responder: (url: string) => Response) {
  vi.stubGlobal(
    "fetch",
    vi.fn((input: RequestInfo | URL, init: RequestInit = {}) => {
      const url = urlOf(input);
      calls.push({ url, body: typeof init.body === "string" ? init.body : "" });
      if (url.endsWith("/auth/me") || url.endsWith("/auth/refresh")) {
        return Promise.resolve(fail(401, "UNAUTHENTICATED"));
      }
      return Promise.resolve(responder(url));
    }),
  );
}

/** A stand-in for Google's API that remembers how it was asked to draw. */
function fakeGoogleApi() {
  let callback: ((r: { credential?: string }) => void) | undefined;
  let prompts = 0;
  let cancels = 0;
  const renders: { theme: string; width: number; shape: string; text: string; locale: string }[] =
    [];

  const api: GoogleIdApi = {
    initialize: (config) => {
      callback = config.callback;
    },
    renderButton: (parent, options) => {
      renders.push({
        theme: options.theme,
        width: options.width,
        shape: options.shape,
        text: options.text,
        locale: options.locale,
      });
      const node = document.createElement("div");
      node.dataset["googleButton"] = "true";
      // jsdom does no layout, and the component waits for Google's button to
      // have a height before it takes the placeholder away. Give the stand-in
      // one, so the swap under test is the real one.
      // Not a spread of DOMRect: its fields live on the prototype, so
      // spreading one yields an empty object and the height reads undefined.
      node.getBoundingClientRect = () =>
        ({
          x: 0,
          y: 0,
          top: 0,
          left: 0,
          right: options.width,
          bottom: 44,
          width: options.width,
          height: 44,
          toJSON: () => ({}),
        });
      parent.append(node);
    },
    disableAutoSelect: () => undefined,
    /* One Tap sits on the same two pages as the button and shares this API
       object, so the stand-in has to carry both halves. The card itself is
       Google's to draw and draws nothing here; what matters is that asking
       for it is counted, and that leaving the page closes it. */
    prompt: () => {
      prompts += 1;
    },
    cancel: () => {
      cancels += 1;
    },
  };

  return {
    api,
    renders,
    oneTap: () => ({ prompts, cancels }),
    /** What Google does when someone finishes signing in. */
    finish: (credential: string | undefined) => callback?.({ ...(credential ? { credential } : {}) }),
    initialised: () => callback !== undefined,
  };
}

/**
 * These tests were written before the site had languages in its addresses.
 * Rather than rewrite every call, the helper puts the language on: a test
 * that asks for "/login" means the English sign-in page, which is now
 * "/en/login". A route that already names a language is left alone.
 */
function at(route: string): string {
  return route.startsWith("/en") || route.startsWith("/ar") ? route : `/en${route === "/" ? "" : route}`;
}

function renderAt(route: string) {
  const entry = at(route);
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <ThemeProvider>
        <WithLanguage>
          <AuthProvider>
          <Routes>
            {/* The real layout, so the theme toggle under test is the one
                people actually press. */}
            <Route element={<AuthLayout />}>
              <Route path="/en/login" element={<SignInPage />} />
              <Route path="/en/register" element={<SignUpPage />} />
            </Route>
            <Route path="/en" element={<p>the site</p>} />
            <Route path="/en/course" element={<p>the course page</p>} />
          </Routes>
        </AuthProvider>
        </WithLanguage>
      </ThemeProvider>
    </MemoryRouter>,
  );
}

const googleButton = () => document.querySelector("[data-google-button]");

beforeEach(() => {
  calls = [];
  resetRefreshState();
  document.documentElement.dataset["theme"] = "light";
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("the Google button", () => {
  it("is configured for the rest of these tests", () => {
    // Everything below describes behaviour with a client id present; without
    // this they would all pass by rendering nothing.
    expect(GOOGLE_CLIENT_ID).toBe("test-client-id.apps.googleusercontent.com");
  });

  it("renders on both auth pages, with the or divider", async () => {
    for (const route of ["/login", "/register"]) {
      const google = fakeGoogleApi();
      loadMock.mockResolvedValue(google.api);
      mockApi(() => json(200, USER));

      const view = renderAt(route);
      await waitFor(() => expect(googleButton()).not.toBeNull());
      expect(screen.getByText("or with email")).toBeInTheDocument();
      view.unmount();
    }
  });

  it("asks Google for the design's button", async () => {
    const google = fakeGoogleApi();
    loadMock.mockResolvedValue(google.api);
    mockApi(() => json(200, USER));

    renderAt("/login");
    await waitFor(() => expect(google.renders.length).toBeGreaterThan(0));

    expect(google.renders[0]).toMatchObject({ shape: "pill", text: "continue_with" });
    // Google's wording follows the page's language, not the browser's.
    expect(google.renders[0]?.locale).toBe(document.documentElement.lang || "en");
    // Light theme, and never wider than the design's column.
    expect(google.renders[0]?.theme).toBe("outline");
    expect(google.renders[0]?.width).toBeLessThanOrEqual(400);
  });

  it("redraws in Google's dark style when the theme changes", async () => {
    const google = fakeGoogleApi();
    loadMock.mockResolvedValue(google.api);
    mockApi(() => json(200, USER));

    renderAt("/login");
    await waitFor(() => expect(google.renders.length).toBeGreaterThan(0));

    const user = userEvent.setup();
    await user.click(screen.getByRole("switch", { name: "Dark theme" }));

    await waitFor(() => {
      expect(google.renders.at(-1)?.theme).toBe("filled_black");
    });
    // Redrawn, not stacked: the container holds one button.
    expect(document.querySelectorAll("[data-google-button]")).toHaveLength(1);
  });

  it("posts the credential and follows the success path", async () => {
    const google = fakeGoogleApi();
    loadMock.mockResolvedValue(google.api);
    mockApi((url) => (url.endsWith("/auth/google") ? json(200, USER) : json(404, {})));

    renderAt("/login?next=%2Fcourse");
    await waitFor(() => expect(google.initialised()).toBe(true));

    google.finish("a-google-id-token");

    await waitFor(() => expect(screen.getByText("the course page")).toBeInTheDocument());

    const posted = calls.find((c) => c.url.endsWith("/auth/google"));
    expect(posted).toBeDefined();
    expect(JSON.parse(posted?.body ?? "{}")).toEqual({ credential: "a-google-id-token" });
  });

  it("refuses to follow an unsafe next", async () => {
    const google = fakeGoogleApi();
    loadMock.mockResolvedValue(google.api);
    mockApi(() => json(200, USER));

    renderAt("/login?next=%2F%2Fevil.example");
    await waitFor(() => expect(google.initialised()).toBe(true));

    google.finish("a-google-id-token");

    /* A `next` that is refused is not a destination, so signing in lands
       where this account belongs — the course page, at its price — rather
       than on evil.example. The point of the test is unchanged: nothing
       leaves the site. */
    await waitFor(() => expect(screen.getByText("the course page")).toBeInTheDocument());
  });

  it("says nothing when someone closes Google's window", async () => {
    const google = fakeGoogleApi();
    loadMock.mockResolvedValue(google.api);
    mockApi(() => json(200, USER));

    renderAt("/login");
    await waitFor(() => expect(google.initialised()).toBe(true));

    google.finish(undefined);

    await waitFor(() => expect(googleButton()).not.toBeNull());
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(calls.filter((c) => c.url.endsWith("/auth/google"))).toHaveLength(0);
  });

  it("shows the Google banner when the server rejects the token", async () => {
    const google = fakeGoogleApi();
    loadMock.mockResolvedValue(google.api);
    mockApi(() => fail(401, "GOOGLE_TOKEN_INVALID"));

    renderAt("/login");
    await waitFor(() => expect(google.initialised()).toBe(true));

    google.finish("a-stale-token");

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Google sign-in didn't work. Try again or use your email.");
    expect(alert).not.toHaveTextContent("server wording");
    // The email form is still there to fall back to.
    expect(screen.getByLabelText("Email")).toBeInTheDocument();
  });

  it("shows the existing banners for the other refusals", async () => {
    const cases = [
      [403, "REGISTRATION_CLOSED", "Sign-up is closed right now."],
      [403, "ACCOUNT_SUSPENDED", "This account is suspended. Contact us on WhatsApp."],
      [429, "RATE_LIMITED", "Too many attempts. Try again in a few minutes."],
    ] as const;

    for (const [status, code, message] of cases) {
      const google = fakeGoogleApi();
      loadMock.mockResolvedValue(google.api);
      mockApi(() => fail(status, code));

      const view = renderAt("/register");
      await waitFor(() => expect(google.initialised()).toBe(true));
      google.finish("a-google-id-token");

      expect(await screen.findByRole("alert")).toHaveTextContent(message);
      view.unmount();
    }
  });

  it("is left out entirely when the script will not load", async () => {
    loadMock.mockRejectedValue(new Error("blocked"));
    mockApi(() => json(200, USER));

    renderAt("/login");

    // The email form is up, so the page has settled.
    await screen.findByLabelText("Email");
    await waitFor(() => {
      expect(screen.queryByText("or with email")).not.toBeInTheDocument();
    });
    expect(googleButton()).toBeNull();

    // And the form still works.
    expect(screen.getByRole("button", { name: "Sign in" })).toBeEnabled();
  });

  it("holds the space while the script is still coming", async () => {
    let arrive: (api: GoogleIdApi) => void = () => undefined;
    loadMock.mockReturnValue(new Promise<GoogleIdApi>((resolve) => { arrive = resolve; }));
    mockApi(() => json(200, USER));

    renderAt("/login");
    await screen.findByLabelText("Email");

    // Reserved before the button exists, so nothing below it moves later.
    expect(screen.getByText("or with email")).toBeInTheDocument();
    expect(googleButton()).toBeNull();

    const google = fakeGoogleApi();
    arrive(google.api);
    await waitFor(() => expect(googleButton()).not.toBeNull());
  });
});
