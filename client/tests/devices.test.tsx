import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "../src/features/auth/AuthProvider";
import { ThemeProvider } from "../src/features/theme/ThemeProvider";
import { EN_LOCALE, WithLanguage } from "./helpers/i18n";
import { resetRefreshState } from "../src/lib/api";
import { longDate } from "../src/lib/relative-time";
import { DeviceLimitPage } from "../src/pages/DeviceLimitPage";
import { SignInPage } from "../src/pages/SignInPage";
import { SignUpPage } from "../src/pages/SignUpPage";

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

const USER = {
  id: "u1",
  name: null,
  email: "nadia@example.com",
  avatarUrl: null,
  role: "STUDENT",
  emailVerified: true,
  isEnrolled: false,
};

const TWO_HOURS_AGO = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
const YESTERDAY = new Date(Date.now() - 26 * 60 * 60 * 1000).toISOString();

const DEVICES = [
  { id: "s-laptop", label: "Chrome on Windows", lastSeenAt: TWO_HOURS_AGO },
  { id: "s-phone", label: "Safari on iPhone", lastSeenAt: YESTERDAY },
];

let calls: string[] = [];
let bodies: Record<string, unknown>[] = [];

function mockApi(
  responder: Responder,
  { signedIn = false, whatsapp = "+201234567890" }: { signedIn?: boolean; whatsapp?: string | null } = {},
) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
      const url = urlOf(input);
      calls.push(`${init.method ?? "GET"} ${url}`);
      if (typeof init.body === "string") bodies.push(JSON.parse(init.body) as Record<string, unknown>);

      if (url.endsWith("/auth/me") || url.endsWith("/auth/refresh")) {
        return signedIn ? json(200, USER) : fail(401, "UNAUTHENTICATED");
      }
      // The WhatsApp number in the cooldown banner comes from Settings, and
      // the device page asks for it like every other page does.
      if (url.includes("/site")) {
        return json(200, { home: {}, settings: { whatsappNumber: whatsapp } });
      }
      return responder(url, init);
    }),
  );
}

/** The real router, so navigation and router state are the real thing. */
/**
 * These tests were written before the site had languages in its addresses.
 * Rather than rewrite every call, the helper puts the language on: a test
 * that asks for "/login" means the English sign-in page, which is now
 * "/en/login". A route that already names a language is left alone.
 */
function at(route: string): string {
  return route.startsWith("/en") || route.startsWith("/ar") ? route : `/en${route === "/" ? "" : route}`;
}

function renderApp(route: string, state?: unknown) {
  const [pathname = "/", search = ""] = at(route).split("?");
  return render(
    <MemoryRouter
      initialEntries={[
        { pathname, ...(search ? { search: `?${search}` } : {}), ...(state ? { state } : {}) },
      ]}
    >
      <ThemeProvider>
        <WithLanguage>
          <AuthProvider>
          <Routes>
            <Route path="/en/login" element={<SignInPage />} />
            <Route path="/en/register" element={<SignUpPage />} />
            <Route path="/en/devices" element={<DeviceLimitPage />} />
            <Route path="/en" element={<p>the site</p>} />
            <Route path="/en/join" element={<p>the join page</p>} />
            <Route path="/en/learn" element={<p>the lessons</p>} />
          </Routes>
        </AuthProvider>
        </WithLanguage>
      </ThemeProvider>
    </MemoryRouter>,
  );
}

async function signInWith(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText("Email"), "nadia@example.com");
  await user.type(screen.getByLabelText("Password"), "correct horse battery staple");
  await user.click(screen.getByRole("button", { name: "Sign in" }));
}

const limitState = () => ({ devices: DEVICES, next: "/" });

