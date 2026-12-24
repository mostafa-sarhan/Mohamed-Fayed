import { act, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthLayout } from "../src/components/layout/AuthLayout";
import { AuthProvider } from "../src/features/auth/AuthProvider";
import { ThemeProvider } from "../src/features/theme/ThemeProvider";
import { WithLanguage } from "./helpers/i18n";
import { resetRefreshState } from "../src/lib/api";
import type { GoogleIdApi } from "../src/lib/google-identity";
import { SignInPage } from "../src/pages/SignInPage";

/**
 * What someone sees while Google's script is still on its way.
 *
 * The complaint these answer: on a slow connection, and in Safari even on a
 * fast one, the page used to show an empty hole above the "or" rule for the
 * best part of a second. Nothing here is about speed — it is about there
 * never being a hole, whatever the speed turns out to be.
 */

vi.mock("../src/lib/google-identity", async () => {
  const actual = await vi.importActual<typeof import("../src/lib/google-identity")>(
    "../src/lib/google-identity",
  );
  return { ...actual, loadGoogleIdentity: vi.fn() };
});

const { loadGoogleIdentity } = await import("../src/lib/google-identity");
const loadMock = vi.mocked(loadGoogleIdentity);

/** jsdom does no layout, so a stand-in button has to state its own size. */
function sized(width: number, height: number) {
  // Not a spread of DOMRect: its fields live on the prototype, so spreading
  // one yields an empty object and every measurement reads undefined.
  return () =>
    ({
      x: 0,
      y: 0,
      top: 0,
      left: 0,
      right: width,
      bottom: height,
      width,
      height,
      toJSON: () => ({}),
    }) as DOMRect;
}

function fakeApi({ paints = true } = {}) {
  const api: GoogleIdApi = {
    initialize: () => undefined,
    renderButton: (parent, options) => {
      const node = document.createElement("div");
      node.dataset["googleButton"] = "true";
      node.getBoundingClientRect = sized(options.width, paints ? 44 : 0);
      parent.append(node);
    },
    disableAutoSelect: () => undefined,
    // One Tap shares this object with the button; it draws nothing here.
    prompt: () => undefined,
    cancel: () => undefined,
  };
  return api;
}

function renderLogin() {
  return render(
    <MemoryRouter initialEntries={["/en/login"]}>
      <ThemeProvider>
        <WithLanguage>
          <AuthProvider>
          <Routes>
            <Route element={<AuthLayout />}>
              <Route path="/en/login" element={<SignInPage />} />
            </Route>
          </Routes>
        </AuthProvider>
        </WithLanguage>
      </ThemeProvider>
    </MemoryRouter>,
  );
}

/**
 * Waits real animation frames.
 *
 * The component watches for Google's button on requestAnimationFrame, which
 * these tests leave unfaked. Testing Library's waitFor runs on timers, so
 * once those are faked it would wait forever — this does the same job without
 * touching them.
 */
async function frames(count = 6): Promise<void> {
  for (let index = 0; index < count; index += 1) {
    await act(async () => {
      await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));
    });
  }
}

const slot = () => document.querySelector("[data-gsi-slot]");
const placeholder = () => document.querySelector("[data-gsi-slot] [aria-busy='true']");
const realButton = () => document.querySelector("[data-google-button]");
const divider = () => screen.queryByText("or with email");

beforeEach(() => {
  resetRefreshState();
  document.documentElement.dataset["theme"] = "light";
  vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response("{}", { status: 401 }))));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  vi.useRealTimers();
});

