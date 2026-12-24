import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "../src/features/auth/AuthProvider";
import { ThemeProvider } from "../src/features/theme/ThemeProvider";
import { WithLanguage } from "./helpers/i18n";
import { resetRefreshState } from "../src/lib/api";
import { SignInPage } from "../src/pages/SignInPage";
import { SignUpPage } from "../src/pages/SignUpPage";

/**
 * These drive the real pages against a mocked fetch, so they check what a
 * person actually sees for each code the server can return — not just what the
 * mapping function computes.
 *
 * Google is deliberately unavailable here, so these stay about the email form;
 * the Google path has its own file. An unmocked loader would also try to fetch
 * a script from accounts.google.com, which no test should do.
 */
vi.mock("../src/lib/google-identity", async () => {
  const actual = await vi.importActual<typeof import("../src/lib/google-identity")>(
    "../src/lib/google-identity",
  );
  return { ...actual, loadGoogleIdentity: () => Promise.reject(new Error("not in these tests")) };
});

type Responder = (url: string, init: RequestInit) => Response | Promise<Response>;

/** fetch takes a string, a URL or a Request; all three have to become a path. */
const urlOf = (input: RequestInfo | URL): string =>
  typeof input === "string" ? input : input instanceof URL ? input.href : input.url;

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const fail = (status: number, code: string, issues?: unknown): Response =>
  json(status, { error: { code, message: "server wording", ...(issues ? { issues } : {}) } });

const USER = {
  id: "u1",
  name: null,
  email: "nadia@example.com",
  avatarUrl: null,
  role: "STUDENT",
  emailVerified: false,
  isEnrolled: false,
};

let calls: string[] = [];

/** Signed out to begin with: /me and /refresh both refuse, as they would. */
function mockApi(responder: Responder) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
      const url = urlOf(input);
      calls.push(`${init.method ?? "GET"} ${url}`);
      if (url.endsWith("/auth/me") || url.endsWith("/auth/refresh")) {
        return fail(401, "UNAUTHENTICATED");
      }
      return responder(url, init);
    }),
  );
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

function renderAuth(route: string) {
  const entry = at(route);
  return render(
    <MemoryRouter initialEntries={[entry]}>
      {/* The Google button reads the theme, so the pages need the provider
          the real app wraps them in. */}
      <ThemeProvider>
        <WithLanguage>
          <AuthProvider>
          <Routes>
            <Route path="/en/login" element={<SignInPage />} />
            <Route path="/en/register" element={<SignUpPage />} />
            <Route path="/en" element={<p>the site</p>} />
            {/* Where the two forms now land. Sign-in sends an account that
                has not bought anything to the course page, at its price —
                somebody signing in is usually in the middle of buying — and
                sign-up sends a brand new account to confirm the address
                first. */}
            <Route path="/en/course" element={<p>the course page</p>} />
            <Route path="/en/confirm-email" element={<p>the confirm page</p>} />
          </Routes>
        </AuthProvider>
        </WithLanguage>
      </ThemeProvider>
    </MemoryRouter>,
  );
}

async function fillSignIn(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText("Email"), "nadia@example.com");
  await user.type(screen.getByLabelText("Password"), "correct horse battery staple");
}

async function fillSignUp(user: ReturnType<typeof userEvent.setup>) {
  // No name field any more: signing up asks for an email and a password.
  await user.type(screen.getByLabelText("Email"), "nadia@example.com");
  await user.type(screen.getByLabelText("Password"), "correct horse battery staple");
}

