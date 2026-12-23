import { StrictMode } from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetAdminRefreshState } from "../src/features/admin/admin.api";
import { ThemeProvider } from "../src/features/theme/ThemeProvider";
import { AdminApp } from "../src/pages/admin/AdminApp";

const urlOf = (input: RequestInfo | URL): string =>
  typeof input === "string" ? input : input instanceof URL ? input.href : input.url;

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const TOKEN = "setup-token-abc";
const LINK = `/admin/setup?token=${TOKEN}`;
const STORAGE_KEY = "admin-setup";

const CODES = [
  "7kq4-m2xd",
  "p9va-3rtn",
  "c8hw-lz6e",
  "m3yf-qk9b",
  "t6nr-8jup",
  "w2gd-v5xc",
  "h9ls-4mea",
  "b5tk-r7qy",
  "n4pc-2hwz",
  "f8xj-6dlv",
];

/** A distinct secret per call, so a second /totp/start cannot go unnoticed. */
function enrolment(nth: number) {
  return {
    otpauthUrl: `otpauth://totp/Mohamed%20Fayed:owner@example.com?secret=SECRET${String(nth)}`,
    qrDataUrl: "data:image/png;base64,iVBORw0KGgo=",
    secret: `JBSWY3DPEHPK3PX${String(nth)}`,
  };
}

type Handler = (url: string, init: RequestInit) => Response | Promise<Response>;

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

/**
 * The setup endpoints as the server behaves: the password is not set until it
 * is set, `/totp/start` mints a new secret every time it is called, and the
 * token is spent by a confirmed code.
 */
function serveSetup(options: { passwordSet?: boolean } = {}) {
  let passwordSet = options.passwordSet ?? false;
  let starts = 0;

  const seen = serve((url) => {
    if (url.endsWith("/setup/check")) {
      return json(200, { ok: true, email: "owner@example.com", passwordSet });
    }

    if (url.endsWith("/setup/password")) {
      passwordSet = true;
      return json(200, { ok: true });
    }

    if (url.endsWith("/setup/totp/start")) {
      starts += 1;
      return json(200, enrolment(starts));
    }

    if (url.endsWith("/setup/totp/confirm")) {
      return json(200, { ok: true, recoveryCodes: CODES });
    }

    return json(401, { error: { code: "UNAUTHENTICATED" } });
  });

  return { ...seen, starts: () => starts };
}

let path = "";

function Here() {
  path = useLocation().pathname;
  return null;
}

function renderSetup(entry = LINK, { strict = false } = {}) {
  const tree = (
    <MemoryRouter initialEntries={[entry]}>
      <ThemeProvider>
        <Here />
        <Routes>
          <Route path="/admin/*" element={<AdminApp />} />
        </Routes>
      </ThemeProvider>
    </MemoryRouter>
  );

  return render(strict ? <StrictMode>{tree}</StrictMode> : tree);
}

async function fillPassword(user: ReturnType<typeof userEvent.setup>, value: string) {
  await user.type(screen.getByLabelText("Password"), value);
  await user.type(screen.getByLabelText("Confirm password"), value);
}

const GOOD_PASSWORD = "quiet-harbour-73-lantern";

/** The key on screen, with the grouping spaces taken back out. */
const shownKey = (): string =>
  (document.querySelector("code")?.textContent ?? "").replaceAll(/\s+/g, "");

beforeEach(() => {
  resetAdminRefreshState();
  sessionStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
  sessionStorage.clear();
  delete (URL as Partial<typeof URL>).createObjectURL;
  delete (URL as Partial<typeof URL>).revokeObjectURL;
});