describe("while Google's script is in flight", () => {
  it("fills the space rather than leaving a hole", () => {
    // A load that never settles: the state the page is in for as long as the
    // network takes.
    loadMock.mockReturnValue(new Promise<GoogleIdApi>(() => {}));
    renderLogin();

    const box = slot();
    expect(box).not.toBeNull();

    const stand = placeholder();
    expect(stand).not.toBeNull();
    expect(stand).toHaveTextContent("Continue with Google");
    // Reserved to the height of the button it is standing in for.
    expect(box).toHaveStyle({ minHeight: "44px" });
    expect(stand).toHaveClass("h-11");
  });

  it("marks the slot busy and keeps the placeholder out of reach", () => {
    loadMock.mockReturnValue(new Promise<GoogleIdApi>(() => {}));
    renderLogin();

    expect(slot()).toHaveAttribute("aria-busy", "true");
    // Hidden from assistive technology on purpose: announcing a "Continue
    // with Google" that cannot be pressed is worse than announcing nothing.
    // The slot's aria-busy is what says something is coming.
    expect(placeholder()).toHaveAttribute("aria-hidden", "true");
    expect(placeholder()).toHaveClass("pointer-events-none");
    expect(placeholder()?.querySelector("button")).toBeNull();
  });

  it("shows the divider with it, never on its own", () => {
    loadMock.mockReturnValue(new Promise<GoogleIdApi>(() => {}));
    renderLogin();

    expect(placeholder()).not.toBeNull();
    expect(divider()).toBeInTheDocument();
  });

  it("shimmers, but not when motion is unwelcome", () => {
    loadMock.mockReturnValue(new Promise<GoogleIdApi>(() => {}));
    renderLogin();

    const sweep = placeholder()?.querySelector(".animate-shimmer");
    expect(sweep).not.toBeNull();
    // Tailwind's own variant does the work; this is the assertion that it was
    // asked for at all.
    expect(sweep).toHaveClass("motion-reduce:animate-none");
  });
});

describe("when Google arrives", () => {
  it("swaps the placeholder for the real button", async () => {
    loadMock.mockResolvedValue(fakeApi());
    renderLogin();

    expect(placeholder()).not.toBeNull();

    await waitFor(() => expect(realButton()).not.toBeNull());
    await waitFor(() => expect(placeholder()).toBeNull());

    expect(slot()).toHaveAttribute("aria-busy", "false");
    expect(divider()).toBeInTheDocument();
  });

  it("keeps the placeholder until the button has actually been drawn", async () => {
    // renderButton has run and appended its node, but the node has no height:
    // the state between "Google says it drew" and "there is something there".
    loadMock.mockResolvedValue(fakeApi({ paints: false }));
    renderLogin();

    await waitFor(() => expect(realButton()).not.toBeNull());
    // Several frames, so the watcher has had every chance to decide the
    // button is up. Without this the assertion lands before it has looked.
    await frames();

    // Still covered, because nothing is visible underneath yet.
    expect(placeholder()).not.toBeNull();
    expect(slot()).toHaveAttribute("aria-busy", "true");
  });
});

describe("when Google does not arrive", () => {
  it("takes the placeholder and the divider away after eight seconds", async () => {
    // Only the timers, so the component's animation-frame polling is real.
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    loadMock.mockReturnValue(new Promise<GoogleIdApi>(() => {}));
    renderLogin();

    expect(placeholder()).not.toBeNull();

    await act(() => {
      vi.advanceTimersByTime(8000);
      return Promise.resolve();
    });

    expect(slot()).toBeNull();
    expect(placeholder()).toBeNull();
    expect(divider()).toBeNull();

    // The email form is untouched, and is a complete way to sign in.
    expect(screen.getByLabelText("Email")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sign in" })).toBeInTheDocument();
  });

  it("gives up at once when the script cannot be had", async () => {
    loadMock.mockRejectedValue(new Error("blocked"));
    renderLogin();

    await waitFor(() => expect(slot()).toBeNull());
    expect(divider()).toBeNull();
    expect(screen.getByLabelText("Email")).toBeInTheDocument();
  });

  it("does not give up on a button that did arrive", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    loadMock.mockResolvedValue(fakeApi());
    renderLogin();

    await frames();
    expect(realButton()).not.toBeNull();
    expect(placeholder()).toBeNull();

    // Long past the deadline. The timer was cancelled when the button
    // painted, so nothing takes it away again.
    await act(() => {
      vi.advanceTimersByTime(20000);
      return Promise.resolve();
    });

    expect(realButton()).not.toBeNull();
    expect(divider()).toBeInTheDocument();
  });
});
