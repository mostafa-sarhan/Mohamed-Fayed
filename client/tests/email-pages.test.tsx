import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode } from "react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "../src/features/auth/AuthProvider";
import { ThemeProvider } from "../src/features/theme/ThemeProvider";
import { WithLanguage } from "./helpers/i18n";
import { resetRefreshState } from "../src/lib/api";
import { ForgotPasswordPage } from "../src/pages/ForgotPasswordPage";
import { ResetPasswordPage } from "../src/pages/ResetPasswordPage";
import { SignInPage } from "../src/pages/SignInPage";
import { VerifyEmailPage } from "../src/pages/VerifyEmailPage";

// Google is not what these are about, and an unmocked loader would fetch a
// script from accounts.google.com.
vi.mock("../src/lib/google-identity", async () => {
  const actual = await vi.importActual<typeof import("../src/lib/google-identity")>(
    "../src/lib/google-identity",
  );
  return { ...actual, loadGoogleIdentity: () => Promise.reject(new Error("not in these tests")) };
});

type Responder = (url: string, init: RequestInit) => Response | Promise<Response>;

const urlOf = (input: RequestInfo | URL): string =>
  typeof input === "string" ? input : input instanceof URL ? input.href : input.url;

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const fail = (status: number, code: string, extra: Record<string, unknown> = {}): Response =>
  json(status, { error: { code, message: "server wording", ...extra } });

const UNVERIFIED = {
  id: "u1",
  name: "Nadia",
  email: "nadia@example.com",
  avatarUrl: null,
  role: "STUDENT",
  emailVerified: false,
};

const VERIFIED = { ...UNVERIFIED, emailVerified: true };

let calls: string[] = [];
let bodies: Record<string, unknown>[] = [];

/** Who /auth/me answers with, so a test can change it mid-flight. */
let session: typeof UNVERIFIED | null = null;

function mockApi(responder: Responder) {
  vi.stubGlobal(
    "fetch",
    vi.fn((input: RequestInfo | URL, init: RequestInit = {}) => {
      const url = urlOf(input);
      calls.push(`${init.method ?? "GET"} ${url}`);
      if (typeof init.body === "string") {
        bodies.push(JSON.parse(init.body) as Record<string, unknown>);
      }

      if (url.endsWith("/auth/me") || url.endsWith("/auth/refresh")) {
        return Promise.resolve(session ? json(200, session) : fail(401, "UNAUTHENTICATED"));
      }
      return Promise.resolve(responder(url, init));
    }),
  );
}

