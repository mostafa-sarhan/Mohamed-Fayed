import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "../src/features/auth/AuthProvider";
import { OfferProvider } from "../src/features/offer/OfferProvider";
import { CoursePage } from "../src/pages/CoursePage";
import { en } from "../src/i18n/en";
import type { Lang } from "../src/i18n/lang";
import { resetRefreshState } from "../src/lib/api";
import { WithLanguage } from "./helpers/i18n";
import { isOfferRequest, offerResponse, LAUNCH_OFFER } from "./helpers/offer";
import {
  HOME,
  NO_COUPON,
  NOTHING_FREE,
  OUTLINE,
  REFUSED,
  SETTINGS,
  WITH_COUPON,
} from "./helpers/course";

/**
 * The course page: what a visitor is shown, and what the page asks of them.
 *
 * The one rule underneath every test here: **a visitor needs no account**.
 * They see the lessons, they watch the free ones, they try a discount code,
 * and only the last button — the one that takes money — asks who they are.
 * Several of these are that rule stated from a different angle, deliberately,
 * because it is the thing a later change is most likely to break quietly.
 *
 * Not about the movement. The doors opening, the modules passing sideways and
 * the price rolling are driven by scroll position and layout, and jsdom has
 * neither; a test here would be checking a stand-in. Those are walked in a
 * real browser at every width, and the result is in the report.
 */

const USER = {
  id: "u1",
  name: null,
  email: "student@example.com",
  avatarUrl: null,
  role: "STUDENT",
  emailVerified: true,
  isEnrolled: false,
};

type Server = {
  user?: typeof USER | null;
  outline?: unknown;
  outlineStatus?: number;
  quotes?: unknown[];
  settings?: unknown;
  /** What `/api/site` says about the home page — the trailer, here. */
  home?: unknown;
  offer?: typeof LAUNCH_OFFER;  /** What `/checkout/instapay` answers with, in piastres. */
  transferCents?: number;
  /** Make the transfer request fail, as a switched-off provider would. */
  instapayFails?: boolean;
};

/** Every code the box was asked about, in order. */
let asked: (string | null)[] = [];

/** A request body as text, which is the only kind this app ever sends. */
function bodyOf(init: RequestInit | undefined): string {
  return typeof init?.body === "string" ? init.body : "{}";
}

function mockApi({
  user = null,
  outline = OUTLINE,
  outlineStatus = 200,
  quotes = [NO_COUPON],
  settings = SETTINGS,
  home = {},
  offer = LAUNCH_OFFER,
  transferCents = 360_000,
  instapayFails = false,
}: Server = {}) {
  asked = [];
  let quoteIndex = 0;

  const json = (status: number, body: unknown): Response =>
    new Response(status === 204 ? null : JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    });

  vi.stubGlobal(
    "fetch",
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;

      if (isOfferRequest(input)) return Promise.resolve(offerResponse(offer));
      if (url.includes("/api/site")) return Promise.resolve(json(200, { home, settings }));

      if (url.includes("/api/course")) {
        return Promise.resolve(
          outlineStatus === 200
            ? json(200, outline)
            : json(outlineStatus, { error: { code: "NOT_FOUND", message: "no course" } }),
        );
      }

      if (url.includes("/api/checkout/quote")) {
        const body = JSON.parse(bodyOf(init)) as { code: string | null };
        asked.push(body.code);
        const answer = quotes[Math.min(quoteIndex, quotes.length - 1)];
        quoteIndex += 1;
        return Promise.resolve(
          answer instanceof Response
            ? answer.clone()
            : json(200, answer),
        );
      }

      /*
       * Asking to pay by transfer.
       *
       * The page creates the waiting payment *before* it opens WhatsApp, so
       * the order number in the message is one the owner can actually find.
       * These tests mock it rather than skip it: a press that cannot be
       * recorded must not open WhatsApp at all, which is behaviour worth
       * keeping and would be invisible if the call were stubbed away.
       */
      if (url.includes("/api/checkout/instapay")) {
        if (instapayFails) {
          return Promise.resolve(
            json(503, { error: { code: "INSTAPAY_NOT_AVAILABLE", message: "no" } }),
          );
        }
        /*
         * The amount is the one the *server* last worked out, not a figure
         * from the page. That mirrors the real route, which recomputes from
         * the coupon code — and it is why these tests can assert that the
         * message carries the server's price rather than the browser's.
         */
        const last = quotes[Math.min(quoteIndex - 1, quotes.length - 1)];
        const payCents =
          last instanceof Response || last === undefined
            ? transferCents
            : (last as { payCents: number }).payCents;

        return Promise.resolve(
          json(200, {
            orderNumber: 1052,
            amountCents: payCents,
            currency: "EGP",
            existing: false,
          }),
        );
      }

      // Nothing waiting, which is the ordinary case on this page.
      if (url.includes("/api/checkout/waiting")) {
        return Promise.resolve(json(200, { transfer: null }));
      }

      if (url.includes("/auth/me") && user !== null) return Promise.resolve(json(200, user));
      return Promise.resolve(
        json(401, { error: { code: "UNAUTHENTICATED", message: "no" } }),
      );
    }),
  );
}