describe("the owner's setup link", () => {
  it("takes the token out of the address before anything else uses it", async () => {
    serveSetup();
    renderSetup();

    await screen.findByRole("heading", { name: "Choose a password" });
    expect(path).toBe("/admin/setup");
  });

  it("asks for a new link when there is no token at all", async () => {
    serveSetup();
    renderSetup("/admin/setup");

    await screen.findByRole("heading", { name: "This link has expired" });
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/admin/login");
  });

  it("asks for a new link when the token is spent", async () => {
    serve(() => json(400, { error: { code: "TOKEN_INVALID", message: "No." } }));
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ token: TOKEN }));

    renderSetup();

    await screen.findByRole("heading", { name: "This link has expired" });
    // Nothing worth keeping is left behind for the next tab.
    expect(sessionStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it("opens at the authenticator when the password is already set", async () => {
    serveSetup({ passwordSet: true });
    renderSetup();

    await screen.findByRole("heading", { name: "Connect your authenticator app" });
    expect(screen.getByText("Step 2 of 3")).toBeInTheDocument();
  });

  /* -- step 1 ------------------------------------------------------------- */

  it("holds Continue until the password is long enough, impersonal and repeated", async () => {
    const user = userEvent.setup();
    serveSetup();
    renderSetup();

    await screen.findByRole("heading", { name: "Choose a password" });
    const button = screen.getByRole("button", { name: "Continue" });
    expect(button).toBeDisabled();

    await user.type(screen.getByLabelText("Password"), "too-short-1");
    expect(button).toBeDisabled();

    await user.clear(screen.getByLabelText("Password"));
    // Long enough, and the owner's own address.
    await user.type(screen.getByLabelText("Password"), "owner@example.com-x");
    expect(button).toBeDisabled();

    await user.clear(screen.getByLabelText("Password"));
    await user.type(screen.getByLabelText("Password"), GOOD_PASSWORD);
    // Still not repeated.
    expect(button).toBeDisabled();

    await user.type(screen.getByLabelText("Confirm password"), GOOD_PASSWORD);
    expect(button).toBeEnabled();
  });

  it("refuses the owner's name as a password", async () => {
    const user = userEvent.setup();
    serveSetup();
    renderSetup();

    await screen.findByRole("heading", { name: "Choose a password" });
    await user.type(screen.getByLabelText("Password"), "mohamed-fayed-2026");

    expect(screen.getByText("Not your email or name").closest("li")).toHaveTextContent("Not met:");
    expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled();
  });

  it("says so as soon as the second password can no longer match", async () => {
    const user = userEvent.setup();
    serveSetup();
    renderSetup();

    await screen.findByRole("heading", { name: "Choose a password" });
    await user.type(screen.getByLabelText("Password"), GOOD_PASSWORD);
    await user.type(screen.getByLabelText("Confirm password"), "quiet-harbX");

    expect(screen.getByText("Both passwords must match.")).toBeInTheDocument();
  });

  it("moves to the authenticator once the password is saved", async () => {
    const user = userEvent.setup();
    const { bodies, paths } = serveSetup();
    renderSetup();

    await screen.findByRole("heading", { name: "Choose a password" });
    await fillPassword(user, GOOD_PASSWORD);
    await user.click(screen.getByRole("button", { name: "Continue" }));

    await screen.findByRole("heading", { name: "Connect your authenticator app" });
    expect(bodies[paths.indexOf("/api/admin/setup/password")]).toEqual({
      token: TOKEN,
      password: GOOD_PASSWORD,
    });
  });

  /* -- step 2 ------------------------------------------------------------- */

  it("shows the key, the QR and a link straight into the app", async () => {
    serveSetup({ passwordSet: true });
    renderSetup();

    await screen.findByRole("heading", { name: "Connect your authenticator app" });

    expect(shownKey()).toBe("JBSWY3DPEHPK3PX1");
    expect(screen.getByAltText("QR code for your authenticator app")).toHaveAttribute(
      "src",
      "data:image/png;base64,iVBORw0KGgo=",
    );
    expect(screen.getByRole("link", { name: "Open authenticator app" })).toHaveAttribute(
      "href",
      expect.stringContaining("otpauth://totp/"),
    );
  });

  /**
   * StrictMode runs every effect twice in development. A second
   * `/setup/totp/start` would mint a second secret, and the QR code already
   * sitting in the owner's app would be for the one the server just replaced.
   */
  it("asks for a secret exactly once under StrictMode", async () => {
    const served = serveSetup({ passwordSet: true });
    renderSetup(LINK, { strict: true });

    await screen.findByRole("heading", { name: "Connect your authenticator app" });
    await waitFor(() => expect(served.starts()).toBe(1));

    expect(shownKey()).toBe("JBSWY3DPEHPK3PX1");
  });

  /**
   * The owner leaves for the authenticator app and the phone reloads this
   * page on the way back. The secret they just scanned has to be the one the
   * server is still checking against.
   */
  it("keeps the same secret across a reload", async () => {
    const served = serveSetup({ passwordSet: true });

    const first = renderSetup();
    await screen.findByRole("heading", { name: "Connect your authenticator app" });
    expect(shownKey()).toBe("JBSWY3DPEHPK3PX1");
    first.unmount();

    // Back from the app: no token in the address this time, only what the
    // tab kept.
    renderSetup("/admin/setup");

    await screen.findByRole("heading", { name: "Connect your authenticator app" });
    expect(shownKey()).toBe("JBSWY3DPEHPK3PX1");
    expect(served.starts()).toBe(1);
  });

  it("holds Verify until six digits are in", async () => {
    const user = userEvent.setup();
    serveSetup({ passwordSet: true });
    renderSetup();

    await screen.findByRole("heading", { name: "Connect your authenticator app" });
    const button = screen.getByRole("button", { name: "Verify and continue" });
    expect(button).toBeDisabled();

    await user.type(screen.getByLabelText("6-digit code from the app"), "12345");
    expect(button).toBeDisabled();
  });

  it("keeps the link alive when the code is wrong", async () => {
    const user = userEvent.setup();
    serve((url) => {
      if (url.endsWith("/setup/check")) {
        return json(200, { ok: true, email: "owner@example.com", passwordSet: true });
      }
      if (url.endsWith("/setup/totp/start")) return json(200, enrolment(1));
      return json(401, { error: { code: "INVALID_CODE", message: "No." } });
    });

    renderSetup();
    await screen.findByRole("heading", { name: "Connect your authenticator app" });

    await user.type(screen.getByLabelText("6-digit code from the app"), "000000");

    await screen.findByText("That code didn’t match. Try the current one.");
    // Still here, still able to try again: a mistyped code costs one more
    // attempt, not a new link.
    expect(screen.getByRole("heading", { name: "Connect your authenticator app" })).toBeVisible();
    expect(screen.getByLabelText("6-digit code from the app")).toHaveValue("");
  });

  /**
   * The silent swap. The pending secret expires, the page quietly mints
   * another, and the owner carries on typing from an entry in their app that
   * no longer corresponds to anything. Nothing on screen has changed, so
   * every code is refused for a reason they cannot see.
   */
  it("says the QR code expired, and what to do about the old entry", async () => {
    const user = userEvent.setup();
    let starts = 0;

    serve((url) => {
      if (url.endsWith("/setup/check")) {
        return json(200, { ok: true, email: "owner@example.com", passwordSet: true });
      }
      if (url.endsWith("/setup/totp/start")) {
        starts += 1;
        return json(200, enrolment(starts));
      }
      return json(409, { error: { code: "NO_PENDING_TOTP", message: "Gone." } });
    });

    renderSetup();
    await screen.findByRole("heading", { name: "Connect your authenticator app" });
    const first = shownKey();

    await user.type(screen.getByLabelText("6-digit code from the app"), "000000");

    // A new secret, and the page says so rather than letting the owner find
    // out six refused codes later.
    await screen.findByText(/This QR code expired/);
    await waitFor(() => expect(shownKey()).not.toBe(first));
    expect(starts).toBe(2);

    const notice = screen.getByText(/This QR code expired/);
    expect(notice.textContent).toMatch(/Delete the old entry/);
    // Announced, not merely present: the QR looks the same, so a screen
    // reader gets no hint from the picture changing.
    expect(notice.closest("[role='status']")).not.toBeNull();
  });

  /* -- the password rules ------------------------------------------------- */

  /**
   * The checklist is a tick and a colour, which is nothing at all without
   * sight. The state has to be in the text, and it has to be announced while
   * the password is being typed — which is the only time the rules matter.
   */
  it("says in words whether each password rule is met", async () => {
    const user = userEvent.setup();
    serveSetup();

    renderSetup();
    await screen.findByRole("heading", { name: "Choose a password" });

    const rules = screen.getByRole("list", { name: "Password rules" });
    expect(rules).toHaveAttribute("aria-live", "polite");
    expect(rules.textContent).toContain("Not met: At least 12 characters");

    await user.type(screen.getByLabelText("Password"), GOOD_PASSWORD);

    await waitFor(() =>
      expect(rules.textContent).toContain("Met: At least 12 characters"),
    );
    expect(rules.textContent).toContain("Met: Not your email or name");
  });

  it("ties the rules to the password field, so they are read with it", async () => {
    serveSetup();

    renderSetup();
    await screen.findByRole("heading", { name: "Choose a password" });

    const field = screen.getByLabelText("Password");
    const described = field.getAttribute("aria-describedby") ?? "";
    expect(described.split(" ")).toContain("setup-password-rules");
  });

  it("marks a rule unmet again when the password stops meeting it", async () => {
    const user = userEvent.setup();
    serveSetup();

    renderSetup();
    await screen.findByRole("heading", { name: "Choose a password" });

    const field = screen.getByLabelText("Password");
    await user.type(field, GOOD_PASSWORD);
    const rules = screen.getByRole("list", { name: "Password rules" });
    await waitFor(() => expect(rules.textContent).toContain("Met: At least 12 characters"));

    await user.clear(field);
    // Short, and the local part of the address: both rules go back to unmet.
    await user.type(field, "owner");

    await waitFor(() =>
      expect(rules.textContent).toContain("Not met: Not your email or name"),
    );
    expect(rules.textContent).toContain("Not met: At least 12 characters");
  });

  /* -- step 3 ------------------------------------------------------------- */

  async function reachCodes(user: ReturnType<typeof userEvent.setup>) {
    await screen.findByRole("heading", { name: "Connect your authenticator app" });
    await user.type(screen.getByLabelText("6-digit code from the app"), "481902");
    await screen.findByRole("heading", { name: "Save your recovery codes" });
  }

  it("shows the ten codes and forgets the link", async () => {
    const user = userEvent.setup();
    serveSetup({ passwordSet: true });
    renderSetup();
    await reachCodes(user);

    for (const code of CODES) {
      expect(screen.getByText(code.toUpperCase())).toBeInTheDocument();
    }

    // The link is spent, and the codes are never written down by this page.
    expect(sessionStorage.getItem(STORAGE_KEY)).toBeNull();
    expect(JSON.stringify(sessionStorage)).not.toContain("7kq4");
  });

  it("holds Finish setup until the box is ticked", async () => {
    const user = userEvent.setup();
    serveSetup({ passwordSet: true });
    renderSetup();
    await reachCodes(user);

    const finish = screen.getByRole("button", { name: "Finish setup" });
    expect(finish).toBeDisabled();

    await user.click(screen.getByRole("checkbox"));
    expect(finish).toBeEnabled();
  });

  it("copies all ten codes", async () => {
    const user = userEvent.setup();
    const writeText = vi.fn((text: string) => Promise.resolve(text).then(() => undefined));
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });

    serveSetup({ passwordSet: true });
    renderSetup();
    await reachCodes(user);

    await user.click(screen.getByRole("button", { name: "Copy all" }));

    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    const copied = writeText.mock.calls[0]?.[0] ?? "";
    expect(copied.split("\n")).toHaveLength(10);
    expect(copied).toContain("7KQ4-M2XD");
  });

  it("really saves a file, with every code in it", async () => {
    const user = userEvent.setup();

    // jsdom implements neither, so they are added for the test and taken
    // off again afterwards. Spreading `URL` to stub it would lose its
    // constructor, which `new URL()` elsewhere in the suite still needs.
    let saved = "";
    URL.createObjectURL = (blob: Blob) => {
      void blob.text().then((text) => {
        saved = text;
      });
      return "blob:codes";
    };
    URL.revokeObjectURL = () => undefined;

    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);

    serveSetup({ passwordSet: true });
    renderSetup();
    await reachCodes(user);

    await user.click(screen.getByRole("button", { name: "Download .txt" }));

    expect(click).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(saved).toContain("7KQ4-M2XD"));
    for (const code of CODES) expect(saved).toContain(code.toUpperCase());
  });

  it("sends the owner to sign in, which is the first real test of the app", async () => {
    const user = userEvent.setup();
    serveSetup({ passwordSet: true });
    renderSetup();
    await reachCodes(user);

    await user.click(screen.getByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: "Finish setup" }));

    await waitFor(() => expect(path).toBe("/admin/login"));
  });
});
