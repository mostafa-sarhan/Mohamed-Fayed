import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "../src/features/auth/AuthProvider";
import { PaymentPage } from "../src/pages/PaymentPage";
import { ar } from "../src/i18n/ar";
import { en } from "../src/i18n/en";
import type { Lang } from "../src/i18n/lang";
import { resetRefreshState } from "../src/lib/api";
import { WithLanguage } from "./helpers/i18n";

/**
 * The page XPay sends a student back to.
 *
 * The rule the whole page rests on is the first thing checked: it believes
 * our server and nothing else. Nothing is read from the address bar except
 * the session id, and that only to ask a question with — so a `?paid=1` or a
 * `?status=success` glued onto the URL changes nothing at all.
 *
 * After that: the five states, both languages, and that it keeps asking while
 * the answer is "waiting" so a missed webhook is invisible to the student.
 */

const SESSION = "cs_test_0001";

/** Every address the page asked for, in order. */
let asked: string[] = [];

type Answer = { state: string; orderNumber: number; amountCents: number; currency: string; startedAt: string };

function anAnswer(overrides: Partial<Answer> = {}): Answer {
  return {
    state: "waiting",
    orderNumber: 1052,
    amountCents: 250_000,
    currency: "EGP",
    startedAt: new Date().toISOString(),
    ...overrides,
  };
}

/** `answers` is served in order; the last one repeats. */
function mockApi(answers: (Answer | number)[], emailVerified = true) {
  let turn = 0;

  vi.stubGlobal(
    "fetch",
    vi.fn((input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      asked.push(url);

      const json = (body: unknown, status = 200) =>
        Promise.resolve(
          new Response(JSON.stringify(body), {
            status,
            headers: { "Content-Type": "application/json" },
          }),
        );

      if (url.includes("/auth/me")) {
        return json({
          id: "u1",
          name: null,
          email: "student@example.com",
          avatarUrl: null,
          role: "STUDENT",
          emailVerified,
          isEnrolled: false,
        });
      }

      if (url.includes("/checkout/payment/")) {
        const answer = answers[Math.min(turn, answers.length - 1)];
        turn += 1;
        if (typeof answer === "number") {
          return json({ error: { code: "PAYMENT_NOT_FOUND", message: "no" } }, answer);
        }
        return json(answer);
      }

      return json({ error: { code: "UNAUTHENTICATED", message: "no" } }, 401);
    }),
  );
}

function show(lang: Lang = "en", path = `/${lang}/payment/${SESSION}`) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <WithLanguage lang={lang}>
        <AuthProvider>
          <Routes>
            <Route path="/:lang/payment/:sessionId" element={<PaymentPage />} />
          </Routes>
        </AuthProvider>
      </WithLanguage>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  asked = [];
  resetRefreshState();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("what it believes", () => {
  it("asks our own server about the session, and nothing else about money", async () => {
    mockApi([anAnswer({ state: "opened" })]);
    show();

    await screen.findByText(en.payment.opened.heading);

    const money = asked.filter((url) => !url.includes("/auth/me"));
    expect(money).toHaveLength(1);
    expect(money[0]).toContain(`/api/checkout/payment/${SESSION}`);
    // Never XPay, from the browser.
    expect(asked.some((url) => url.includes("xpay"))).toBe(false);
  });

  it("ignores anything glued onto the address claiming it was paid", async () => {
    mockApi([anAnswer({ state: "failed" })]);
    show("en", `/en/payment/${SESSION}?paid=1&status=success&amount=1`);

    // The server said it failed, so the page says it failed — whatever the
    // address bar claims.
    await screen.findByText(en.payment.failed.heading);
    expect(screen.queryByText(en.payment.opened.heading)).toBeNull();
  });

  it("says the same thing for somebody else's payment as for one that never was", async () => {
    mockApi([404]);
    show();
    await screen.findByText(en.payment.missing.heading);

    asked = [];
    mockApi([403]);
    show();
    await screen.findByText(en.payment.missing.heading);
  });
});