/**
 * `window.open`, stubbed.
 *
 * It returns a window rather than null, because the page falls back to
 * navigating this tab when a pop-up is refused and jsdom cannot navigate.
 * What matters to these tests is whether it was called at all.
 */
function openStub() {
  const opened = vi.fn((address: string) => {
    void address;
    return {} as Window;
  });
  vi.stubGlobal("open", opened);
  return opened;
}

/** Prints where the page sent somebody, hash and all. */
function Address() {
  const { pathname, search, hash } = useLocation();
  return <p data-testid="address">{`${pathname}${search}${hash}`}</p>;
}

function renderCourse(lang: Lang = "en") {
  return render(
    <MemoryRouter initialEntries={[`/${lang}/course`]}>
      <WithLanguage lang={lang}>
        <AuthProvider>
          {/* `SiteLayout` puts the offer around the page in the real app. */}
          <OfferProvider>
            <Address />
            <Routes>
              <Route path="/:lang/course" element={<CoursePage />} />
              <Route path="/:lang/register" element={<p>the sign-up form</p>} />
              <Route path="/:lang/confirm-email" element={<p>confirm your address</p>} />
              <Route path="/:lang/learn" element={<p>the lessons</p>} />
            </Routes>
          </OfferProvider>
        </AuthProvider>
      </WithLanguage>
    </MemoryRouter>,
  );
}

beforeEach(() => resetRefreshState());
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/* -- what is on the page --------------------------------------------------- */

describe("what the page shows a visitor", () => {
  it("names the course, counts the free lessons, and offers a way in", async () => {
    mockApi();
    renderCourse("en");

    expect(
      await screen.findByRole("heading", { level: 1, name: "Making commercials with AI" }),
    ).toBeInTheDocument();
    /* Two free lessons in the fixture, and the sentence says two — counted
       from what the server sent, not written into the dictionary.

       It is the second half of the opening paragraph, not a paragraph of its
       own, which is how the design has it, so the match is on the whole
       paragraph. */
    expect(
      await screen.findByText(
        "From your first prompt to a finished commercial you can hand to a client. " +
          "Watch 2 lessons for free before you pay.",
      ),
    ).toBeVisible();
    expect(screen.getAllByRole("link", { name: "Join the course" }).length).toBeGreaterThan(0);
  });

  it("lists every module and every visible lesson, with its length", async () => {
    mockApi();
    renderCourse("en");

    /*
     * The lesson first, then the headings.
     *
     * The page draws the eight built-in modules while the request is on its
     * way and swaps in the server's when it lands, so a heading grabbed
     * before the swap is a node that is no longer on the page. A lesson row
     * can only come from the server, so waiting for one waits for the swap.
     */
    await screen.findAllByText("What you will make");

    expect(screen.getByRole("heading", { name: "Introduction" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "AI Fundamentals" })).toBeInTheDocument();

    // All of them: a free lesson's name is on its door as well as in the
    // list, which is why these are `getAllByText`.
    for (const title of ["What you will make", "Setting up", "The brief", "Prompting"]) {
      expect(screen.getAllByText(title).length).toBeGreaterThan(0);
    }

    expect(screen.getAllByText("8:20").length).toBeGreaterThan(0);
    expect(screen.getAllByText("5:05").length).toBeGreaterThan(0);
    // A lesson nobody measured prints no length rather than "0:00".
    expect(screen.queryByText("0:00")).not.toBeInTheDocument();
  });

  it("says which lessons are paid for and which are not", async () => {
    mockApi();
    renderCourse("en");

    // Two free lessons, each with a way to watch it; the paid ones have a
    // padlock with a word behind it, because a padlock says nothing to a
    // screen reader on its own.
    await waitFor(() =>
      expect(screen.getAllByRole("button", { name: "Watch" })).toHaveLength(2),
    );
    expect(screen.getAllByRole("img", { name: "Part of the paid course" })).toHaveLength(3);
  });

  it("sums the course honestly: 8 modules become 2, 39 lessons become 5", async () => {
    mockApi();
    renderCourse("en");

    // 2747 seconds is 45 minutes and 47 seconds, which is 46 minutes rounded.
    expect(await screen.findByText("2 modules, 5 lessons, 46 min of teaching.")).toBeVisible();
  });

  it("says all of it in Arabic", async () => {
    mockApi();
    renderCourse("ar");

    expect(
      await screen.findByText(
        "من أول برومبت لحد إعلان كامل تقدمه لعميل. اتفرج على درسين مجانًا قبل ما تدفع.",
      ),
    ).toBeVisible();
    expect(screen.getByRole("heading", { name: "رحلتك في الكورس." })).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "انضم للكورس" }).length).toBeGreaterThan(0);

    /* Counted in Arabic, which has a form for one, a form for two, a form
       for three to ten and another from eleven up. "5 درس" would be the
       English rule wearing Arabic words. */
    expect(screen.getByText("وحدتين، 5 دروس، 46 دقيقة من الشرح.")).toBeVisible();
  });
});

