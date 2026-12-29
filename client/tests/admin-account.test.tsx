import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetAdminRefreshState } from "../src/features/admin/admin.api";
import { ThemeProvider } from "../src/features/theme/ThemeProvider";
import { AdminApp } from "../src/pages/admin/AdminApp";
import { resetRefreshState } from "../src/lib/api";
import { localeOf } from "../src/i18n/lang";

/**
 * The owner's Account page: four dialogs, a device list, and what the server
 * can say back to any of them.
 *
 * Every one of these actions spends one of five tries before the account
 * locks, so how a refusal is shown matters as much as that it is shown: a
 * code is cleared because it has been used, a password is marked because it
 * has not.
 */

const urlOf = (input: RequestInfo | URL): string =>
  typeof input === "string" ? input : input instanceof URL ? input.href : input.url;

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const OWNER = {
  name: "Mohamed Fayed",
  email: "owner@example.com",
  passwordChangedAt: "2026-12-20T10:00:00.000Z",
  totpEnabledAt: "2026-12-20T10:05:00.000Z",
  recoveryCodesLeft: 10,
};

const THIS_DEVICE = {
  id: "s1",
  device: "Chrome on macOS",
  createdAt: "2026-12-21T09:00:00.000Z",
  lastSeenAt: new Date().toISOString(),
  isCurrent: true,
};

const OTHER_DEVICE = {
  id: "s2",
  device: "Safari on iPhone",
  createdAt: "2026-12-19T08:00:00.000Z",
  lastSeenAt: "2026-12-22T08:00:00.000Z",
  isCurrent: false,
};

const CODES = [
  "td3t-2udx",
  "8q5t-hqqn",
  "kqym-5stc",
  "rfjj-z4hd",
  "rmpc-prum",
  "6wsx-6veh",
  "5qs6-2yee",
  "kv3y-xrb5",
  "f8vd-5v5u",
  "7spc-6j5g",
];

type Reply = Response | Promise<Response>;

/**
 * The signed-in owner, with whatever the test wants to say back to the
 * actions. Anything not named here is answered the ordinary way.
 */
function serveAccount(
  routes: Record<string, (body: unknown) => Reply> = {},
  devices = [THIS_DEVICE],
) {
  const calls: { path: string; body: unknown }[] = [];

  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = urlOf(input);
      const body: unknown = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
      calls.push({ path: url, body });

      for (const [suffix, reply] of Object.entries(routes)) {
        if (url.endsWith(suffix)) return reply(body);
      }

      if (url.endsWith("/account/sessions")) return json(200, { sessions: devices });
      return json(200, OWNER);
    }),
  );

  return calls;
}

let path = "";

function Here() {
  path = useLocation().pathname;
  return null;
}

function renderAccount(entry = "/admin/account") {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <ThemeProvider>
        <Here />
        <Routes>
          <Route path="/admin/*" element={<AdminApp />} />
        </Routes>
      </ThemeProvider>
    </MemoryRouter>,
  );
}

const onAccount = () => screen.findByRole("heading", { level: 1, name: "Account" });
const dialog = () => screen.getByRole("dialog");

/** Opens a dialog from the card button of the same name. */
async function openDialog(user: ReturnType<typeof userEvent.setup>, name: string) {
  const buttons = screen.getAllByRole("button", { name });
  await user.click(buttons[0]!);
  return screen.findByRole("dialog");
}

/** Types into the six boxes, which share one label. */
async function typeCode(user: ReturnType<typeof userEvent.setup>, code: string) {
  await user.type(within(dialog()).getByLabelText(/code/i), code);
}

beforeEach(() => {
  resetAdminRefreshState();
  resetRefreshState();
  sessionStorage.clear();
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  sessionStorage.clear();
});

describe("the Account page", () => {
  it("shows the name and email as text, not as fields to edit", async () => {
    serveAccount();
    renderAccount();
    await onAccount();

    expect(screen.getByText("owner@example.com")).toBeInTheDocument();
    // Nothing on the page offers to change them, because no endpoint does.
    expect(screen.queryByRole("textbox", { name: "Email" })).toBeNull();
  });

  it("says when the password was last changed, day before month", async () => {
    serveAccount();
    renderAccount();
    await onAccount();

    expect(screen.getByText("Changed 20 Dec 2026")).toBeInTheDocument();
  });
});

