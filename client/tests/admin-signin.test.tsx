import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetAdminRefreshState } from "../src/features/admin/admin.api";
import { ThemeProvider } from "../src/features/theme/ThemeProvider";
import { AdminApp } from "../src/pages/admin/AdminApp";
import { isOverview, QUIET_OVERVIEW } from "./helpers/overview";

const urlOf = (input: RequestInfo | URL): string =>
  typeof input === "string" ? input : input instanceof URL ? input.href : input.url;

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const refused = (): Response =>
  json(401, { error: { code: "INVALID_CREDENTIALS", message: "Invalid email, password or code." } });

const OWNER = {
  name: "Mohamed Fayed",
  email: "owner@example.com",
  passwordChangedAt: null,
  totpEnabledAt: "2026-12-01T00:00:00.000Z",
  recoveryCodesLeft: 9,
};

type Handler = (url: string, init: RequestInit) => Response | Promise<Response>;

/**
 * The account endpoint as the server really behaves: refused until a code has
 * been proved, and answering afterwards. Without this the page would find a
 * session on load and bounce straight past the form it is meant to test.
 */
function serveSignIn() {
  let signedIn = false;

  return serve((url) => {
    if (url.endsWith("/auth/login")) return json(200, { step: "code" });

    if (url.endsWith("/auth/verify")) {
      signedIn = true;
      return json(200, { ok: true, recoveryCodesLeft: 9 });
    }

    if (!signedIn) return json(401, { error: { code: "UNAUTHENTICATED" } });
    if (url.endsWith("/account/sessions")) return json(200, { sessions: [] });
    if (isOverview(url)) return json(200, QUIET_OVERVIEW);
    return json(200, OWNER);
  });
}

function serve(handler: Handler) {
  const paths: string[] = [];
  const bodies: unknown[] = [];

  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
      paths.push(urlOf(input));
      bodies.push(typeof init.body === "string" ? JSON.parse(init.body) : undefined);
      return handler(urlOf(input), init);
    }),
  );

  return { paths, bodies };
}

/** The real tree, mounted exactly as the router mounts it. */
function renderAdmin(path = "/admin/login") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <ThemeProvider>
        <Routes>
          <Route path="/admin/*" element={<AdminApp />} />
        </Routes>
      </ThemeProvider>
    </MemoryRouter>,
  );
}

/** Signs in as far as the code step. */
async function reachCodeStep(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText("Email"), "owner@example.com");
  await user.type(screen.getByLabelText("Password"), "a-very-long-password");
  await user.click(screen.getByRole("button", { name: "Continue" }));
  await screen.findByRole("heading", { name: "Enter your code" });
}

beforeEach(() => {
  resetAdminRefreshState();
  sessionStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
  sessionStorage.clear();
});