/* -- before the course is published ---------------------------------------- */

describe("before there is anything to list", () => {
  it("draws the modules without inventing lessons or numbers", async () => {
    mockApi({ outlineStatus: 404 });
    renderCourse("en");

    // The eight built-in modules, which are in the bundle and are true
    // whatever the owner has published.
    expect(await screen.findByRole("heading", { name: "Introduction" })).toBeInTheDocument();
    expect(screen.getByText("8 modules.")).toBeVisible();

    // And nothing that would be a guess: no lesson rows, no total length, no
    // promise of free lessons.
    expect(screen.queryByRole("button", { name: "Watch" })).not.toBeInTheDocument();
    expect(screen.queryByText(/lessons for free/)).not.toBeInTheDocument();
    expect(screen.queryByText(/of teaching/)).not.toBeInTheDocument();
  });

  it("still shows the price, which is a separate question", async () => {
    mockApi({ outlineStatus: 404 });
    renderCourse("en");

    expect(await screen.findByRole("img", { name: "Total: EGP 4,000" })).toBeInTheDocument();
  });
});

/* -- the free lessons ------------------------------------------------------ */

describe("watching a lesson for free", () => {
  it("streams nothing at all until somebody presses play", async () => {
    mockApi();
    const { container } = renderCourse("en");

    await screen.findByRole("heading", { level: 1 });
    // Posters, not films: three lessons quietly streaming behind a heading
    // nobody has touched is tens of megabytes of somebody's mobile data.
    expect(container.querySelectorAll("video")).toHaveLength(0);
    expect(container.querySelectorAll("img[src*='/poster']").length).toBeGreaterThan(0);
  });

  it("plays a free lesson for somebody with no account", async () => {
    mockApi();
    const user = userEvent.setup();
    const { container } = renderCourse("en");

    const doors = await screen.findAllByRole("button", { name: /^Play: / });
    await user.click(doors[0]!);

    const video = container.querySelector("video");
    expect(video).not.toBeNull();
    // Its poster is the free route's, and the film it will load is the free
    // playlist — never the student's one under /api/learn.
    expect(video?.getAttribute("poster")).toBe("/api/course/lessons/l1/poster");
    expect(container.innerHTML).not.toContain("/api/learn/lessons/l1");
  });

  it("offers a door for each free lesson and no door for a paid one", async () => {
    mockApi();
    renderCourse("en");

    const doors = await screen.findAllByRole("button", { name: /^Play: / });
    expect(doors).toHaveLength(2);
    expect(doors.map((door) => door.getAttribute("aria-label"))).toEqual([
      "Play: What you will make",
      "Play: Setting up",
    ]);
  });

  it("draws no doors at all when nothing is free", async () => {
    mockApi({
      outline: {
        ...OUTLINE,
        freeLessonsTotal: 0,
        modules: OUTLINE.modules.map((module) => ({
          ...module,
          lessons: module.lessons.map((lesson) => ({ ...lesson, isFree: false })),
        })),
      },
    });
    renderCourse("en");

    await screen.findByRole("heading", { level: 1 });
    // And the sentence at the top does not promise any either.
    expect(screen.queryByText(/for free/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Play: / })).not.toBeInTheDocument();
  });
});

