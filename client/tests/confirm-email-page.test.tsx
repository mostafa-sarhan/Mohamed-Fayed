import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConfirmEmailPage } from "../src/pages/ConfirmEmailPage";
import { AuthProvider } from "../src/features/auth/AuthProvider";
import { resetRefreshState } from "../src/lib/api";
import { en } from "../src/i18n/en";
import { WithLanguage } from "./helpers/i18n";

/**
 * The waiting room after signing up.
 *
 * What is actually under test is that nobody has to press anything to get out
 * of it: the page asks the server again when the tab comes back and while it
 * is on screen, and leaves by itself the moment the answer changes. Everything
 * here drives that through the real `/auth/me`, because the whole mechanism is
 * "ask the server again" and a mocked-out session would test nothing.
 */

const ACCOUNT = {
  id: "u1",
  name: null,
  email: "student@example.com",
  avatarUrl: null,
  role: "STUDENT",
  emailVerified: false,
  isEnrolled: false,
};

/** Every `/auth/me` answers from here, so a test can change its mind. */
let confirmedNow = false;
let meCalls = 0;
let resendCalls = 0;
let resendStatus = 200;

function mockServer(): void {
  confirmedNow = false;
  meCalls = 0;
  resendCalls = 0;
  resendStatus = 200;

  vi.stubGlobal(
    "fetch",
    vi.fn((input: RequestInfo | URL) => {
      const url =
        typeof input === "string" ? input : input instanceof URL ? input.href : input.url;

      if (url.endsWith("/auth/me")) {
        meCalls += 1;
        return json({ ...ACCOUNT, emailVerified: confirmedNow }, 200);
      }

      if (url.endsWith("/auth/resend-verification")) {
        resendCalls += 1;
        if (resendStatus === 200) return json({ ok: true }, 200);
        if (resendStatus === 429)
          return json({ error: { code: "RATE_LIMITED", message: "slow down" } }, 429);
        return json({ error: { code: "INTERNAL", message: "no" } }, resendStatus);
      }

      return json({ error: { code: "UNAUTHENTICATED", message: "no" } }, 401);
    }),
  );
}

function json(body: unknown, status: number): Promise<Response> {
  return Promise.resolve(
    new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    }),
  );
}

function renderPage(state: { next?: string | null } | null = null) {
  return render(
    <MemoryRouter initialEntries={[{ pathname: "/en/confirm-email", state }]}>
      <WithLanguage lang="en">
        <AuthProvider>
          <Routes>
            <Route path="/:lang/confirm-email" element={<ConfirmEmailPage />} />
            <Route path="/:lang/join" element={<p>join page</p>} />
            <Route path="/:lang/login" element={<p>sign in page</p>} />
          </Routes>
        </AuthProvider>
      </WithLanguage>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  resetRefreshState();
  mockServer();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("the confirm-email page", () => {
  it("names the address the message went to", async () => {
    renderPage();

    expect(await screen.findByText("student@example.com")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Check your email");
  });

  /**
   * The spam sentence, on the page and not only in the box.
   *
   * This is the page somebody comes back to — from a bookmark, from the strip
   * at the top of every other page, or by pressing Resend. By then the box
   * raised at sign-up has been closed and will not be shown again, so the one
   * instruction that fixes this for good has to be readable here.
   */
  it("says where to look when the message is not in the inbox", async () => {
    renderPage();
    await screen.findByText("student@example.com");

    expect(screen.getByText(/open Spam and press “Not spam”/i)).toBeInTheDocument();
  });

  it("shows which step of three this is", async () => {
    renderPage();
    await screen.findByText("student@example.com");

    const steps = screen.getByRole("list", { name: "Where you are" });
    expect(steps).toHaveTextContent("Account");
    expect(steps).toHaveTextContent("Payment");
    expect(steps).toHaveTextContent("Course");
    // The one you are on is said, not only coloured.
    expect(screen.getByText("Account").closest("li")).toHaveAttribute("aria-current", "step");
  });

  it("asks the server again when the tab comes back", async () => {
    renderPage();
    await screen.findByText("student@example.com");

    const before = meCalls;
    window.dispatchEvent(new Event("focus"));

    await waitFor(() => expect(meCalls).toBeGreaterThan(before));
  });

  it("keeps asking every few seconds while it is on screen", async () => {
    renderPage();
    await screen.findByText("student@example.com");

    const before = meCalls;
    // Real time, not fake: the page's interval and the session provider's own
    // promises have to interleave, and freezing the clock stops only one of
    // them. Four seconds is the interval, so one tick is enough.
    await waitFor(() => expect(meCalls).toBeGreaterThan(before), { timeout: 6000 });
  }, 10_000);

  it("asks nothing at all while the tab is hidden", async () => {
    renderPage();
    await screen.findByText("student@example.com");

    const hidden = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    const before = meCalls;

    window.dispatchEvent(new Event("focus"));
    await new Promise((resolve) => setTimeout(resolve, 150));

    expect(meCalls).toBe(before);
    hidden.mockRestore();
  });

  it("moves on by itself once the address is confirmed", async () => {
    renderPage();
    await screen.findByText("student@example.com");

    // What pressing the link in the other tab does, from this tab's side.
    confirmedNow = true;
    window.dispatchEvent(new Event("focus"));

    expect(await screen.findByText("join page")).toBeInTheDocument();
  });

  it("sends somebody who is not signed in to sign in", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => json({ error: { code: "UNAUTHENTICATED", message: "no" } }, 401)),
    );
    renderPage();

    expect(await screen.findByText("sign in page")).toBeInTheDocument();
  });

  it("sends the message again, then counts down", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText("student@example.com");

    await user.click(screen.getByRole("button", { name: /Send it again/ }));

    expect(resendCalls).toBe(1);
    expect(await screen.findByText(/Sent\. Check your inbox/)).toBeInTheDocument();

    // Locked, and saying so, so a second press cannot happen and nobody
    // reads the silence as a broken button.
    const again = screen.getByRole("button", { name: /Send it again in \d+s/ });
    expect(again).toBeDisabled();
  });

  it("treats a rate limit as sent, because the countdown already says it", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText("student@example.com");

    resendStatus = 429;
    await user.click(screen.getByRole("button", { name: /Send it again/ }));

    expect(await screen.findByText(/Sent\. Check your inbox/)).toBeInTheDocument();
    expect(screen.queryByText(/didn’t send/)).not.toBeInTheDocument();
  });

  it("says so plainly when the message could not be sent", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText("student@example.com");

    resendStatus = 500;
    await user.click(screen.getByRole("button", { name: /Send it again/ }));

    expect(await screen.findByText(/That didn’t send/)).toBeInTheDocument();
  });

  it("offers a way back for the wrong address", async () => {
    renderPage();
    await screen.findByText("student@example.com");

    await userEvent.setup().click(screen.getByRole("button", { name: "Wrong email?" }));

    // Corrected on the spot, with the password, rather than a second account.
    expect(screen.getByLabelText(en.join.changeEmail.email)).toHaveValue("student@example.com");
    expect(screen.getByLabelText(en.join.changeEmail.password)).toHaveValue("");
  });

  it("does not hold somebody who wants to pay first", async () => {
    renderPage();
    await screen.findByText("student@example.com");

    expect(screen.getByRole("link", { name: en.join.confirm.later })).toHaveAttribute(
      "href",
      "/en/join",
    );
  });
});