beforeEach(() => {
  calls = [];
  resetRefreshState();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the sign-in form", () => {
  it("shows the banner and marks both fields for a wrong password", async () => {
    mockApi(() => fail(401, "INVALID_CREDENTIALS"));
    const user = userEvent.setup();
    renderAuth("/login");

    await fillSignIn(user);
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Invalid email or password. Check them and try again.");
    expect(alert).not.toHaveTextContent("server wording");

    expect(screen.getByLabelText("Email")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("Password")).toHaveAttribute("aria-invalid", "true");
  });

  it("shows the rate-limit banner", async () => {
    mockApi(() => fail(429, "RATE_LIMITED"));
    const user = userEvent.setup();
    renderAuth("/login");

    await fillSignIn(user);
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Too many attempts. Try again in a few minutes.",
    );
  });

  it("shows the generic banner for a server fault, with no detail", async () => {
    mockApi(() => fail(500, "INTERNAL_ERROR"));
    const user = userEvent.setup();
    renderAuth("/login");

    await fillSignIn(user);
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Something went wrong. Please try again.");
    expect(alert).not.toHaveTextContent("INTERNAL_ERROR");
  });

  it("checks the fields itself before sending anything", async () => {
    mockApi(() => json(200, USER));
    const user = userEvent.setup();
    renderAuth("/login");

    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByText("Enter your email address.")).toBeInTheDocument();
    expect(screen.getByText("Enter your password.")).toBeInTheDocument();
    expect(calls.filter((c) => c.includes("/auth/login"))).toHaveLength(0);
  });

  it("clears a field error as the field is corrected", async () => {
    mockApi(() => json(200, USER));
    const user = userEvent.setup();
    renderAuth("/login");

    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByText("Enter your email address.")).toBeInTheDocument();

    await user.type(screen.getByLabelText("Email"), "nadia@example.com");

    await waitFor(() => {
      expect(screen.queryByText("Enter your email address.")).not.toBeInTheDocument();
    });
  });

  it("does not tell anyone their password is too short at sign-in", async () => {
    mockApi(() => fail(401, "INVALID_CREDENTIALS"));
    const user = userEvent.setup();
    renderAuth("/login");

    await user.type(screen.getByLabelText("Email"), "nadia@example.com");
    await user.type(screen.getByLabelText("Password"), "short");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    // It was sent, and answered 401 — not refused locally for its length.
    await screen.findByRole("alert");
    expect(calls.filter((c) => c.includes("/auth/login"))).toHaveLength(1);
    expect(screen.queryByText(/at least 8 characters/i)).not.toBeInTheDocument();
  });

  it("disables the button while submitting and does not send twice", async () => {
    let release = (): void => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });

    mockApi(async () => {
      await held;
      return json(200, USER);
    });

    const user = userEvent.setup();
    renderAuth("/login");
    await fillSignIn(user);

    await user.click(screen.getByRole("button", { name: "Sign in" }));

    const pending = await screen.findByRole("button", { name: /Signing in/ });
    expect(pending).toBeDisabled();
    // The inputs stay usable: nothing the person typed becomes unreachable.
    expect(screen.getByLabelText("Email")).toBeEnabled();
    expect(screen.getByLabelText("Password")).toBeEnabled();

    await user.click(pending);
    expect(calls.filter((c) => c.includes("/auth/login"))).toHaveLength(1);

    release();
    await waitFor(() => expect(screen.getByText("the course page")).toBeInTheDocument());
  });

  it("toggles the password between hidden and shown", async () => {
    mockApi(() => json(200, USER));
    const user = userEvent.setup();
    renderAuth("/login");

    const field = screen.getByLabelText("Password");
    const toggle = screen.getByRole("button", { name: "Show" });

    expect(field).toHaveAttribute("type", "password");
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    expect(toggle).toHaveAttribute("aria-controls", "password");

    await user.click(toggle);

    expect(screen.getByLabelText("Password")).toHaveAttribute("type", "text");
    expect(screen.getByRole("button", { name: "Hide" })).toHaveAttribute("aria-pressed", "true");
  });

  it("prefills the email it was sent with", () => {
    mockApi(() => json(200, USER));
    renderAuth("/login?email=nadia%40example.com");

    expect(screen.getByLabelText("Email")).toHaveValue("nadia@example.com");
  });
});