/* -- the coupon ------------------------------------------------------------ */

describe("the discount code", () => {
  it("is asked about with no account, and with the code alone", async () => {
    mockApi();
    const user = userEvent.setup();
    renderCourse("en");

    await user.type(await screen.findByLabelText("Discount code"), "fayed10");
    await user.click(screen.getByRole("button", { name: "Apply" }));

    await waitFor(() => expect(asked).toContain("FAYED10"));
    // Upper case, as the server stores it — and nothing else was sent. A
    // request carrying an amount would let anybody name their own price.
    const calls = (globalThis.fetch as unknown as { mock: { calls: unknown[][] } }).mock.calls;
    const quote = calls.find(([input]) => String(input).includes("/checkout/quote"));
    expect(JSON.parse(bodyOf(quote?.[1] as RequestInit | undefined))).toEqual({ code: null });
  });

  it("brings the total down when the server takes it", async () => {
    mockApi({ quotes: [NO_COUPON, WITH_COUPON] });
    const user = userEvent.setup();
    renderCourse("en");

    expect(await screen.findByRole("img", { name: "Total: EGP 4,000" })).toBeInTheDocument();

    await user.type(screen.getByLabelText("Discount code"), "FAYED10");
    await user.click(screen.getByRole("button", { name: "Apply" }));

    expect(await screen.findByRole("img", { name: "Total: EGP 3,600" })).toBeInTheDocument();
    expect(screen.getByText("Code applied.")).toBeVisible();
    // And the bill grows a line saying where the 400 went.
    expect(screen.getByText("Code FAYED10")).toBeVisible();
    expect(screen.getByText("−EGP 400")).toBeVisible();
  });

  it("says so for a code that does not work, and keeps the price", async () => {
    mockApi({ quotes: [NO_COUPON, REFUSED] });
    const user = userEvent.setup();
    renderCourse("en");

    await user.type(await screen.findByLabelText("Discount code"), "NOPE");
    await user.click(screen.getByRole("button", { name: "Apply" }));

    expect(await screen.findByText("That code does not work.")).toBeVisible();
    expect(screen.getByRole("img", { name: "Total: EGP 4,000" })).toBeInTheDocument();
  });

  it("takes the code back off again", async () => {
    mockApi({ quotes: [NO_COUPON, WITH_COUPON, NO_COUPON] });
    const user = userEvent.setup();
    renderCourse("en");

    await user.type(await screen.findByLabelText("Discount code"), "FAYED10");
    await user.click(screen.getByRole("button", { name: "Apply" }));
    await screen.findByText("Code applied.");

    await user.click(screen.getByRole("button", { name: "Remove the code" }));

    expect(await screen.findByRole("img", { name: "Total: EGP 4,000" })).toBeInTheDocument();
    expect(screen.queryByText("Code FAYED10")).not.toBeInTheDocument();
  });

  it("does not claim a code is wrong when the request itself failed", async () => {
    mockApi({
      quotes: [
        NO_COUPON,
        new Response(JSON.stringify({ error: { code: "RATE_LIMITED", message: "slow down" } }), {
          status: 429,
          headers: { "Content-Type": "application/json" },
        }),
      ],
    });
    const user = userEvent.setup();
    renderCourse("en");

    await user.type(await screen.findByLabelText("Discount code"), "FAYED10");
    await user.click(screen.getByRole("button", { name: "Apply" }));

    // "That code does not work" would send somebody off to find another code
    // when the code was never the problem.
    expect(await screen.findByText("We could not check that code. Try again.")).toBeVisible();
  });

  it("explains a code that stops working between applying and paying", async () => {
    mockApi({ user: USER, quotes: [NO_COUPON, WITH_COUPON, REFUSED] });
    const user = userEvent.setup();
    renderCourse("en");

    await user.type(await screen.findByLabelText("Discount code"), "FAYED10");
    await user.click(screen.getByRole("button", { name: "Apply" }));
    await screen.findByText("Code applied.");

    // The last coupon was used up by somebody else while this page sat open.
    await user.click(screen.getByRole("button", { name: /Continue on WhatsApp/ }));

    expect(
      await screen.findByText("That code has stopped working, so the price is back to normal."),
    ).toBeVisible();
  });

  /**
   * The press that finds out the price has changed must not also pay it.
   *
   * The check before paying was being read wrongly: the answer came back,
   * and the page then asked its *own* state whether the code had stopped —
   * state from the render the press began in, which still said the coupon
   * was fine. So the message appeared and the payment went ahead in the same
   * press, at a figure nobody had agreed to. The decision is now taken from
   * the answer itself, against the figure that was on the page.
   */
  it("pays nothing on the press that discovers the price has changed", async () => {
    const opened = openStub();
    mockApi({ user: USER, quotes: [NO_COUPON, WITH_COUPON, REFUSED, REFUSED] });
    const user = userEvent.setup();
    renderCourse("en");

    await user.type(await screen.findByLabelText("Discount code"), "FAYED10");
    await user.click(screen.getByRole("button", { name: "Apply" }));
    await screen.findByText("Code applied.");
    expect(await screen.findByRole("img", { name: "Total: EGP 3,600" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Continue on WhatsApp/ }));

    // Nothing was opened, and the page now shows what it would really cost.
    expect(opened).not.toHaveBeenCalled();
    expect(await screen.findByRole("img", { name: "Total: EGP 4,000" })).toBeInTheDocument();
    expect(screen.getByText("The price has changed. Check it and press again.")).toBeVisible();
  });

  it("goes through on the second press, at the price now on the page", async () => {
    const opened = openStub();
    mockApi({ user: USER, quotes: [NO_COUPON, WITH_COUPON, REFUSED, REFUSED] });
    const user = userEvent.setup();
    renderCourse("en");

    await user.type(await screen.findByLabelText("Discount code"), "FAYED10");
    await user.click(screen.getByRole("button", { name: "Apply" }));
    await screen.findByText("Code applied.");
    await user.click(screen.getByRole("button", { name: /Continue on WhatsApp/ }));
    await screen.findByRole("img", { name: "Total: EGP 4,000" });

    await user.click(screen.getByRole("button", { name: /Continue on WhatsApp/ }));

    await waitFor(() => expect(opened).toHaveBeenCalledTimes(1));
    // The new figure, not the one the coupon used to make.
    const address = opened.mock.calls[0]![0];
    expect(decodeURIComponent(address)).toContain("EGP 4,000");
    expect(decodeURIComponent(address)).not.toContain("3,600");
  });

  /**
   * A press on a price that has not moved is left alone: the guard is about
   * a figure that changed under somebody, not about pressing twice.
   */
  it("pays on the first press when nothing has changed", async () => {
    const opened = openStub();
    mockApi({ user: USER, quotes: [NO_COUPON, WITH_COUPON, WITH_COUPON] });
    const user = userEvent.setup();
    renderCourse("en");

    await user.type(await screen.findByLabelText("Discount code"), "FAYED10");
    await user.click(screen.getByRole("button", { name: "Apply" }));
    await screen.findByText("Code applied.");

    await user.click(screen.getByRole("button", { name: /Continue on WhatsApp/ }));

    await waitFor(() => expect(opened).toHaveBeenCalledTimes(1));
    const address = opened.mock.calls[0]![0];
    const message = decodeURIComponent(address);
    expect(message).toContain("EGP 3,600");
    // The number the owner searches for, from the server, in the message.
    expect(message).toContain("Order: 1052");
  });

  it("writes one order number, the same in the message and on the page", async () => {
    /*
     * The fault this test exists for, found by looking at the page.
     *
     * The waiting panel said "order 1,000" while the message it had just
     * composed said "1000". The owner searches his queue for what the
     * student read out to him, so the two have to be the same string — and
     * an order number is an identifier, never a quantity with separators.
     */
    const opened = openStub();
    mockApi({ user: USER, quotes: [NO_COUPON] });
    const user = userEvent.setup();
    renderCourse("en");

    await user.click(await screen.findByRole("button", { name: /Continue on WhatsApp/ }));
    await waitFor(() => expect(opened).toHaveBeenCalledTimes(1));

    const message = decodeURIComponent(opened.mock.calls[0]![0]);
    expect(message).toContain("Order: 1052");

    const panel = await screen.findByText(/1052/);
    expect(panel.textContent).toContain("1052");
    // And never the grouped form, in either place.
    expect(message).not.toContain("1,052");
    expect(document.body.textContent).not.toContain("1,052");
  });

  it("opens nothing when the transfer could not be recorded", async () => {
    const opened = openStub();
    mockApi({ user: USER, quotes: [NO_COUPON], instapayFails: true });
    const user = userEvent.setup();
    renderCourse("en");

    await screen.findByRole("button", { name: /Continue on WhatsApp/ });
    await user.click(screen.getByRole("button", { name: /Continue on WhatsApp/ }));

    /*
     * No WhatsApp, and the page says so.
     *
     * The order number is the only thing joining a bank statement to this
     * queue, so a message quoting one the server has never heard of is worse
     * than no message: the owner searches, finds nothing, and the student is
     * sure they have paid.
     */
    await screen.findByText(en.course.pay.trouble);
    expect(opened).not.toHaveBeenCalled();
  });
});