/** Shows the current path and query, so the address bar can be asserted on. */
function Address() {
  const location = useLocation();
  return <output data-testid="address">{`${location.pathname}${location.search}`}</output>;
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

function renderApp(route: string, { strict = false } = {}) {
  const [pathname = "/", search = ""] = at(route).split("?");

  const tree = (
    <MemoryRouter initialEntries={[{ pathname, ...(search ? { search: `?${search}` } : {}) }]}>
      <ThemeProvider>
        <WithLanguage>
          <AuthProvider>
          <Address />
          <Routes>
            <Route path="/en/login" element={<SignInPage />} />
            <Route path="/en/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/en/reset-password" element={<ResetPasswordPage />} />
            <Route path="/en/verify-email" element={<VerifyEmailPage />} />
            <Route path="/en" element={<p>the site</p>} />
            <Route path="/en/course" element={<p>the course</p>} />
          </Routes>
        </AuthProvider>
        </WithLanguage>
      </ThemeProvider>
    </MemoryRouter>
  );

  return render(strict ? <StrictMode>{tree}</StrictMode> : tree);
}

const addressNow = (): string => screen.getByTestId("address").textContent ?? "";

beforeEach(() => {
  calls = [];
  bodies = [];
  session = null;
  resetRefreshState();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/* -- /forgot-password ----------------------------------------------------- */

describe("/forgot-password", () => {
  it("asks for the address, then says to check the inbox", async () => {
    mockApi(() => json(200, { ok: true }));
    const user = userEvent.setup();
    renderApp("/forgot-password");

    expect(await screen.findByText("Forgot your password?")).toBeInTheDocument();

    await user.type(screen.getByLabelText("Email"), "sara@example.com");
    await user.click(screen.getByRole("button", { name: "Send reset link" }));

    expect(await screen.findByText("Check your email")).toBeInTheDocument();
    // The address is shown back: a typo in it is the commonest reason a link
    // never arrives, and this is how anyone notices.
    expect(screen.getByText("sara@example.com")).toBeInTheDocument();
    expect(bodies).toContainEqual({ email: "sara@example.com" });
  });

  it("never says whether the account exists", async () => {
    mockApi(() => json(200, { ok: true }));
    const user = userEvent.setup();
    renderApp("/forgot-password");

    await user.type(screen.getByLabelText("Email"), "nobody@example.com");
    await user.click(screen.getByRole("button", { name: "Send reset link" }));

    // The same screen, hedged the same way the server's answer is.
    expect(await screen.findByText("Check your email")).toBeInTheDocument();
    expect(screen.getByText(/If an account exists for/)).toBeInTheDocument();
  });

  it("prefills the address the sign-in page passed along", async () => {
    mockApi(() => json(200, { ok: true }));
    renderApp("/en/forgot-password?email=sara%40example.com");

    expect(await screen.findByLabelText("Email")).toHaveValue("sara@example.com");
  });

  it("locks the resend button for a minute, with the count on it", async () => {
    mockApi(() => json(200, { ok: true }));
    const user = userEvent.setup();
    renderApp("/forgot-password");

    await user.type(screen.getByLabelText("Email"), "sara@example.com");
    await user.click(screen.getByRole("button", { name: "Send reset link" }));
    await screen.findByText("Check your email");

    // Already counting: the first send is a send, and the next press is a
    // resend whatever the button says.
    const locked = screen.getByRole("button", { name: /Resend in \d+s/ });
    expect(locked).toBeDisabled();

    await user.click(locked);
    // Still one request — the disabled attribute is what stops a second, not
    // trusting anyone not to press.
    expect(calls.filter((call) => call.includes("/auth/forgot-password"))).toHaveLength(1);
  });

  it("will not send a request for an address that is not one", async () => {
    mockApi(() => json(200, { ok: true }));
    const user = userEvent.setup();
    renderApp("/forgot-password");

    await user.type(screen.getByLabelText("Email"), "not-an-email");
    await user.click(screen.getByRole("button", { name: "Send reset link" }));

    expect(await screen.findByText("Enter a valid email address.")).toBeInTheDocument();
    expect(calls.filter((call) => call.includes("/auth/forgot-password"))).toEqual([]);
  });

  it("shows the client's wording when the server refuses, not the server's", async () => {
    mockApi(() => fail(429, "RATE_LIMITED"));
    const user = userEvent.setup();
    renderApp("/forgot-password");

    await user.type(screen.getByLabelText("Email"), "sara@example.com");
    await user.click(screen.getByRole("button", { name: "Send reset link" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Too many attempts. Try again in a few minutes.",
    );
    expect(screen.queryByText(/server wording/)).not.toBeInTheDocument();
    // Still on the form, because nothing was sent.
    expect(screen.getByRole("button", { name: "Send reset link" })).toBeInTheDocument();
  });
});

/* -- /reset-password ------------------------------------------------------ */

describe("/reset-password", () => {
  it("takes the token out of the address as soon as it has read it", async () => {
    mockApi(() => json(200, { ok: true }));
    renderApp("/reset-password?token=secret-token");

    expect(await screen.findByText("Choose a new password")).toBeInTheDocument();
    // Gone from the bar, so it is not in history, in a screenshot, or in the
    // Referer of anything this page goes on to request.
    expect(addressNow()).toBe("/en/reset-password");
    expect(addressNow()).not.toContain("secret-token");
  });

  it("asks the browser to send no referrer", async () => {
    mockApi(() => json(200, { ok: true }));
    renderApp("/reset-password?token=secret-token");

    await screen.findByText("Choose a new password");
    const meta = document.head.querySelector('meta[name="referrer"]');
    expect(meta?.getAttribute("content")).toBe("no-referrer");
  });

  it("still sends the token it captured, after removing it", async () => {
    mockApi(() => json(200, { ok: true }));
    const user = userEvent.setup();
    renderApp("/reset-password?token=secret-token");

    await user.type(await screen.findByLabelText("New password"), "a brand new passphrase");
    await user.click(screen.getByRole("button", { name: "Save new password" }));

    expect(await screen.findByText("Password changed")).toBeInTheDocument();
    expect(bodies).toContainEqual({ token: "secret-token", password: "a brand new passphrase" });
  });

  it("offers a way to sign in once the password is changed", async () => {
    mockApi(() => json(200, { ok: true }));
    const user = userEvent.setup();
    renderApp("/reset-password?token=t");

    await user.type(await screen.findByLabelText("New password"), "a brand new passphrase");
    await user.click(screen.getByRole("button", { name: "Save new password" }));

    await screen.findByText("Password changed");
    expect(
      screen.getByText("You’ve been signed out of all your devices. Sign in with your new password."),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByText("Welcome back.")).toBeInTheDocument();
  });

  it("shows the expired state when the link is spent", async () => {
    mockApi(() => fail(400, "TOKEN_INVALID"));
    const user = userEvent.setup();
    renderApp("/reset-password?token=used-already");

    await user.type(await screen.findByLabelText("New password"), "a brand new passphrase");
    await user.click(screen.getByRole("button", { name: "Save new password" }));

    expect(await screen.findByText("This link has expired")).toBeInTheDocument();
    expect(screen.queryByText(/server wording/)).not.toBeInTheDocument();
  });

  it("sends the expired state to a new link", async () => {
    mockApi(() => fail(400, "TOKEN_INVALID"));
    const user = userEvent.setup();
    renderApp("/reset-password?token=used-already");

    await user.type(await screen.findByLabelText("New password"), "a brand new passphrase");
    await user.click(screen.getByRole("button", { name: "Save new password" }));
    await screen.findByText("This link has expired");

    await user.click(screen.getByRole("button", { name: "Send a new link" }));
    expect(await screen.findByText("Forgot your password?")).toBeInTheDocument();
  });

  it("treats an address with no token as a broken link", async () => {
    mockApi(() => json(200, { ok: true }));
    renderApp("/reset-password");

    expect(await screen.findByText("This link has expired")).toBeInTheDocument();
    // Nothing was asked of the server: there was nothing to ask about.
    expect(calls.filter((call) => call.includes("/auth/reset-password"))).toEqual([]);
  });

  it("checks the length before spending the link", async () => {
    mockApi(() => json(200, { ok: true }));
    const user = userEvent.setup();
    renderApp("/reset-password?token=t");

    await user.type(await screen.findByLabelText("New password"), "short");
    await user.click(screen.getByRole("button", { name: "Save new password" }));

    expect(await screen.findByText("Use at least 8 characters.")).toBeInTheDocument();
    expect(calls.filter((call) => call.includes("/auth/reset-password"))).toEqual([]);
  });

  it("keeps a signed-in session's chrome honest afterwards", async () => {
    session = VERIFIED;
    mockApi((url) =>
      url.endsWith("/auth/reset-password") ? json(200, { ok: true }) : fail(401, "UNAUTHENTICATED"),
    );
    const user = userEvent.setup();
    renderApp("/reset-password?token=t");

    // Signed in, so the page can name the address the way the design does.
    expect(await screen.findByText("nadia@example.com")).toBeInTheDocument();

    // The reset revokes every session, this one included.
    session = null;
    await user.type(screen.getByLabelText("New password"), "a brand new passphrase");
    await user.click(screen.getByRole("button", { name: "Save new password" }));

    await screen.findByText("Password changed");
    // It asked again who it is, rather than waiting for the next request to
    // fail: that is what takes the signed-in chrome down.
    expect(calls.filter((call) => call.endsWith("/auth/me")).length).toBeGreaterThan(1);
  });
});

/* -- /verify-email -------------------------------------------------------- */

describe("/verify-email", () => {
  it("confirms on load and names the address", async () => {
    mockApi(() => json(200, { ok: true, email: "nadia@example.com" }));
    renderApp("/verify-email?token=good");

    expect(await screen.findByText("Email confirmed")).toBeInTheDocument();
    expect(screen.getByText("nadia@example.com")).toBeInTheDocument();
    expect(bodies).toContainEqual({ token: "good" });
  });

  it("asks exactly once, even under strict mode", async () => {
    mockApi(() => json(200, { ok: true, email: "nadia@example.com" }));
    renderApp("/verify-email?token=good", { strict: true });

    await screen.findByText("Email confirmed");

    // The token is single-use: a second call would spend what the first one
    // spent and turn a success into the expired page.
    expect(calls.filter((call) => call.includes("/auth/verify-email"))).toHaveLength(1);
  });

  it("takes the token out of the address", async () => {
    mockApi(() => json(200, { ok: true, email: "nadia@example.com" }));
    renderApp("/verify-email?token=secret-token");

    await screen.findByText("Email confirmed");
    expect(addressNow()).toBe("/en/verify-email");
  });

  it("continues to the site, or to where they were heading", async () => {
    mockApi(() => json(200, { ok: true, email: "nadia@example.com" }));
    const user = userEvent.setup();
    renderApp("/verify-email?token=good&next=%2Fcourse");

    await screen.findByText("Email confirmed");
    await user.click(screen.getByRole("button", { name: "Continue" }));

    expect(await screen.findByText("the course")).toBeInTheDocument();
  });

  it("refuses to follow a next that leaves the site", async () => {
    mockApi(() => json(200, { ok: true, email: "nadia@example.com" }));
    const user = userEvent.setup();
    renderApp("/verify-email?token=good&next=https%3A%2F%2Felsewhere.example");

    await screen.findByText("Email confirmed");
    await user.click(screen.getByRole("button", { name: "Continue" }));

    expect(await screen.findByText("the site")).toBeInTheDocument();
  });

  it("shows the dead-link state for a spent token", async () => {
    mockApi(() => fail(400, "TOKEN_INVALID"));
    renderApp("/verify-email?token=used");

    expect(await screen.findByText("This link doesn’t work any more")).toBeInTheDocument();
    expect(screen.queryByText(/server wording/)).not.toBeInTheDocument();
  });

  it("treats an address with no token as a broken link", async () => {
    mockApi(() => json(200, { ok: true }));
    renderApp("/verify-email");

    expect(await screen.findByText("This link doesn’t work any more")).toBeInTheDocument();
    expect(calls.filter((call) => call.includes("/auth/verify-email"))).toEqual([]);
  });

  it("sends a signed-in visitor a new link from here", async () => {
    session = UNVERIFIED;
    mockApi((url) =>
      url.endsWith("/auth/resend-verification")
        ? json(200, { ok: true })
        : fail(400, "TOKEN_INVALID"),
    );
    const user = userEvent.setup();
    renderApp("/verify-email?token=used");

    await screen.findByText("This link doesn’t work any more");
    await user.click(await screen.findByRole("button", { name: "Send a new link" }));

    expect(calls).toContain("POST /api/auth/resend-verification");
    expect(await screen.findByRole("button", { name: /try again in \d+s/i })).toBeDisabled();
  });

  it("sends a signed-out visitor to sign in first", async () => {
    mockApi(() => fail(400, "TOKEN_INVALID"));
    const user = userEvent.setup();
    renderApp("/verify-email?token=used");

    await screen.findByText("This link doesn’t work any more");
    await user.click(screen.getByRole("button", { name: "Send a new link" }));

    expect(await screen.findByText("Welcome back.")).toBeInTheDocument();
    // The course page, which is where the verify-email page now sends
    // somebody who has to sign in first: it is the page with the course on
    // it, and the account page it used to name no longer exists.
    expect(addressNow()).toBe("/en/login?next=%2Fen%2Fcourse");
    expect(calls.filter((call) => call.includes("/auth/resend-verification"))).toEqual([]);
  });
});

/* -- the way in ----------------------------------------------------------- */

describe("the sign-in form", () => {
  it("offers the forgotten-password page, carrying what was typed", async () => {
    mockApi(() => json(200, { ok: true }));
    const user = userEvent.setup();
    renderApp("/login");

    await user.type(await screen.findByLabelText("Email"), "sara@example.com");

    const link = screen.getByRole("link", { name: "Forgot password?" });
    expect(link).toHaveAttribute("href", "/en/forgot-password?email=sara%40example.com");

    await user.click(link);
    expect(await screen.findByLabelText("Email")).toHaveValue("sara@example.com");
  });

  it("links there without a query when nothing has been typed", async () => {
    mockApi(() => json(200, { ok: true }));
    renderApp("/login");

    expect(await screen.findByRole("link", { name: "Forgot password?" })).toHaveAttribute(
      "href",
      "/en/forgot-password",
    );
  });
});