describe("the sign-up form", () => {
  it("puts an existing email under the field, with a way to sign in", async () => {
    mockApi(() => fail(409, "EMAIL_TAKEN"));
    const user = userEvent.setup();
    renderAuth("/register");

    await fillSignUp(user);
    await user.click(screen.getByRole("button", { name: "Create account" }));

    const message = await screen.findByText(/An account with this email already exists/);
    expect(screen.getByLabelText("Email")).toHaveAttribute("aria-invalid", "true");
    // No banner: the problem belongs to one field.
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    const link = within(message).getByRole("link", { name: "Sign in instead" });
    expect(link).toHaveAttribute("href", "/en/login?email=nadia%40example.com");
  });

  it("shows the closed-for-sign-up banner", async () => {
    mockApi(() => fail(403, "REGISTRATION_CLOSED"));
    const user = userEvent.setup();
    renderAuth("/register");

    await fillSignUp(user);
    await user.click(screen.getByRole("button", { name: "Create account" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Sign-up is closed right now.");
  });

  it("shows the suspended banner", async () => {
    mockApi(() => fail(403, "ACCOUNT_SUSPENDED"));
    const user = userEvent.setup();
    renderAuth("/register");

    await fillSignUp(user);
    await user.click(screen.getByRole("button", { name: "Create account" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "This account is suspended. Contact us on WhatsApp.",
    );
  });

  it("maps a 422 back onto the fields the server named", async () => {
    mockApi(() =>
      fail(422, "VALIDATION_FAILED", [
        { path: "email", message: "Invalid email" },
        { path: "password", message: "Too small" },
      ]),
    );
    const user = userEvent.setup();
    renderAuth("/register");

    await fillSignUp(user);
    await user.click(screen.getByRole("button", { name: "Create account" }));

    await waitFor(() => {
      expect(screen.getByLabelText("Email")).toHaveAttribute("aria-invalid", "true");
    });
    expect(screen.getByText("Enter a valid email address.")).toBeInTheDocument();
    // The server's own English never reaches the page.
    expect(screen.queryByText(/Invalid email$/)).not.toBeInTheDocument();
  });

  it("asks for eight characters before sending a short password", async () => {
    mockApi(() => json(200, USER));
    const user = userEvent.setup();
    renderAuth("/register");

    await user.type(screen.getByLabelText("Email"), "nadia@example.com");
    await user.type(screen.getByLabelText("Password"), "short");
    await user.click(screen.getByRole("button", { name: "Create account" }));

    expect(await screen.findByText("Use at least 8 characters.")).toBeInTheDocument();
    expect(calls.filter((c) => c.includes("/auth/register"))).toHaveLength(0);
  });

  it("does not render the parts that belong to later stages", async () => {
    mockApi(() => json(200, USER));
    renderAuth("/register");

    // Resetting a password needs email delivery, which is a later stage.
    expect(screen.queryByText(/Forgot password/)).not.toBeInTheDocument();

    // And with Google unavailable, neither it nor its divider appears.
    await waitFor(() => {
      expect(screen.queryByText("or with email")).not.toBeInTheDocument();
    });
  });

  it("asks for an email and a password, and nothing else", () => {
    mockApi(() => json(200, USER));
    renderAuth("/register");

    expect(screen.getByLabelText("Email")).toBeInTheDocument();
    expect(screen.getByLabelText("Password")).toBeInTheDocument();
    // The name field is gone: no student-facing screen ever prints a name, so
    // asking for one was a required field in front of the thing people came
    // for.
    expect(screen.queryByLabelText("Full name")).not.toBeInTheDocument();
  });

  it("sends only an email and a password", async () => {
    let sent: unknown = null;
    mockApi((url, init) => {
      // The body is always a JSON string here: apiRequest stringifies it
      // before fetch ever sees it.
      if (url.endsWith("/auth/register") && typeof init.body === "string") {
        sent = JSON.parse(init.body);
      }
      return json(201, USER);
    });

    const user = userEvent.setup();
    renderAuth("/register");

    await fillSignUp(user);
    await user.click(screen.getByRole("button", { name: "Create account" }));

    await waitFor(() => expect(sent).not.toBeNull());
    expect(sent).toEqual({ email: "nadia@example.com", password: "correct horse battery staple" });
  });

  it("goes to the confirm page, not to wherever next pointed", async () => {
    mockApi(() => json(201, USER));
    const user = userEvent.setup();
    renderAuth("/register?next=%2Fen");

    await fillSignUp(user);
    await user.click(screen.getByRole("button", { name: "Create account" }));

    // A brand new account has an address nobody has proved. The `next` is not
    // lost — the confirm page carries on to it once the address is proved.
    expect(await screen.findByText("the confirm page")).toBeInTheDocument();
  });
});