beforeEach(() => {
  calls = [];
  bodies = [];
  resetRefreshState();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("getting to the device page", () => {
  it("sends a refused sign-in there with the devices it was given", async () => {
    mockApi(() => fail(409, "DEVICE_LIMIT", { devices: DEVICES }));
    const user = userEvent.setup();
    renderApp("/login");

    await signInWith(user);

    expect(await screen.findByText("You’re signed in on two devices")).toBeInTheDocument();
    expect(screen.getByText("Chrome on Windows")).toBeInTheDocument();
    expect(screen.getByText("Safari on iPhone")).toBeInTheDocument();
    // The server's own wording never reaches the screen.
    expect(screen.queryByText(/server wording/)).not.toBeInTheDocument();
  });

  it("sends a refused sign-up there too", async () => {
    mockApi(() => fail(409, "DEVICE_LIMIT", { devices: DEVICES }));
    const user = userEvent.setup();
    renderApp("/register");

    await user.type(screen.getByLabelText("Email"), "nadia@example.com");
    await user.type(screen.getByLabelText("Password"), "correct horse battery staple");
    await user.click(screen.getByRole("button", { name: "Create account" }));

    expect(await screen.findByText("You’re signed in on two devices")).toBeInTheDocument();
  });

  it("carries a safe next through, and drops an unsafe one", async () => {
    mockApi((url) =>
      url.endsWith("/auth/devices/resolve")
        ? json(200, USER)
        : fail(409, "DEVICE_LIMIT", { devices: DEVICES }),
    );
    const user = userEvent.setup();
    /* Somewhere the fallback would not also land, so this really does test
       that the `next` was carried through: the fallback is the join page,
       and a safe `next` has to beat it. */
    renderApp("/login?next=%2Flearn");

    await signInWith(user);
    await screen.findByText("You’re signed in on two devices");

    await user.click(screen.getByRole("button", { name: "Sign out Chrome on Windows" }));
    await user.click(screen.getByRole("button", { name: "Sign out and continue" }));

    expect(await screen.findByText("the lessons")).toBeInTheDocument();
  });

  it("refuses to follow an unsafe next after resolving", async () => {
    mockApi((url) =>
      url.endsWith("/auth/devices/resolve")
        ? json(200, USER)
        : fail(409, "DEVICE_LIMIT", { devices: DEVICES }),
    );
    const user = userEvent.setup();
    renderApp("/login?next=https%3A%2F%2Felsewhere.example");

    await signInWith(user);
    await screen.findByText("You’re signed in on two devices");

    await user.click(screen.getByRole("button", { name: "Sign out Safari on iPhone" }));
    await user.click(screen.getByRole("button", { name: "Sign out and continue" }));

    /* The unsafe `next` is still refused — nothing goes to elsewhere.example.
       What has changed is the fallback: the device screen hands over to the
       same `afterSignIn` the sign-in form uses, so a signed-in account with
       nothing bought lands on the join page. */
    expect(await screen.findByText("the join page")).toBeInTheDocument();
  });

  it("sends a direct visit back to sign in", async () => {
    mockApi(() => json(200, []));
    renderApp("/devices");

    expect(await screen.findByRole("button", { name: "Sign in" })).toBeInTheDocument();
    expect(screen.queryByText("You’re signed in on two devices")).not.toBeInTheDocument();
    // Nothing was asked of the server on the way past.
    expect(calls.filter((call) => call.includes("/auth/devices"))).toEqual([]);
  });

  it("sends a visit with a half-built state back to sign in", async () => {
    mockApi(() => json(200, []));
    renderApp("/devices", { devices: [], next: "/" });

    expect(await screen.findByRole("button", { name: "Sign in" })).toBeInTheDocument();
  });
});

describe("the device page", () => {
  it("enables the button only once a device is chosen", async () => {
    mockApi(() => json(200, USER));
    const user = userEvent.setup();
    renderApp("/devices", limitState());

    const button = screen.getByRole("button", { name: "Sign out and continue" });
    expect(button).toBeDisabled();

    const pick = screen.getByRole("button", { name: "Sign out Chrome on Windows" });
    await user.click(pick);

    expect(button).toBeEnabled();
    expect(pick).toHaveAttribute("aria-pressed", "true");
    expect(pick).toHaveTextContent("Selected");

    // Pressing the same one again puts it back.
    await user.click(pick);
    expect(button).toBeDisabled();
    expect(pick).toHaveTextContent("Sign out");
  });

  it("only ever has one device chosen", async () => {
    mockApi(() => json(200, USER));
    const user = userEvent.setup();
    renderApp("/devices", limitState());

    await user.click(screen.getByRole("button", { name: "Sign out Chrome on Windows" }));
    await user.click(screen.getByRole("button", { name: "Sign out Safari on iPhone" }));

    expect(screen.getByRole("button", { name: "Sign out Chrome on Windows" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    expect(screen.getByRole("button", { name: "Sign out Safari on iPhone" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("shows when each device was last used, and the seven-day note", () => {
    mockApi(() => json(200, USER));
    renderApp("/devices", limitState());

    expect(screen.getByText("Last active 2 hours ago")).toBeInTheDocument();
    expect(screen.getByText("Last active yesterday")).toBeInTheDocument();
    expect(
      screen.getByText(/You can remove a device once every 7 days/),
    ).toBeInTheDocument();
  });

  it("sends the chosen session id and signs in", async () => {
    mockApi((url) => (url.endsWith("/auth/devices/resolve") ? json(200, USER) : json(200, [])));
    const user = userEvent.setup();
    renderApp("/devices", limitState());

    await user.click(screen.getByRole("button", { name: "Sign out Safari on iPhone" }));
    await user.click(screen.getByRole("button", { name: "Sign out and continue" }));

    await waitFor(() => expect(screen.getByText("the join page")).toBeInTheDocument());
    expect(bodies).toContainEqual({ sessionId: "s-phone" });
    expect(calls).toContain("POST /api/auth/devices/resolve");
  });

  it("explains a cooldown with the date it lifts", async () => {
    const retryAt = new Date("2027-01-04T10:00:00Z");
    mockApi(() => fail(429, "DEVICE_COOLDOWN", { retryAt: retryAt.toISOString() }));
    const user = userEvent.setup();
    renderApp("/devices", limitState());

    await user.click(screen.getByRole("button", { name: "Sign out Chrome on Windows" }));
    await user.click(screen.getByRole("button", { name: "Sign out and continue" }));

    const alert = await screen.findByRole("alert");
    // Formatted by the browser, so the test asks for the same formatting
    // rather than pinning one locale's wording.
    expect(alert).toHaveTextContent(`You can change devices again on ${longDate(retryAt, EN_LOCALE)}.`);
    expect(alert).not.toHaveTextContent("server wording");
    // Still on the page, so they can read it.
    expect(screen.getByText("You’re signed in on two devices")).toBeInTheDocument();
  });

  /**
   * The one refusal with a way out worth offering.
   *
   * Running out of device changes means being locked out of a course that
   * was paid for, with nothing on the page that helps and nothing the
   * student can do but wait. It used to say "message us on WhatsApp" as
   * plain text, which is a dead end with a suggestion in it.
   */
  it("puts a real WhatsApp link in the cooldown banner", async () => {
    mockApi(() => fail(429, "DEVICE_COOLDOWN", { retryAt: new Date().toISOString() }));
    const user = userEvent.setup();
    renderApp("/devices", limitState());

    await user.click(screen.getByRole("button", { name: "Sign out Chrome on Windows" }));
    await user.click(screen.getByRole("button", { name: "Sign out and continue" }));

    const alert = await screen.findByRole("alert");
    const link = await within(alert).findByRole("link", { name: "Message us on WhatsApp" });
    expect(link).toHaveAttribute("href", expect.stringContaining("201234567890"));
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", expect.stringContaining("noopener"));
  });

  /** No number saved in Settings: no link, and no broken one either. */
  it("offers no WhatsApp link when the owner has given no number", async () => {
    mockApi(() => fail(429, "DEVICE_COOLDOWN", { retryAt: new Date().toISOString() }), {
      whatsapp: null,
    });
    const user = userEvent.setup();
    renderApp("/devices", limitState());

    await user.click(screen.getByRole("button", { name: "Sign out Chrome on Windows" }));
    await user.click(screen.getByRole("button", { name: "Sign out and continue" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("You can change devices again");
    expect(within(alert).queryByRole("link")).not.toBeInTheDocument();
  });

  /**
   * The device the server thinks is this browser, left behind.
   *
   * A cleared cookie makes the same browser look like a new device, which is
   * the commonest way to meet this screen — so the page says which of the
   * two is probably the person reading it, rather than asking him to guess.
   */
  it("says which device is probably this browser", async () => {
    mockApi(() => json(200, []));
    renderApp("/devices", {
      devices: [
        { ...DEVICES[0]!, suggested: false },
        { ...DEVICES[1]!, suggested: true },
      ],
      next: "/en/learn",
    });

    const rows = await screen.findAllByText(/Probably this browser/);
    expect(rows).toHaveLength(1);
    // Beside the one the server marked, and not the other.
    expect(rows[0]?.closest("li")).toHaveTextContent(DEVICES[1]!.label);
  });

  it("sends an expired challenge back to sign in, and says why", async () => {
    mockApi(() => fail(401, "CHALLENGE_EXPIRED"));
    const user = userEvent.setup();
    renderApp("/devices", limitState());

    await user.click(screen.getByRole("button", { name: "Sign out Chrome on Windows" }));
    await user.click(screen.getByRole("button", { name: "Sign out and continue" }));

    expect(await screen.findByRole("button", { name: "Sign in" })).toBeInTheDocument();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "That took too long. Please sign in again.",
    );
  });

  it("shows the usual message for a rate limit", async () => {
    mockApi(() => fail(429, "RATE_LIMITED"));
    const user = userEvent.setup();
    renderApp("/devices", limitState());

    await user.click(screen.getByRole("button", { name: "Sign out Chrome on Windows" }));
    await user.click(screen.getByRole("button", { name: "Sign out and continue" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Too many attempts. Try again in a few minutes.",
    );
  });

  it("shows the usual message when the request cannot be sent", async () => {
    vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new TypeError("offline"))));
    const user = userEvent.setup();
    renderApp("/devices", limitState());

    await user.click(screen.getByRole("button", { name: "Sign out Chrome on Windows" }));
    await user.click(screen.getByRole("button", { name: "Sign out and continue" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Something went wrong. Please try again.",
    );
  });

  it("leaves Cancel pointing back at sign-in", () => {
    mockApi(() => json(200, USER));
    renderApp("/devices", limitState());

    expect(screen.getByRole("link", { name: "Cancel" })).toHaveAttribute("href", "/en/login");
  });
});

/*
 * The list moved with the account page's removal.
 *
 * It was a section of that page; it is now the signed-in half of the device
 * screen, at the same address the third-device stop uses. Nothing about the
 * list itself changed, which is why these are the same tests with one line
 * different — `renderApp("/devices")` with a session, rather than
 * `renderApp("/account")`.
 */
describe("the signed-in device list", () => {
  const LIST = [
    { id: "s-laptop", label: "Chrome on Windows", lastSeenAt: TWO_HOURS_AGO, createdAt: TWO_HOURS_AGO, current: true },
    { id: "s-phone", label: "Safari on iPhone", lastSeenAt: YESTERDAY, createdAt: YESTERDAY, current: false },
  ];

  it("marks the current device and offers to sign the other out", async () => {
    mockApi(() => json(200, LIST), { signedIn: true });
    renderApp("/devices");

    expect(await screen.findByText("Chrome on Windows")).toBeInTheDocument();
    expect(screen.getByText("This device")).toBeInTheDocument();
    expect(screen.getByText("Last active yesterday")).toBeInTheDocument();

    // Only the other one can be signed out from here.
    const pills = screen.getAllByRole("button", { name: /^Sign out / });
    expect(pills).toHaveLength(1);
    expect(pills[0]).toHaveAccessibleName("Sign out Safari on iPhone");
  });

  it("signs a device out and reloads the list", async () => {
    let listed = LIST;
    mockApi((url, init) => {
      if (url.endsWith("/auth/devices") && init.method === "GET") return json(200, listed);
      if (init.method === "DELETE") {
        listed = LIST.filter((device) => device.current);
        return new Response(null, { status: 204 });
      }
      return json(200, []);
    }, { signedIn: true });

    const user = userEvent.setup();
    renderApp("/devices");

    await user.click(await screen.findByRole("button", { name: "Sign out Safari on iPhone" }));

    await waitFor(() => expect(screen.queryByText("Safari on iPhone")).not.toBeInTheDocument());
    expect(calls).toContain("DELETE /api/auth/devices/s-phone");
    // Re-read rather than edited in place.
    expect(calls.filter((call) => call === "GET /api/auth/devices")).toHaveLength(2);
  });

  it("explains a cooldown here too", async () => {
    mockApi((_url, init) => {
      if (init.method === "DELETE") {
        return fail(429, "DEVICE_COOLDOWN", { retryAt: "2027-01-04T10:00:00Z" });
      }
      return json(200, LIST);
    }, { signedIn: true });

    const user = userEvent.setup();
    renderApp("/devices");

    await user.click(await screen.findByRole("button", { name: "Sign out Safari on iPhone" }));

    const alerts = await screen.findAllByRole("alert");
    const banner = alerts.find((node) => node.textContent?.includes("change devices"));
    expect(banner).toHaveTextContent(
      `You can change devices again on ${longDate(new Date("2027-01-04T10:00:00Z"), EN_LOCALE)}.`,
    );
    // The device is still listed, because nothing was removed.
    expect(screen.getByText("Safari on iPhone")).toBeInTheDocument();
  });

  it("says so when the list cannot be loaded", async () => {
    mockApi(() => fail(500, "INTERNAL"), { signedIn: true });
    renderApp("/devices");

    const alerts = await screen.findAllByRole("alert");
    expect(alerts.some((node) => node.textContent?.includes("Something went wrong"))).toBe(true);
  });

  it("points at the sign-out button instead of letting you remove yourself", async () => {
    mockApi((_url, init) => {
      if (init.method === "DELETE") return fail(400, "USE_LOGOUT");
      return json(200, [{ ...LIST[1], current: false }, { ...LIST[0], current: false }]);
    }, { signedIn: true });

    const user = userEvent.setup();
    renderApp("/devices");

    await user.click(await screen.findByRole("button", { name: "Sign out Chrome on Windows" }));

    const alerts = await screen.findAllByRole("alert");
    const banner = alerts.find((node) => node.textContent?.includes("sign-out button"));
    expect(banner).toBeTruthy();
    expect(within(banner as HTMLElement).queryByText(/server wording/)).toBeNull();
  });
});