describe("changing the password", () => {
  const fill = async (user: ReturnType<typeof userEvent.setup>, code = "481902") => {
    await user.type(within(dialog()).getByLabelText("Current password"), "old-password-here");
    await user.type(within(dialog()).getByLabelText("New password"), "quiet-harbour-73-lantern");
    await typeCode(user, code);
  };

  it("sends the three fields and says the other devices were signed out", async () => {
    const user = userEvent.setup();
    const calls = serveAccount({
      "/account/password": () => json(200, { ok: true, revokedSessions: 2 }),
    });

    renderAccount();
    await onAccount();
    await openDialog(user, "Change password");

    await fill(user);
    await user.click(within(dialog()).getByRole("button", { name: "Change password" }));

    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(
        "Your password was changed, and 2 other devices were signed out.",
      ),
    );

    const sent = calls.find((call) => call.path.endsWith("/account/password"));
    expect(sent?.body).toEqual({
      currentPassword: "old-password-here",
      newPassword: "quiet-harbour-73-lantern",
      code: "481902",
    });
  });

  /**
   * The rules used to be a red border and a sentence that only appeared once
   * the field had been left behind — nothing at all to a screen reader while
   * the password was being typed, which is when the rules are for.
   */
  it("says in words whether each password rule is met", async () => {
    const user = userEvent.setup();
    serveAccount({});

    renderAccount();
    await onAccount();
    await openDialog(user, "Change password");

    const rules = within(dialog()).getByRole("list", { name: "Password rules" });
    expect(rules).toHaveAttribute("aria-live", "polite");
    expect(rules.textContent).toContain("Not met: At least 12 characters");

    await user.type(within(dialog()).getByLabelText("New password"), "quiet-harbour-73-lantern");

    await waitFor(() => expect(rules.textContent).toContain("Met: At least 12 characters"));
    expect(rules.textContent).toContain("Met: Not your email or name");

    const field = within(dialog()).getByLabelText("New password");
    expect((field.getAttribute("aria-describedby") ?? "").split(" ")).toContain(
      "new-password-rules",
    );
  });

  /**
   * The server knows two rules this page cannot — the password already in
   * use, and the real name on the account — so its sentence still goes under
   * the field, where a red border marks which field it is about.
   */
  it("still shows the server's own complaint on the field", async () => {
    const user = userEvent.setup();
    serveAccount({
      "/account/password": () =>
        json(422, {
          error: {
            code: "VALIDATION_FAILED",
            message: "No.",
            issues: [{ path: "newPassword", message: "Don’t reuse your current password." }],
          },
        }),
    });

    renderAccount();
    await onAccount();
    await openDialog(user, "Change password");
    await fill(user);
    await user.click(within(dialog()).getByRole("button", { name: "Change password" }));

    await screen.findByText("Don’t reuse your current password.");
    expect(within(dialog()).getByLabelText("New password")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
  });

  it("refreshes the device list afterwards", async () => {
    const user = userEvent.setup();
    const calls = serveAccount({ "/account/password": () => json(200, { ok: true, revokedSessions: 0 }) });

    renderAccount();
    await onAccount();
    const before = calls.filter((call) => call.path.endsWith("/account/sessions")).length;

    await openDialog(user, "Change password");
    await fill(user);
    await user.click(within(dialog()).getByRole("button", { name: "Change password" }));

    await waitFor(() =>
      expect(
        calls.filter((call) => call.path.endsWith("/account/sessions")).length,
      ).toBeGreaterThan(before),
    );
  });

  /**
   * Two of the server's rules cannot be checked here: whether the password is
   * the one already in use, and the name the account is really under. When
   * one of them refuses, the sentence belongs under the field it is about.
   */
  it("puts a rule the browser cannot check under the new-password field", async () => {
    const user = userEvent.setup();
    serveAccount({
      "/account/password": () =>
        json(422, {
          error: {
            code: "VALIDATION_FAILED",
            message: "Some fields need attention.",
            issues: [
              { path: "newPassword", message: "Choose a password you are not already using." },
            ],
          },
        }),
    });

    renderAccount();
    await onAccount();
    await openDialog(user, "Change password");

    await fill(user);
    await user.click(within(dialog()).getByRole("button", { name: "Change password" }));

    await screen.findByText("Choose a password you are not already using.");
    // And not the vague line that would otherwise appear under the code.
    expect(screen.queryByText(/check what you typed/i)).not.toBeInTheDocument();

    // The code was fine. Marking it would send the owner to re-read six
    // digits that had nothing to do with the refusal.
    const boxes = within(dialog()).getAllByLabelText(/code/i);
    for (const box of boxes) expect(box).not.toHaveAttribute("aria-invalid", "true");
  });

  it("clears and refocuses the code when the code is refused", async () => {
    const user = userEvent.setup();
    serveAccount({
      "/account/password": () => json(401, { error: { code: "INVALID_CODE" } }),
    });

    renderAccount();
    await onAccount();
    await openDialog(user, "Change password");

    await fill(user);
    await user.click(within(dialog()).getByRole("button", { name: "Change password" }));

    await screen.findByText(/Each code works once, so wait for the next one/i);

    const box = within(dialog()).getByLabelText(/Code from your authenticator app/i);
    expect(box).toHaveValue("");
    expect(box).toHaveFocus();
    // The passwords are still there: they were not the thing that was wrong.
    expect(within(dialog()).getByLabelText("Current password")).toHaveValue("old-password-here");
  });

  /**
   * The server answers one 401 for a wrong password here, and the code has
   * been spent getting to it either way. Marking the password and clearing
   * the code is the only honest reading.
   */
  it("marks the password and clears the code when the password is wrong", async () => {
    const user = userEvent.setup();
    serveAccount({
      "/account/password": () => json(401, { error: { code: "INVALID_CREDENTIALS" } }),
    });

    renderAccount();
    await onAccount();
    await openDialog(user, "Change password");

    await fill(user);
    await user.click(within(dialog()).getByRole("button", { name: "Change password" }));

    await screen.findByText(/isn\u2019t your current password/i);
    expect(within(dialog()).getByLabelText("Current password")).toHaveAttribute(
      "aria-invalid",
      "true",
    );

    expect(within(dialog()).getByLabelText(/Code from your authenticator app/i)).toHaveValue("");
  });

  it("sends one request however many times the button is pressed", async () => {
    const user = userEvent.setup();
    let release: (() => void) | undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });

    const calls = serveAccount({
      "/account/password": async () => {
        await held;
        return json(200, { ok: true, revokedSessions: 0 });
      },
    });

    renderAccount();
    await onAccount();
    await openDialog(user, "Change password");
    await fill(user);

    const button = within(dialog()).getByRole("button", { name: "Change password" });
    await user.click(button);
    await user.click(button);
    await user.click(button);

    release?.();
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(/Your password was changed/),
    );

    expect(calls.filter((call) => call.path.endsWith("/account/password"))).toHaveLength(1);
  });

  it("takes a recovery code in the same field", async () => {
    const user = userEvent.setup();
    const calls = serveAccount({ "/account/password": () => json(200, { ok: true, revokedSessions: 0 }) });

    renderAccount();
    await onAccount();
    await openDialog(user, "Change password");

    await user.type(within(dialog()).getByLabelText("Current password"), "old-password-here");
    await user.type(within(dialog()).getByLabelText("New password"), "quiet-harbour-73-lantern");

    await user.click(within(dialog()).getByRole("button", { name: "Use a recovery code instead" }));
    await user.type(within(dialog()).getByLabelText("Recovery code"), "7kq4-m2xd");
    await user.click(within(dialog()).getByRole("button", { name: "Change password" }));

    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(/Your password was changed/),
    );
    const sent = calls.find((call) => call.path.endsWith("/account/password"));
    expect((sent?.body as { code: string }).code).toBe("7kq4-m2xd");
  });
});