describe("the owner's sign-in", () => {
  it("asks for a password first, with the button off until both are filled in", async () => {
    const user = userEvent.setup();
    serve(() => json(401, { error: { code: "UNAUTHENTICATED" } }));

    renderAdmin();
    await screen.findByRole("heading", { name: "Sign in to your dashboard" });

    const button = screen.getByRole("button", { name: "Continue" });
    expect(button).toBeDisabled();

    await user.type(screen.getByLabelText("Email"), "owner@example.com");
    expect(button).toBeDisabled();

    await user.type(screen.getByLabelText("Password"), "a-very-long-password");
    expect(button).toBeEnabled();
  });

  it("moves to the code step without creating a session", async () => {
    const user = userEvent.setup();
    const { paths } = serve((url) =>
      url.endsWith("/auth/login")
        ? json(200, { step: "code" })
        : json(401, { error: { code: "UNAUTHENTICATED" } }),
    );

    renderAdmin();
    await screen.findByRole("heading", { name: "Sign in to your dashboard" });
    await reachCodeStep(user);

    expect(screen.getByLabelText("6-digit code")).toBeInTheDocument();
    // The password step did not fetch the account: there is no session yet.
    expect(paths.filter((path) => path.endsWith("/account"))).toHaveLength(1);
  });

  it("keeps every refusal the same, and says so without guessing why", async () => {
    const user = userEvent.setup();
    serve((url) => (url.endsWith("/auth/login") ? refused() : json(401, { error: { code: "UNAUTHENTICATED" } })));

    renderAdmin();
    await screen.findByRole("heading", { name: "Sign in to your dashboard" });

    await user.type(screen.getByLabelText("Email"), "owner@example.com");
    await user.type(screen.getByLabelText("Password"), "wrong");
    await user.click(screen.getByRole("button", { name: "Continue" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Check your email and password and try again.");
    // Nothing in the wording narrows it down to one field or the other.
    expect(alert.textContent).not.toMatch(/password is|no account|not found/i);
  });

  it("submits once when the sixth digit arrives", async () => {
    const user = userEvent.setup();
    const { paths } = serve((url) => {
      if (url.endsWith("/auth/login")) return json(200, { step: "code" });
      if (url.endsWith("/auth/verify")) return refused();
      return json(401, { error: { code: "UNAUTHENTICATED" } });
    });

    renderAdmin();
    await screen.findByRole("heading", { name: "Sign in to your dashboard" });
    await reachCodeStep(user);

    await user.type(screen.getByLabelText("6-digit code"), "481902");
    await screen.findByText("That code didn’t match. Try the current one.");

    expect(paths.filter((path) => path.endsWith("/auth/verify"))).toHaveLength(1);
  });

  it("clears the code and puts the keyboard back in it after a wrong one", async () => {
    const user = userEvent.setup();
    serve((url) => {
      if (url.endsWith("/auth/login")) return json(200, { step: "code" });
      if (url.endsWith("/auth/verify")) return refused();
      return json(401, { error: { code: "UNAUTHENTICATED" } });
    });

    renderAdmin();
    await screen.findByRole("heading", { name: "Sign in to your dashboard" });
    await reachCodeStep(user);

    const field = screen.getByLabelText("6-digit code");
    await user.type(field, "481902");

    await waitFor(() => {
      expect(field).toHaveValue("");
      expect(field).toHaveFocus();
    });
  });

  it("sends a recovery code to the same endpoint, in the same field", async () => {
    const user = userEvent.setup();
    const { paths, bodies } = serveSignIn();

    renderAdmin();
    await screen.findByRole("heading", { name: "Sign in to your dashboard" });
    await reachCodeStep(user);

    await user.click(screen.getByRole("button", { name: "Use a recovery code" }));
    await screen.findByRole("heading", { name: "Use a recovery code" });

    await user.type(screen.getByLabelText("Recovery code"), "7kq4-m2xd");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    await screen.findByRole("heading", { level: 1, name: "Overview" });

    const verify = paths.indexOf("/api/admin/auth/verify");
    expect(bodies[verify]).toEqual({ code: "7kq4-m2xd" });
  });

  it("says once, wherever the owner lands, how many recovery codes are left", async () => {
    const user = userEvent.setup();
    serveSignIn();

    renderAdmin();
    await screen.findByRole("heading", { name: "Sign in to your dashboard" });
    await reachCodeStep(user);

    await user.type(screen.getByLabelText("6-digit code"), "481902");
    // Overview, not Account: the notice is in the frame, so it is said on
    // whichever page the sign-in lands on.
    await screen.findByRole("heading", { level: 1, name: "Overview" });

    expect(screen.getByText(/signed in with a recovery code/i)).toHaveTextContent(
      "9 codes are left",
    );
  });

  it("says nothing about recovery codes after an ordinary sign-in", async () => {
    const user = userEvent.setup();
    let signedIn = false;
    serve((url) => {
      if (url.endsWith("/auth/login")) return json(200, { step: "code" });
      if (url.endsWith("/auth/verify")) {
        signedIn = true;
        // No recoveryCodesLeft: the server only sends it when one was spent.
        return json(200, { ok: true });
      }
      if (!signedIn) return json(401, { error: { code: "UNAUTHENTICATED" } });
      if (url.endsWith("/account/sessions")) return json(200, { sessions: [] });
    if (isOverview(url)) return json(200, QUIET_OVERVIEW);
    return json(200, OWNER);
    });

    renderAdmin();
    await screen.findByRole("heading", { name: "Sign in to your dashboard" });
    await reachCodeStep(user);

    await user.type(screen.getByLabelText("6-digit code"), "481902");
    await screen.findByRole("heading", { level: 1, name: "Overview" });

    expect(screen.queryByText(/signed in with a recovery code/i)).not.toBeInTheDocument();
  });

  /**
   * The challenge is dead after five, and the server says so with the same
   * refusal it gives a single wrong code. Without counting, the page would
   * repeat "that didn't match" at someone who can no longer get in that way.
   */
  it("sends the owner back to the password after five wrong codes", async () => {
    const user = userEvent.setup();
    const { paths } = serve((url) => {
      if (url.endsWith("/auth/login")) return json(200, { step: "code" });
      if (url.endsWith("/auth/verify")) return refused();
      return json(401, { error: { code: "UNAUTHENTICATED" } });
    });

    renderAdmin();
    await screen.findByRole("heading", { name: "Sign in to your dashboard" });
    await reachCodeStep(user);

    for (let attempt = 1; attempt <= 5; attempt += 1) {
      await user.type(screen.getByLabelText("6-digit code"), "000000");
      if (attempt < 5) await screen.findByText("That code didn’t match. Try the current one.");
    }

    await screen.findByRole("heading", { name: "Sign in to your dashboard" });
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Too many wrong codes. Start again with your password.",
    );

    // Five tries, and the page stopped rather than sending a sixth.
    expect(paths.filter((path) => path.endsWith("/auth/verify"))).toHaveLength(5);
    expect(sessionStorage.getItem("admin-sign-in")).toBeNull();
  });

  it("counts a wrong code and a wrong recovery code against the same five", async () => {
    const user = userEvent.setup();
    const { paths } = serve((url) => {
      if (url.endsWith("/auth/login")) return json(200, { step: "code" });
      if (url.endsWith("/auth/verify")) return refused();
      return json(401, { error: { code: "UNAUTHENTICATED" } });
    });

    renderAdmin();
    await screen.findByRole("heading", { name: "Sign in to your dashboard" });
    await reachCodeStep(user);

    await user.type(screen.getByLabelText("6-digit code"), "000000");
    await screen.findByText("That code didn’t match. Try the current one.");
    await user.type(screen.getByLabelText("6-digit code"), "000000");
    await screen.findByText("That code didn’t match. Try the current one.");

    await user.click(screen.getByRole("button", { name: "Use a recovery code" }));
    await screen.findByRole("heading", { name: "Use a recovery code" });

    for (let attempt = 0; attempt < 3; attempt += 1) {
      await user.clear(screen.getByLabelText("Recovery code"));
      await user.type(screen.getByLabelText("Recovery code"), "aaaa-bbbb");
      await user.click(screen.getByRole("button", { name: "Sign in" }));
      if (attempt < 2) await screen.findByText("That code isn’t valid or was already used.");
    }

    await screen.findByRole("heading", { name: "Sign in to your dashboard" });
    expect(paths.filter((path) => path.endsWith("/auth/verify"))).toHaveLength(5);
  });

  it("does not spend an attempt on a rate limit", async () => {
    const user = userEvent.setup();
    serve((url) => {
      if (url.endsWith("/auth/login")) return json(200, { step: "code" });
      if (url.endsWith("/auth/verify")) return json(429, { error: { code: "RATE_LIMITED" } });
      return json(401, { error: { code: "UNAUTHENTICATED" } });
    });

    renderAdmin();
    await screen.findByRole("heading", { name: "Sign in to your dashboard" });
    await reachCodeStep(user);

    for (let attempt = 0; attempt < 6; attempt += 1) {
      await user.type(screen.getByLabelText("6-digit code"), "000000");
      await screen.findByText("Too many attempts. Try again in a few minutes.");
    }

    // Still on the code step: a 429 was never checked against the challenge.
    expect(screen.getByRole("heading", { name: "Enter your code" })).toBeInTheDocument();
  });

  it("resumes the code step after a reload, without storing the email", async () => {
    const user = userEvent.setup();
    serve((url) =>
      url.endsWith("/auth/login")
        ? json(200, { step: "code" })
        : json(401, { error: { code: "UNAUTHENTICATED" } }),
    );

    const first = renderAdmin();
    await screen.findByRole("heading", { name: "Sign in to your dashboard" });
    await reachCodeStep(user);
    first.unmount();

    // What a phone does on the way back from the authenticator app.
    renderAdmin();
    await screen.findByRole("heading", { name: "Enter your code" });

    const stored = sessionStorage.getItem("admin-sign-in") ?? "";
    expect(stored).not.toContain("owner@example.com");
    expect(stored).not.toContain("a-very-long-password");
    // A timestamp and nothing else.
    const parsed = JSON.parse(stored) as Record<string, unknown>;
    expect(Object.keys(parsed)).toEqual(["startedAt"]);
    expect(typeof parsed["startedAt"]).toBe("number");
  });

  it("forgets the code step once it is five minutes old", async () => {
    sessionStorage.setItem(
      "admin-sign-in",
      JSON.stringify({ startedAt: Date.now() - 6 * 60 * 1000 }),
    );
    serve(() => json(401, { error: { code: "UNAUTHENTICATED" } }));

    renderAdmin();

    await screen.findByRole("heading", { name: "Sign in to your dashboard" });
    expect(sessionStorage.getItem("admin-sign-in")).toBeNull();
  });

  it("goes back to the password step and drops the challenge", async () => {
    const user = userEvent.setup();
    serve((url) =>
      url.endsWith("/auth/login")
        ? json(200, { step: "code" })
        : json(401, { error: { code: "UNAUTHENTICATED" } }),
    );

    renderAdmin();
    await screen.findByRole("heading", { name: "Sign in to your dashboard" });
    await reachCodeStep(user);

    await user.click(screen.getByRole("button", { name: "← Back" }));

    await screen.findByRole("heading", { name: "Sign in to your dashboard" });
    expect(sessionStorage.getItem("admin-sign-in")).toBeNull();
  });
});

/* -- a failure that is not the fields' fault ------------------------------- */

describe("when the trouble is not what was typed", () => {
  /**
   * A red email box says "this address is wrong". When the server is down,
   * or the request never left, nothing is known about the address at all —
   * and marking it invalid sends the owner off to check something that is
   * very probably fine, while the actual problem is somewhere else entirely.
   * The banner says what happened; the fields stay as they are.
   */
  async function failWith(response: () => Response | Promise<Response>): Promise<void> {
    const user = userEvent.setup();
    serve((url) => {
      if (url.endsWith("/auth/login")) return response();
      return json(401, { error: { code: "UNAUTHENTICATED" } });
    });

    renderAdmin();
    await screen.findByRole("heading", { name: "Sign in to your dashboard" });

    await user.type(screen.getByLabelText("Email"), "owner@example.com");
    await user.type(screen.getByLabelText("Password"), "a-very-long-password");
    await user.click(screen.getByRole("button", { name: "Continue" }));
  }

  it("leaves both fields alone when the server fails", async () => {
    await failWith(() => json(500, { error: { code: "INTERNAL", message: "boom" } }));

    // A 500 reads as "could not reach it", which is what it is from here.
    await screen.findByText(/can't reach the server/i);
    expect(screen.getByLabelText("Email")).not.toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("Password")).not.toHaveAttribute("aria-invalid", "true");
  });

  it("leaves both fields alone when the request never leaves", async () => {
    await failWith(() => Promise.reject(new TypeError("Failed to fetch")));

    await screen.findByText(/can't reach the server/i);
    expect(screen.getByLabelText("Email")).not.toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("Password")).not.toHaveAttribute("aria-invalid", "true");
  });

  it("still marks both when the password really was refused", async () => {
    await failWith(() => refused());

    await screen.findByText(/check your email and password/i);
    expect(screen.getByLabelText("Email")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("Password")).toHaveAttribute("aria-invalid", "true");
  });
});