/* -- paying ---------------------------------------------------------------- */

describe("the ways to pay", () => {
  it("offers no card button while no provider is connected", async () => {
    mockApi();
    renderCourse("en");

    // The owner's switch is on in the fixture. The server still says no,
    // because there is nothing behind the switch, and a card button that no
    // server can charge is worse than none: somebody fills in the form first.
    await screen.findByRole("img", { name: "Total: EGP 4,000" });
    expect(screen.queryByText("Bank card")).not.toBeInTheDocument();
    expect(screen.getByText("InstaPay")).toBeVisible();
  });

  it("does not ask which way, when there is only one", async () => {
    mockApi();
    renderCourse("en");

    await screen.findByText("InstaPay");
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
  });

  it("does not offer InstaPay with no number to open", async () => {
    mockApi({ settings: { ...SETTINGS, whatsappNumber: null } });
    renderCourse("en");

    /*
     * It used to say the course was closed here, which was the page
     * guessing: a missing number is the owner part-way through setting the
     * payment up, not a decision about new students. The switch is on and
     * the button would open a message to nobody, so no button is drawn —
     * and the page says which of the two it is.
     */
    expect(await screen.findByText("We are setting the payment up.")).toBeVisible();
    expect(screen.queryByText("InstaPay")).not.toBeInTheDocument();
  });

  it("says the course is closed when enrolment is shut", async () => {
    mockApi({ offer: { ...LAUNCH_OFFER, isEnrollmentOpen: false } });
    renderCourse("en");

    expect(
      await screen.findByText("The course is closed for new students just now."),
    ).toBeVisible();
    expect(screen.queryByRole("button", { name: /Continue on WhatsApp/ })).not.toBeInTheDocument();
  });

  it("leaves out every figure when no price is set", async () => {
    mockApi({
      offer: { ...LAUNCH_OFFER, priceCents: 0, fullPriceCents: 0, offerIsRunning: false },
    });
    renderCourse("en");

    expect(await screen.findByText("The price is not set yet.")).toBeVisible();
    expect(screen.queryByRole("img", { name: /^Total:/ })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Discount code")).not.toBeInTheDocument();
    // The rest of the page is untouched: the lessons are still worth reading.
    expect(screen.getByRole("heading", { name: "Introduction" })).toBeInTheDocument();
  });
});

describe("the one button that asks for an account", () => {
  it("sends a visitor to sign up, and brings them back to the price", async () => {
    mockApi();
    const user = userEvent.setup();
    renderCourse("en");

    await user.click(await screen.findByRole("button", { name: /Create an account and pay/ }));

    expect(await screen.findByText("the sign-up form")).toBeInTheDocument();
    expect(screen.getByTestId("address")).toHaveTextContent(
      "/en/register?next=%2Fen%2Fcourse%23pay",
    );
  });

  it("asks an unconfirmed address to confirm it first", async () => {
    mockApi({ user: { ...USER, emailVerified: false } });
    const user = userEvent.setup();
    renderCourse("en");

    await user.click(await screen.findByRole("button", { name: /Confirm your email first/ }));
    expect(await screen.findByText("confirm your address")).toBeInTheDocument();
  });

  it("tells a confirmed account which address the course will open on", async () => {
    mockApi({ user: USER });
    renderCourse("en");

    expect(await screen.findByText("student@example.com")).toBeVisible();
    expect(screen.getByRole("button", { name: /Continue on WhatsApp/ })).toBeVisible();
  });
});

/* -- somebody who already has it ------------------------------------------- */

describe("a student who has bought the course", () => {
  it("is not sold it again", async () => {
    mockApi({ user: { ...USER, isEnrolled: true } });
    renderCourse("en");

    expect(await screen.findByRole("heading", { name: "You have the course." })).toBeVisible();

    // No doors, no coupon box, no price, no bar.
    expect(screen.queryByRole("button", { name: /^Play: / })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Discount code")).not.toBeInTheDocument();
    expect(screen.queryByRole("img", { name: /^Total:/ })).not.toBeInTheDocument();
    expect(screen.queryByText("InstaPay")).not.toBeInTheDocument();
  });

  it("is offered the lessons instead", async () => {
    mockApi({ user: { ...USER, isEnrolled: true } });
    renderCourse("en");

    const links = await screen.findAllByRole("link", { name: "Continue learning" });
    for (const link of links) expect(link).toHaveAttribute("href", "/en/learn");
    expect(screen.queryByRole("link", { name: "Join the course" })).not.toBeInTheDocument();
  });

  it("still sees what is in the course", async () => {
    mockApi({ user: { ...USER, isEnrolled: true } });
    renderCourse("en");

    expect(await screen.findByText("The brief")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Introduction" })).toBeInTheDocument();
  });
});

/* -- the tab and the shared link ------------------------------------------- */

describe("what the page tells a search engine and a shared link", () => {
  it("writes the title and the description in this language", async () => {
    mockApi();
    renderCourse("ar");

    await waitFor(() => expect(document.title).toBe("الكورس"));
    expect(document.head.querySelector('meta[name="description"]')).toHaveAttribute(
      "content",
      expect.stringContaining("اتفرج"),
    );
    expect(document.head.querySelector('meta[property="og:title"]')).toHaveAttribute(
      "content",
      "الكورس",
    );
  });
});

/* -- the one thing the chrome does differently here ------------------------ */

describe("the page's own anchors", () => {
  it("gives the lessons and the price somewhere to land", async () => {
    mockApi();
    renderCourse("en");

    await screen.findByRole("heading", { level: 1 });
    expect(document.getElementById("lessons")).not.toBeNull();
    expect(document.getElementById("pay")).not.toBeNull();
  });
});

/* -- a course with nothing free in it -------------------------------------- */

describe("when no lesson is marked free", () => {
  it("shows the trailer in one wide door, with something to press", async () => {
    mockApi({ outline: NOTHING_FREE, home: HOME });
    renderCourse("en");

    const door = await screen.findByRole("region", { name: "A look at the course" });
    expect(door).toBeInTheDocument();
    expect(within(door).getByRole("button", { name: "Play the trailer" })).toBeInTheDocument();
  });

  it("shows the still with nothing to press when there is no film", async () => {
    mockApi({
      outline: NOTHING_FREE,
      home: { trailerSrc: null, trailerPosterSrc: HOME.trailerPosterSrc },
    });
    renderCourse("en");

    const door = await screen.findByRole("region", { name: "A look at the course" });
    /* A play button over a still with no film behind it is a button that can
       only disappoint, and only after it has been pressed. */
    expect(within(door).queryByRole("button")).not.toBeInTheDocument();
    expect(within(door).getByRole("img", { name: "A still from the course" })).toBeInTheDocument();
  });

  it("draws no films section at all when there is neither", async () => {
    mockApi({ outline: NOTHING_FREE, home: { trailerSrc: null, trailerPosterSrc: null } });
    renderCourse("en");

    await screen.findAllByText("What you will make");
    expect(screen.queryByRole("region", { name: "A look at the course" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Watch for free" })).not.toBeInTheDocument();
  });

  it("promises no free lessons in the sentence at the top", async () => {
    mockApi({ outline: NOTHING_FREE, home: HOME });
    renderCourse("en");

    expect(
      await screen.findByText(
        "From your first prompt to a finished commercial you can hand to a client.",
      ),
    ).toBeVisible();
    expect(screen.queryByText(/for free before you pay/u)).not.toBeInTheDocument();
  });
});

/* -- his words, his order -------------------------------------------------- */

describe("the modules, as the owner wrote them", () => {
  it("shows his own sentence under a module, and none where he wrote none", async () => {
    mockApi();
    renderCourse("en");

    expect(
      await screen.findByText("What the programme is, and how to get the most from it."),
    ).toBeVisible();

    /* The second module has no sentence. The built-in list's second entry
       must not be borrowed for it. */
    const second = screen.getByRole("heading", { name: "AI Fundamentals" });
    const card = second.closest("li");
    expect(card).not.toBeNull();
    expect(card?.textContent).not.toContain("Understand");
  });

  it("numbers the modules from 00, in his order", async () => {
    mockApi();
    renderCourse("en");

    await screen.findAllByText("What you will make");
    const numbers = [...document.querySelectorAll(".cp-number")].map((e) => e.textContent);
    expect(numbers).toEqual(["00", "01"]);
  });

  it("gives every name he typed its own direction", async () => {
    mockApi();
    renderCourse("ar");

    const heading = await screen.findByRole("heading", { name: "Introduction" });
    expect(heading).toHaveAttribute("dir", "auto");
    /* And the lesson rows, which are his words too. His course mixes "AI
       Tools" with Arabic names and the page's own direction is no guide. */
    const rows = [...document.querySelectorAll(".cp-lessons bdi")];
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) expect(row).toHaveAttribute("dir", "auto");
  });

  it("never cuts a lesson name short", async () => {
    mockApi();
    renderCourse("en");

    await screen.findAllByText("What you will make");
    for (const row of document.querySelectorAll(".cp-lessons bdi")) {
      /* The design's own stylesheet ends these in an ellipsis, and the
         design's names are three words chosen to fit. His are whatever he
         typed. */
      expect(row.className).not.toContain("truncate");
    }
  });

  it("shows a module with no lessons as a name and a sentence, and nothing else", async () => {
    mockApi({ outline: NOTHING_FREE, home: HOME });
    renderCourse("en");

    const second = await screen.findByRole("heading", { name: "AI Fundamentals" });
    const card = second.closest("li");
    expect(card?.querySelector(".cp-lessons")).toBeNull();
    expect(card?.querySelector(".cp-more")).toBeNull();
  });
});

/* -- open for business, with no till --------------------------------------- */

describe("when enrolment is open and no way to pay is ready", () => {
  /** InstaPay switched off, no card provider: the state the owner found. */
  const NO_WAY = { ...SETTINGS, isInstapayOn: false, cardPaymentAvailable: false };

  it("says the payment is being set up, not that the course is closed", async () => {
    mockApi({ settings: NO_WAY });
    renderCourse("en");

    expect(await screen.findByText("We are setting the payment up.")).toBeVisible();
    expect(
      screen.queryByText("The course is closed for new students just now."),
    ).not.toBeInTheDocument();
  });

  it("offers whichever ways of reaching him are filled in", async () => {
    mockApi({ settings: { ...NO_WAY, supportEmail: "hello@example.com" } });
    renderCourse("en");

    await screen.findByText("We are setting the payment up.");
    expect(screen.getByRole("link", { name: "WhatsApp" })).toHaveAttribute(
      "href",
      "https://wa.me/201000000000",
    );
    expect(screen.getByRole("link", { name: "Email" })).toHaveAttribute(
      "href",
      "mailto:hello@example.com",
    );
  });

  it("leaves out a way he has not filled in", async () => {
    mockApi({ settings: { ...NO_WAY, supportEmail: null } });
    renderCourse("en");

    await screen.findByText("We are setting the payment up.");
    expect(screen.getByRole("link", { name: "WhatsApp" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Email" })).not.toBeInTheDocument();
  });

  it("says a plainer thing when there is no way of reaching him either", async () => {
    mockApi({ settings: { ...NO_WAY, whatsappNumber: null, supportEmail: null } });
    renderCourse("en");

    expect(
      await screen.findByText("Enrolment is open — payment opens here shortly."),
    ).toBeVisible();
    expect(document.querySelector(".cp-reach")).toBeNull();
  });

  it("still says closed when the owner has actually closed enrolment", async () => {
    /* The distinction the whole change is about: one is a gap in the setting
       up, the other is his decision. */
    mockApi({ offer: { ...LAUNCH_OFFER, isEnrollmentOpen: false } });
    renderCourse("en");

    expect(
      await screen.findByText("The course is closed for new students just now."),
    ).toBeVisible();
    expect(screen.queryByText("We are setting the payment up.")).not.toBeInTheDocument();
  });
});

/* Keeps `within` honest about being imported for a reason. */
void within;