describe("new recovery codes", () => {
  it("shows the ten and will not close until they are saved", async () => {
    const user = userEvent.setup();
    serveAccount({
      "/account/recovery-codes": () => json(200, { recoveryCodes: CODES }),
    });

    renderAccount();
    await onAccount();
    await openDialog(user, "Make new codes");

    await typeCode(user, "481902");
    await user.click(within(dialog()).getByRole("button", { name: "Make new codes" }));

    await screen.findByRole("heading", { name: "Your new recovery codes" });
    expect(screen.getByText(CODES[0]!.toUpperCase())).toBeInTheDocument();

    // No close button, and Escape does nothing, until the box is ticked.
    expect(within(dialog()).queryByRole("button", { name: "Close" })).toBeNull();
    await user.keyboard("{Escape}");
    expect(screen.getByRole("heading", { name: "Your new recovery codes" })).toBeInTheDocument();

    expect(within(dialog()).getByRole("button", { name: "Done" })).toBeDisabled();
    await user.click(within(dialog()).getByRole("checkbox"));
    await user.click(within(dialog()).getByRole("button", { name: "Done" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("keeps the asking step open when the code is refused", async () => {
    const user = userEvent.setup();
    serveAccount({
      "/account/recovery-codes": () => json(401, { error: { code: "INVALID_CODE" } }),
    });

    renderAccount();
    await onAccount();
    await openDialog(user, "Make new codes");

    await typeCode(user, "481902");
    await user.click(within(dialog()).getByRole("button", { name: "Make new codes" }));

    await screen.findByText(/Each code works once, so wait for the next one/i);
    expect(screen.getByRole("heading", { name: "Make new codes" })).toBeInTheDocument();
  });
});

describe("moving to a new phone", () => {
  const ENROLMENT = {
    secret: "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP",
    qrDataUrl: "data:image/png;base64,iVBORw0KGgo=",
  };

  const start = async (user: ReturnType<typeof userEvent.setup>) => {
    await openDialog(user, "Move to a new phone");
    await user.type(within(dialog()).getByLabelText("Your password"), "old-password-here");
    await user.type(within(dialog()).getByLabelText(/Code from your current app/i), "481902");
    await user.click(within(dialog()).getByRole("button", { name: "Continue" }));
  };

  it("walks password, then QR, then the new app's code", async () => {
    const user = userEvent.setup();
    const calls = serveAccount({
      "/account/totp/start": () => json(200, ENROLMENT),
      "/account/totp/confirm": () => json(200, { ok: true, revokedSessions: 0 }),
    });

    renderAccount();
    await onAccount();
    await start(user);

    await screen.findByRole("heading", { name: "Scan with your new phone" });
    // It says what the owner needs to know before they commit to this —
    // including that finishing signs their other devices out, which is the
    // part they cannot undo by changing their mind afterwards.
    expect(screen.getByText(/old phone keeps working until you finish/i)).toBeInTheDocument();
    expect(screen.getByText(/every other signed-in device is signed out/i)).toBeInTheDocument();
    expect(screen.getByText(/recovery codes don\u2019t change/i)).toBeInTheDocument();

    await user.type(within(dialog()).getByLabelText(/Code from the new app/i), "662110");
    await user.click(within(dialog()).getByRole("button", { name: "Finish" }));

    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(/new phone is set up/),
    );
    expect(
      (calls.find((call) => call.path.endsWith("/account/totp/confirm"))?.body as { code: string })
        .code,
    ).toBe("662110");
  });

  it("says how many devices the move signed out, and refreshes the list", async () => {
    const user = userEvent.setup();
    const calls = serveAccount({
      "/account/totp/start": () => json(200, ENROLMENT),
      "/account/totp/confirm": () => json(200, { ok: true, revokedSessions: 2 }),
    });

    renderAccount();
    await onAccount();
    await start(user);
    await screen.findByRole("heading", { name: "Scan with your new phone" });
    const before = calls.filter((call) => call.path.endsWith("/account/sessions")).length;

    await user.type(within(dialog()).getByLabelText(/Code from the new app/i), "662110");
    await user.click(within(dialog()).getByRole("button", { name: "Finish" }));

    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(/2 other devices were signed out/),
    );
    await waitFor(() =>
      expect(
        calls.filter((call) => call.path.endsWith("/account/sessions")).length,
      ).toBeGreaterThan(before),
    );
  });

  /**
   * Ten minutes after the QR code went on screen the secret behind it is
   * refused. Leaving the owner typing codes from an app that was never
   * enrolled, at a picture that means nothing, is the one refusal here worth
   * a special case.
   */
  it("goes back to the start when the scanned code has gone stale", async () => {
    const user = userEvent.setup();
    serveAccount({
      "/account/totp/start": () => json(200, ENROLMENT),
      "/account/totp/confirm": () =>
        json(409, { error: { code: "NO_PENDING_TOTP", message: "Start setting up the app first." } }),
    });

    renderAccount();
    await onAccount();
    await start(user);
    await screen.findByRole("heading", { name: "Scan with your new phone" });

    await user.type(within(dialog()).getByLabelText(/Code from the new app/i), "662110");
    await user.click(within(dialog()).getByRole("button", { name: "Finish" }));

    // Back at step one, where Continue mints a fresh secret.
    await screen.findByRole("heading", { name: "Move to a new phone" });
    expect(screen.getByLabelText("Your password")).toBeInTheDocument();
  });

  /**
   * And it says why, on the second QR code, which is indistinguishable from
   * the first. The owner's app is holding an entry for a secret the server
   * has discarded; without this they scan the new code into the same app,
   * end up with two entries, and type from whichever one they happen to
   * look at.
   */
  it("says the QR code expired and the old entry has to go", async () => {
    const user = userEvent.setup();
    let confirms = 0;

    serveAccount({
      "/account/totp/start": () => json(200, ENROLMENT),
      "/account/totp/confirm": () => {
        confirms += 1;
        return confirms === 1
          ? json(409, { error: { code: "NO_PENDING_TOTP", message: "Gone." } })
          : json(200, { ok: true, revokedSessions: 0 });
      },
    });

    renderAccount();
    await onAccount();
    await start(user);
    await screen.findByRole("heading", { name: "Scan with your new phone" });

    await user.type(within(dialog()).getByLabelText(/Code from the new app/i), "662110");
    await user.click(within(dialog()).getByRole("button", { name: "Finish" }));

    // Back at step one; the owner starts again and reaches a new QR code.
    await screen.findByRole("heading", { name: "Move to a new phone" });
    await start(user);
    await screen.findByRole("heading", { name: "Scan with your new phone" });

    const notice = within(dialog()).getByText(/This QR code expired/);
    expect(notice.textContent).toMatch(/Delete the old entry/);
    expect(notice.closest("[role='status']")).not.toBeNull();
  });

  /**
   * The second step takes the code from the *new* app, which has no recovery
   * codes behind it yet. Offering one would be offering a code that cannot
   * prove the thing being asked.
   */
  it("does not offer a recovery code when confirming the new phone", async () => {
    const user = userEvent.setup();
    serveAccount({ "/account/totp/start": () => json(200, ENROLMENT) });

    renderAccount();
    await onAccount();
    await start(user);

    await screen.findByRole("heading", { name: "Scan with your new phone" });
    expect(
      within(dialog()).queryByRole("button", { name: "Use a recovery code instead" }),
    ).toBeNull();
  });

  it("changes nothing when it is closed halfway", async () => {
    const user = userEvent.setup();
    const calls = serveAccount({ "/account/totp/start": () => json(200, ENROLMENT) });

    renderAccount();
    await onAccount();
    await start(user);

    await screen.findByRole("heading", { name: "Scan with your new phone" });
    await user.click(within(dialog()).getByRole("button", { name: "Cancel" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    // Nothing was confirmed, so the old phone is still the one that works.
    expect(calls.some((call) => call.path.endsWith("/account/totp/confirm"))).toBe(false);
    // And the secret is not left anywhere a later page could read it.
    expect(JSON.stringify(sessionStorage)).not.toContain(ENROLMENT.secret);
    expect(JSON.stringify(localStorage)).not.toContain(ENROLMENT.secret);
  });
});

describe("devices", () => {
  it("puts this device first and offers no Sign out for it", async () => {
    serveAccount({}, [OTHER_DEVICE, THIS_DEVICE]);
    renderAccount();
    await onAccount();

    const rows = await screen.findAllByText(/Signed in \d+ \w+/);
    expect(rows).toHaveLength(2);
    expect(screen.getByText("This device")).toBeInTheDocument();

    // This device first, whatever order the server sent them in.
    const names = screen.getAllByText(/on (macOS|iPhone)/).map((el) => el.textContent);
    expect(names[0]).toContain("Chrome on macOS");

    // The row for this device offers no way to sign it out: that is what the
    // button in the sidebar is for, and ending the session you are reading
    // from is a different act with a different name.
    const row = (name: string) => screen.getByText(name).closest("div.flex.items-center")!;
    expect(
      within(row("Chrome on macOS") as HTMLElement).queryByRole("button", { name: "Sign out" }),
    ).toBeNull();
    expect(
      within(row("Safari on iPhone") as HTMLElement).getByRole("button", { name: "Sign out" }),
    ).toBeInTheDocument();
  });

  it("hides Sign out everywhere else when there is no other device", async () => {
    serveAccount({}, [THIS_DEVICE]);
    renderAccount();
    await onAccount();

    await screen.findByText("This device");
    expect(screen.queryByRole("button", { name: "Sign out everywhere else" })).toBeNull();
  });

  it("asks before signing every other device out", async () => {
    const user = userEvent.setup();
    const calls = serveAccount(
      { "/account/sessions/revoke-others": () => json(200, { ok: true, revokedSessions: 1 }) },
      [THIS_DEVICE, OTHER_DEVICE],
    );

    renderAccount();
    await onAccount();

    await user.click(await screen.findByRole("button", { name: "Sign out everywhere else" }));
    await screen.findByRole("heading", { name: "Sign out everywhere else?" });

    await user.click(within(dialog()).getByRole("button", { name: "Sign out everywhere else" }));

    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("1 other device was signed out."),
    );
    expect(calls.some((call) => call.path.endsWith("/account/sessions/revoke-others"))).toBe(
      true,
    );
  });

  /**
   * The device was signed out from somewhere else between the list being
   * drawn and the button being pressed. That is the outcome being asked for,
   * so the row goes and nothing is called an error.
   */
  it("lets a device that is already gone just leave the list", async () => {
    const user = userEvent.setup();

    let listed = [THIS_DEVICE, OTHER_DEVICE];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        await Promise.resolve();
        const url = urlOf(input);
        if (url.endsWith("/account/sessions/s2") && init?.method === "DELETE") {
          listed = [THIS_DEVICE];
          return json(404, { error: { code: "NOT_FOUND", message: "No such session." } });
        }
        if (url.endsWith("/account/sessions")) return json(200, { sessions: listed });
        return json(200, OWNER);
      }),
    );

    renderAccount();
    await onAccount();

    const signOut = await screen.findAllByRole("button", { name: "Sign out" });
    // The last one is the device row's; the sidebar's comes first in the DOM.
    await user.click(signOut[signOut.length - 1]!);

    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(/already signed out/),
    );
    await waitFor(() => expect(screen.queryByText("Safari on iPhone")).toBeNull());
    // Not an error, and still signed in.
    expect(screen.queryByRole("alert")).toBeNull();
    expect(path).toBe("/admin/account");
  });

  it("offers Try again when the list will not load, and keeps the page", async () => {
    const user = userEvent.setup();

    let down = true;
    vi.stubGlobal(
      "fetch",
      // eslint-disable-next-line @typescript-eslint/require-await -- the shape fetch has
      vi.fn(async (input: RequestInfo | URL) => {
        const url = urlOf(input);
        if (url.endsWith("/account/sessions")) {
          return down ? json(503, { error: { code: "UNAVAILABLE" } }) : json(200, { sessions: [THIS_DEVICE] });
        }
        return json(200, OWNER);
      }),
    );

    renderAccount();
    await onAccount();

    await screen.findByRole("alert");
    // The rest of the page is untouched: only the card failed.
    expect(screen.getByText("owner@example.com")).toBeInTheDocument();

    down = false;
    await user.click(screen.getByRole("button", { name: "Try again" }));
    await screen.findByText("This device");
  });
});

describe("five wrong codes", () => {
  /**
   * The server has already revoked the session by the time it says this, so
   * there is nothing left to stay on the page for. The owner is taken to the
   * door and told why, once.
   */
  it("takes the owner to sign-in and says why, with a local time", async () => {
    const user = userEvent.setup();
    const retryAt = "2026-12-23T11:44:00.000Z";

    serveAccount({
      "/account/recovery-codes": () =>
        json(429, { error: { code: "CODE_LOCKED", message: "Too many.", retryAt } }),
    });

    renderAccount();
    await onAccount();
    await openDialog(user, "Make new codes");

    await typeCode(user, "481902");
    await user.click(within(dialog()).getByRole("button", { name: "Make new codes" }));

    await screen.findByRole("heading", { name: "Sign in to your dashboard" });
    expect(path).toBe("/admin/login");

    const said = screen.getByRole("alert").textContent ?? "";
    expect(said).toMatch(/Too many wrong codes, so you were signed out/);
    /*
     * The time is in the browser's own zone, formatted for a person rather
     * than as an ISO string — and on a 24-hour clock, in the dashboard's
     * language rather than whichever one the browser is set to, so that the
     * owner reads the same clock here as everywhere else on the page.
     */
    expect(said).toContain(
      new Intl.DateTimeFormat(localeOf("en"), {
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }).format(new Date(retryAt)),
    );
    expect(said).not.toContain(retryAt);
  });
});