describe("the states", () => {
  it("waits, and says so, while nothing is settled", async () => {
    mockApi([anAnswer({ state: "waiting" })]);
    const { container } = show();

    await screen.findByText(en.payment.waiting.heading);
    expect(container.querySelector("[aria-busy='true']")).not.toBeNull();
    // No way out yet: there is nothing to do but wait.
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("says the course is open, and offers the way in", async () => {
    mockApi([anAnswer({ state: "opened" })]);
    show();

    await screen.findByText(en.payment.opened.heading);
    const action = screen.getByRole("link", { name: en.payment.opened.action });
    expect(action.getAttribute("href")).toBe("/en/learn");
  });

  it("says nothing was taken when it failed, and offers another go", async () => {
    mockApi([anAnswer({ state: "failed" })]);
    show();

    await screen.findByText(en.payment.failed.heading);
    expect(screen.getByText(en.payment.failed.detail)).toBeInTheDocument();
    const action = screen.getByRole("link", { name: en.payment.failed.action });
    expect(action.getAttribute("href")).toBe("/en/join");
  });

  it("sends an expired attempt back to the join page", async () => {
    mockApi([anAnswer({ state: "expired" })]);
    show();

    await screen.findByText(en.payment.expired.heading);
    const action = screen.getByRole("link", { name: en.payment.expired.action });
    expect(action.getAttribute("href")).toBe("/en/join");
  });

  it("writes the order number plainly, with no thousands separator", async () => {
    /*
     * An identifier, not a quantity.
     *
     * The same number appears on this page, in the WhatsApp message the
     * student sends, and in the owner's search box. "1,052" is a number he
     * cannot find by typing what the student read out — and in Arabic it
     * could be rendered in Arabic-Indic digits matching nothing at all.
     */
    mockApi([anAnswer({ state: "opened", orderNumber: 1052 })]);
    show();

    await screen.findByText(en.payment.opened.heading);
    expect(screen.getByText(en.payment.order("1052"))).toBeInTheDocument();
  });
});

describe("waiting for a webhook that may never come", () => {
  it("asks again while the answer is waiting, and stops once it is not", async () => {
    vi.useFakeTimers();
    mockApi([anAnswer({ state: "waiting" }), anAnswer({ state: "opened" })]);
    show();

    await vi.waitFor(() => {
      expect(screen.getByText(en.payment.waiting.heading)).toBeInTheDocument();
    });

    const afterFirst = asked.filter((url) => url.includes("/checkout/payment/")).length;
    expect(afterFirst).toBe(1);

    await vi.advanceTimersByTimeAsync(3500);
    await vi.waitFor(() => {
      expect(screen.getByText(en.payment.opened.heading)).toBeInTheDocument();
    });

    const settled = asked.filter((url) => url.includes("/checkout/payment/")).length;
    expect(settled).toBe(2);

    // Settled, so it stops: a page left open must not keep asking forever.
    await vi.advanceTimersByTimeAsync(30_000);
    expect(asked.filter((url) => url.includes("/checkout/payment/")).length).toBe(2);
  });

  it("says it is taking longer than usual once the attempt is a minute old", async () => {
    mockApi([
      anAnswer({
        state: "waiting",
        startedAt: new Date(Date.now() - 90_000).toISOString(),
      }),
    ]);
    show();

    await screen.findByText(en.payment.waiting.slow.heading);
    // And it still says what to do, with the order number to quote.
    expect(screen.getByText(en.payment.order("1052"))).toBeInTheDocument();
  });

  it("does not say that about an attempt made a moment ago", async () => {
    mockApi([anAnswer({ state: "waiting" })]);
    show();

    await screen.findByText(en.payment.waiting.heading);
    expect(screen.queryByText(en.payment.waiting.slow.heading)).toBeNull();
  });
});

describe("Arabic", () => {
  it("says all of it in Arabic", async () => {
    mockApi([anAnswer({ state: "opened" })]);
    show("ar");

    await screen.findByText(ar.payment.opened.heading);
    expect(screen.getByRole("link", { name: ar.payment.opened.action })).toBeInTheDocument();
  });

  it("says a failure in Arabic too", async () => {
    mockApi([anAnswer({ state: "failed" })]);
    show("ar");

    await screen.findByText(ar.payment.failed.heading);
    expect(screen.getByText(ar.payment.failed.detail)).toBeInTheDocument();
  });
});

describe("what it never does", () => {
  it("keeps the session id out of what it draws", async () => {
    mockApi([anAnswer({ state: "opened" })]);
    const { container } = show();

    await screen.findByText(en.payment.opened.heading);
    // Useful to nobody reading the page, and a thing worth not printing.
    expect(container.textContent).not.toContain(SESSION);
  });

  it("asks for no film, playlist or lesson", async () => {
    mockApi([anAnswer({ state: "opened" })]);
    show();

    await screen.findByText(en.payment.opened.heading);
    for (const url of asked) {
      expect(url).not.toContain("m3u8");
      expect(url).not.toContain("/media/");
      expect(url).not.toContain("/lessons/");
    }
  });
});

/** Paying does not wait for the confirmation, so this is where it is asked. */
describe("an address nobody has confirmed", () => {
  it("is asked about under the way into the course, not in front of it", async () => {
    mockApi([anAnswer({ state: "opened" })], false);
    show("en");

    expect(await screen.findByRole("link", { name: en.payment.opened.action })).toBeVisible();
    expect(await screen.findByText("student@example.com")).toBeVisible();
    expect(screen.getByRole("button", { name: en.join.confirm.resend })).toBeEnabled();
    expect(screen.getByRole("button", { name: en.join.confirm.wrong })).toBeVisible();
  });

  it("is not asked about once it is confirmed", async () => {
    mockApi([anAnswer({ state: "opened" })]);
    show("en");

    await screen.findByRole("link", { name: en.payment.opened.action });
    expect(screen.queryByRole("button", { name: en.join.confirm.resend })).toBeNull();
  });

  it("reads the session again once the course is open", async () => {
    mockApi([anAnswer({ state: "opened" })]);
    show("en");

    await screen.findByRole("link", { name: en.payment.opened.action });
    // Once as the app starts, and once because the course opened after that.
    await waitFor(() =>
      expect(asked.filter((url) => url.includes("/auth/me")).length).toBeGreaterThan(1),
    );
  });
});
