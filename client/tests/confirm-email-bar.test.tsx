import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConfirmEmailBar } from "../src/components/auth/ConfirmEmailBar";
import { AuthProvider } from "../src/features/auth/AuthProvider";
import type { User } from "../src/features/auth/auth.types";
import { ThemeProvider } from "../src/features/theme/ThemeProvider";
import { WithLanguage } from "./helpers/i18n";
import { resetRefreshState } from "../src/lib/api";
import { VerifyEmailPage } from "../src/pages/VerifyEmailPage";

type Responder = (url: string, init: RequestInit) => Response | Promise<Response>;

const urlOf = (input: RequestInfo | URL): string =>
  typeof input === "string" ? input : input instanceof URL ? input.href : input.url;

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const fail = (status: number, code: string): Response =>
  json(status, { error: { code, message: "server wording" } });

const UNVERIFIED: User = {
  id: "u1",
  name: "Nadia",
  email: "nadia@example.com",
  avatarUrl: null,
  role: "STUDENT",
  emailVerified: false,
  isEnrolled: false,
};

const VERIFIED = { ...UNVERIFIED, emailVerified: true };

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

/** The bar on its own, which is how both layouts mount it. */
function renderBar() {
  return render(
    <MemoryRouter>
      <ThemeProvider>
        <WithLanguage>
          <AuthProvider>
          <ConfirmEmailBar />
          <p>the page</p>
        </AuthProvider>
        </WithLanguage>
      </ThemeProvider>
    </MemoryRouter>,
  );
}

const BAR_TEXT = /Confirm your email\. We sent/;

beforeEach(() => {
  calls = [];
  session = null;
  resetRefreshState();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("who sees the confirm-email bar", () => {
  it("shows it to a signed-in account whose address is not confirmed", async () => {
    session = UNVERIFIED;
    mockApi();
    renderBar();

    expect(await screen.findByText(BAR_TEXT)).toBeInTheDocument();
    // Which address the link went to — the usual reason it never arrived is a
    // typo in it.
    expect(screen.getByText("nadia@example.com")).toBeInTheDocument();
    expect(screen.getByRole("status")).toBeInTheDocument();
  });

  /**
   * The spam sentence is here too, not only in the box raised once at
   * sign-up.
   *
   * This strip is on every page for as long as the address is unconfirmed,
   * so it is what somebody coming back a day later actually reads — by which
   * time the box has been closed and will not be shown again.
   */
  it("says where to look when the message is not in the inbox", async () => {
    session = UNVERIFIED;
    mockApi();
    renderBar();

    await screen.findByText(BAR_TEXT);
    expect(screen.getByRole("status")).toHaveTextContent("Not in your inbox? Look in Spam.");
  });

  it("shows nothing to a signed-out visitor", async () => {
    mockApi();
    renderBar();

    expect(await screen.findByText("the page")).toBeInTheDocument();
    expect(screen.queryByText(BAR_TEXT)).not.toBeInTheDocument();
  });

  it("shows nothing once the address is confirmed", async () => {
    session = VERIFIED;
    mockApi();
    renderBar();

    expect(await screen.findByText("the page")).toBeInTheDocument();
    await waitFor(() => {
      expect(calls).toContain("GET /api/auth/me");
    });
    expect(screen.queryByText(BAR_TEXT)).not.toBeInTheDocument();
  });

  it("shows nothing to a Google account, which arrives already confirmed", async () => {
    // There is no separate rule for this and there does not need to be: Google
    // vouches for the address, so the server marks it confirmed on the way in
    // and the account is never in the state the bar is for.
    session = { ...VERIFIED, avatarUrl: "https://lh3.googleusercontent.com/a/x" };
    mockApi();
    renderBar();

    expect(await screen.findByText("the page")).toBeInTheDocument();
    expect(screen.queryByText(BAR_TEXT)).not.toBeInTheDocument();
  });

  it("shows nothing while the session is still being read", () => {
    session = UNVERIFIED;
    mockApi();
    renderBar();

    // The first paint, before /auth/me has answered: a bar that appeared and
    // then vanished for a confirmed account would be worse than a moment's
    // delay.
    expect(screen.queryByText(BAR_TEXT)).not.toBeInTheDocument();
  });
});

describe("resending from the bar", () => {
  it("sends, then says so and locks for a minute", async () => {
    session = UNVERIFIED;
    mockApi();
    const user = userEvent.setup();
    renderBar();

    await screen.findByText(BAR_TEXT);
    await user.click(screen.getByRole("button", { name: "Resend link" }));

    expect(calls).toContain("POST /api/auth/resend-verification");
    const button = await screen.findByRole("button", { name: "Sent ✓" });
    expect(button).toBeDisabled();

    // Pressing a disabled button sends nothing: the attribute is the guard.
    await user.click(button);
    expect(calls.filter((call) => call.includes("/auth/resend-verification"))).toHaveLength(1);
  });

  it("says to try again later when the server has had enough", async () => {
    session = UNVERIFIED;
    mockApi((url) =>
      url.endsWith("/auth/resend-verification")
        ? fail(429, "RATE_LIMITED")
        : json(200, { ok: true }),
    );
    const user = userEvent.setup();
    renderBar();

    await screen.findByText(BAR_TEXT);
    await user.click(screen.getByRole("button", { name: "Resend link" }));

    expect(await screen.findByRole("button", { name: "Try again later" })).toBeDisabled();
    // The client's wording, never the server's.
    expect(screen.queryByText(/server wording/)).not.toBeInTheDocument();
  });
});

describe("after confirming", () => {
  it("goes away as soon as the address is confirmed", async () => {
    session = UNVERIFIED;

    // The confirmation is held until the test lets it go, so the bar is
    // observably up first — otherwise the whole thing resolves inside one
    // tick and the test could pass without the bar ever having been drawn.
    let confirm = (): void => undefined;
    const held = new Promise<void>((resolve) => {
      confirm = resolve;
    });

    mockApi(async (url) => {
      if (url.endsWith("/auth/verify-email")) {
        await held;
        // The server has confirmed it, so /auth/me says so from now on.
        session = VERIFIED;
        return json(200, { ok: true, email: "nadia@example.com" });
      }
      return json(200, { ok: true });
    });

    render(
      <MemoryRouter initialEntries={[{ pathname: "/en/verify-email", search: "?token=good" }]}>
        <ThemeProvider>
          <WithLanguage>
          <AuthProvider>
            <ConfirmEmailBar />
            <Routes>
              <Route path="/en/verify-email" element={<VerifyEmailPage />} />
            </Routes>
          </AuthProvider>
        </WithLanguage>
        </ThemeProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByText(BAR_TEXT)).toBeInTheDocument();

    confirm();
    expect(await screen.findByText("Email confirmed")).toBeInTheDocument();

    // The page re-read /me after confirming, rather than leaving the bar up
    // until the next page load.
    await waitFor(() => {
      expect(screen.queryByText(BAR_TEXT)).not.toBeInTheDocument();
    });
  });
});
