import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "../src/features/auth/AuthProvider";
import { OfferProvider } from "../src/features/offer/OfferProvider";
import { ThemeProvider } from "../src/features/theme/ThemeProvider";
import { ar } from "../src/i18n/ar";
import { en } from "../src/i18n/en";
import type { Lang } from "../src/i18n/lang";
import { resetRefreshState } from "../src/lib/api";
import { JoinPage } from "../src/pages/JoinPage";
import { BELOW_CARD_MINIMUM, NO_COUPON, REFUSED, SETTINGS, WITH_COUPON } from "./helpers/course";
import { WithLanguage } from "./helpers/i18n";
import { isOfferRequest, LAUNCH_OFFER, offerResponse } from "./helpers/offer";

/**
 * The join page: the account and the payment, in one press.
 *
 * Two rules sit under all of it. **The price is the server's**: a press that
 * finds a different one buys nothing. And **an account is never made twice**:
 * if it was made and the payment then failed, the next press only pays.
 */

const USER = {
  id: "u1",
  name: null as string | null,
  email: "nadia@example.com",
  avatarUrl: null,
  role: "STUDENT",
  emailVerified: true,
  isEnrolled: false,
};
type Student = typeof USER;

const BOTH = { ...SETTINGS, cardPaymentAvailable: true };

/** Every POST the page made, in order, with what it sent. */
let sent: { path: string; body: Record<string, unknown> }[] = [];

type Answer = { status: number; body: unknown };
const fail = (status: number, code: string): Answer => ({
  status,
  body: { error: { code, message: "no" } },
});

type Server = {
  user?: Student | null;
  settings?: unknown;
  offer?: typeof LAUNCH_OFFER;
  /** Served in turn; the last repeats. */
  quotes?: unknown[];
  register?: Answer;
  card?: Answer[];
  instapay?: Answer;
  waiting?: unknown;
  changeEmail?: Answer;
};

const LINK = { url: "https://checkout.xpay.app/c/1", orderNumber: 1000 };

function mockApi({
  user = null,
  settings = BOTH,
  offer = LAUNCH_OFFER,
  quotes = [NO_COUPON],
  register = { status: 201, body: { ...USER, emailVerified: false } },
  card = [{ status: 200, body: LINK }],
  instapay = {
    status: 200,
    body: { orderNumber: 1052, amountCents: 400_000, currency: "EGP", existing: false },
  },
  waiting = null,
  changeEmail,
}: Server = {}) {
  let session = user;
  let quote = 0;
  let cards = 0;

  vi.stubGlobal(
    "fetch",
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const path = url.replace(/^.*\/api/u, "");
      const answer = ({ status, body }: Answer) =>
        Promise.resolve(
          new Response(JSON.stringify(body), {
            status,
            headers: { "Content-Type": "application/json" },
          }),
        );

      if (init?.method === "POST") {
        const body = typeof init.body === "string" ? init.body : "{}";
        sent.push({ path, body: JSON.parse(body) as Record<string, unknown> });
      }

      if (isOfferRequest(input)) return Promise.resolve(offerResponse(offer));
      if (path.startsWith("/site")) return answer({ status: 200, body: { home: {}, settings } });
      if (path === "/checkout/quote") {
        const body = quotes[Math.min(quote, quotes.length - 1)];
        quote += 1;
        return answer({ status: 200, body });
      }
      if (path === "/checkout/card") {
        const reply = card[Math.min(cards, card.length - 1)] ?? fail(500, "NONE");
        cards += 1;
        return answer(reply);
      }
      if (path === "/checkout/instapay") return answer(instapay);
      if (path === "/checkout/waiting") return answer({ status: 200, body: { transfer: waiting } });
      if (path === "/auth/register") {
        if (register.status === 201) session = register.body as Student;
        return answer(register);
      }
      if (path === "/auth/change-email" && changeEmail) {
        if (changeEmail.status === 200) session = changeEmail.body as Student;
        return answer(changeEmail);
      }
      if (path === "/auth/logout") {
        session = null;
        return answer({ status: 200, body: { ok: true } });
      }
      if (path === "/auth/me" && session !== null) return answer({ status: 200, body: session });
      return answer(fail(401, "UNAUTHENTICATED"));
    }),
  );
}

const posted = (path: string) => sent.filter((one) => one.path === path);

/** Where the browser was sent, since jsdom cannot go. */
let left: string[] = [];
const realLocation = window.location;

function Address() {
  const { pathname, search } = useLocation();
  return <p data-testid="address">{`${pathname}${search}`}</p>;
}

function show(lang: Lang = "en") {
  return render(
    <MemoryRouter initialEntries={[`/${lang}/join`]}>
      <WithLanguage lang={lang}>
        <ThemeProvider>
          <AuthProvider>
            <OfferProvider>
              <Address />
              <Routes>
                <Route path="/:lang/join" element={<JoinPage />} />
                <Route path="*" element={null} />
              </Routes>
            </OfferProvider>
          </AuthProvider>
        </ThemeProvider>
      </WithLanguage>
    </MemoryRouter>,
  );
}

const payButton = () => screen.findByRole("button", { name: /^Pay EGP/ });

async function fill(user: ReturnType<typeof userEvent.setup>, email = USER.email) {
  await user.type(await screen.findByLabelText(en.auth.fields.email), email);
  await user.type(screen.getByLabelText(en.auth.fields.password), "a long password");
}

beforeEach(() => {
  sent = [];
  left = [];
  resetRefreshState();
  sessionStorage.clear();
  Object.defineProperty(window, "location", {
    configurable: true,
    value: {
      ...realLocation,
      origin: realLocation.origin,
      href: realLocation.href,
      assign: (to: string) => left.push(to),
    },
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  Object.defineProperty(window, "location", { configurable: true, value: realLocation });
});

describe("a visitor, in one press", () => {
  it("makes the account and goes on to pay", async () => {
    mockApi();
    show();
    const user = userEvent.setup();
    await fill(user);

    await user.click(await payButton());

    await waitFor(() => expect(left).toEqual([LINK.url]));
    expect(posted("/auth/register")).toEqual([
      { path: "/auth/register", body: { email: USER.email, password: "a long password" } },
    ]);
    // A code and a language, and never an amount.
    expect(posted("/checkout/card")[0]?.body).toEqual({ code: null, lang: "en" });
    // Confirming the address did not stand in the way.
    expect(screen.getByTestId("address")).toHaveTextContent("/en/join");
  });

  it("pays with Enter in the password box, too", async () => {
    mockApi();
    show();
    const user = userEvent.setup();
    await payButton();
    await fill(user);

    await user.keyboard("{Enter}");

    await waitFor(() => expect(left).toHaveLength(1));
  });

  it("asks the server for nothing until what is typed could be an account", async () => {
    mockApi();
    show();
    const user = userEvent.setup();
    await user.click(await payButton());

    expect(await screen.findByText(en.auth.validation.emailRequired)).toBeVisible();
    expect(screen.getByText(en.auth.validation.passwordTooShort)).toBeVisible();
    expect(posted("/auth/register")).toHaveLength(0);
    // The one the page opened with, and no other.
    expect(posted("/checkout/quote")).toHaveLength(1);
  });

  it("starts one payment however fast the button is pressed", async () => {
    mockApi();
    show();
    const user = userEvent.setup();
    await fill(user);

    const button = await payButton();
    button.click();
    button.click();

    await waitFor(() => expect(left).toHaveLength(1));
    expect(posted("/auth/register")).toHaveLength(1);
    expect(posted("/checkout/card")).toHaveLength(1);
  });

  it("never makes a second account when the payment fails after the first", async () => {
    mockApi({ card: [fail(502, "PROVIDER_UNREACHABLE"), { status: 200, body: LINK }] });
    show();
    const user = userEvent.setup();
    await fill(user);

    await user.click(await payButton());
    expect(await screen.findByText(en.join.pay.trouble)).toBeVisible();

    // Signed in, on the same page, with nothing to fill in again.
    expect(screen.getByText(USER.email)).toBeVisible();
    expect(screen.queryByLabelText(en.auth.fields.password)).toBeNull();

    await user.click(await payButton());
    await waitFor(() => expect(left).toHaveLength(1));
    expect(posted("/auth/register")).toHaveLength(1);
  });

  it("does not take over an address that has an account, and offers the way in", async () => {
    mockApi({ register: fail(409, "EMAIL_TAKEN") });
    show();
    const user = userEvent.setup();
    await fill(user);

    await user.click(await payButton());

    const way = await screen.findByRole("link", { name: en.auth.signUp.signInInstead });
    expect(way).toHaveAttribute("href", "/en/login?email=nadia%40example.com&next=%2Fen%2Fjoin");
    expect(posted("/checkout/card")).toHaveLength(0);
  });

  it("brings somebody who signs in back here", async () => {
    mockApi();
    show();
    expect(await screen.findByRole("link", { name: en.join.account.signIn })).toHaveAttribute(
      "href",
      "/en/login?next=%2Fen%2Fjoin",
    );
  });
});

describe("the price", () => {
  it("is the server's, with the launch it is part of", async () => {
    mockApi();
    show();
    expect(await screen.findByRole("img", { name: "You pay EGP 4,000" })).toBeInTheDocument();
    expect(screen.getByText("6,000")).toBeVisible();
    expect(await payButton()).toHaveAccessibleName("Pay EGP 4,000");
  });

  it("comes down with a code, on the card and on the button", async () => {
    mockApi({ quotes: [NO_COUPON, WITH_COUPON] });
    show();
    const user = userEvent.setup();
    await payButton();
    await user.click(screen.getByText(en.join.card.codeQuestion));
    await user.type(screen.getByLabelText(en.join.card.codeLabel), "fayed10");
    await user.click(screen.getByRole("button", { name: en.join.card.apply }));

    expect(await screen.findByText(/Code FAYED10: EGP 400 off/)).toBeVisible();
    expect(await payButton()).toHaveAccessibleName("Pay EGP 3,600");
    expect(posted("/checkout/quote").at(-1)?.body).toEqual({ code: "FAYED10" });
  });

  it("buys nothing, and makes nothing, on the press that finds it has changed", async () => {
    mockApi({ quotes: [NO_COUPON, WITH_COUPON, REFUSED, REFUSED] });
    show();
    const user = userEvent.setup();
    await fill(user);
    await user.click(screen.getByText(en.join.card.codeQuestion));
    await user.type(screen.getByLabelText(en.join.card.codeLabel), "FAYED10");
    await user.click(screen.getByRole("button", { name: en.join.card.apply }));
    await screen.findByText(/Code FAYED10/);

    // The last place on that code went to somebody else meanwhile.
    await user.click(await payButton());

    expect(await screen.findByText(en.join.pay.priceChanged)).toBeVisible();
    expect(screen.getByText(en.join.card.stopped)).toBeVisible();
    expect(await payButton()).toHaveAccessibleName("Pay EGP 4,000");
    expect(posted("/auth/register")).toHaveLength(0);
    expect(posted("/checkout/card")).toHaveLength(0);

    // Having seen it, he agrees to it.
    await user.click(await payButton());
    await waitFor(() => expect(left).toHaveLength(1));
  });
});

describe("when a payment is refused for a reason worth saying", () => {
  it.each([
    ["PAYMENT_WAITING", en.join.pay.waitingPayment],
    ["NO_SEATS_LEFT", en.join.pay.priceChanged],
  ])("%s", async (code, said) => {
    mockApi({ user: USER, card: [fail(409, code)] });
    show();
    await userEvent.setup().click(await screen.findByRole("button", { name: /^Pay EGP/ }));
    expect(await screen.findByText(said)).toBeVisible();
  });
});

describe("paying by InstaPay", () => {
  function openStub(opens = true) {
    const opened = vi.fn((address: string) => {
      void address;
      return opens ? ({} as Window) : null;
    });
    vi.stubGlobal("open", opened);
    return opened;
  }

  it("shows where to send the money, and only then WhatsApp", async () => {
    const opened = openStub();
    mockApi({ user: USER });
    show();
    const user = userEvent.setup();
    await user.click(await screen.findByRole("radio", { name: /InstaPay/ }));
    await user.click(screen.getByRole("button", { name: en.join.pay.payInstapay }));

    // The two steps, in order. Nothing says the transfer has arrived.
    const [send, picture] = await screen.findAllByRole("listitem");
    expect(send).toHaveTextContent("Transfer EGP 4,000");
    expect(send).toHaveTextContent("fayed@instapay");
    expect(picture).toHaveTextContent(/picture of the transfer/);
    expect(opened).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: en.join.waiting.open }));
    expect(opened).toHaveBeenCalledTimes(1);
  });

  it("lets him change his mind and pay by card", async () => {
    mockApi({ user: USER, waiting: { orderNumber: 1040, amountCents: 400_000, currency: "EGP" } });
    show();
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: en.join.waiting.otherWay }));
    expect(await screen.findByRole("radio", { name: /Card/i })).toBeInTheDocument();
  });

  it("opens WhatsApp at once, with the order in it, when there is no address to show", async () => {
    const opened = openStub();
    mockApi({ user: USER, settings: { ...BOTH, instapayHandle: null } });
    show();
    const user = userEvent.setup();
    await user.click(await screen.findByRole("radio", { name: /InstaPay/ }));
    await user.click(screen.getByRole("button", { name: en.join.pay.payInstapay }));

    expect(await screen.findByText(en.join.waiting.heading)).toBeVisible();
    expect(opened).toHaveBeenCalledTimes(1);
    const message = decodeURIComponent(opened.mock.calls[0]![0]);
    expect(message).toContain("Order: 1052");
    expect(message).toContain("EGP 4,000");
    expect(message).toContain(USER.email);

    // One order number, written one way, and no second way to pay.
    expect(screen.getByText(/Order 1052/)).toBeVisible();
    expect(screen.queryByRole("radio")).toBeNull();
    // And this page did not go to WhatsApp as well.
    expect(window.location.href).toBe(realLocation.href);
  });

  it("opens nothing when the request could not be written down", async () => {
    const opened = openStub();
    mockApi({ user: USER, instapay: fail(503, "INSTAPAY_NOT_AVAILABLE") });
    show();
    const user = userEvent.setup();
    await user.click(await screen.findByRole("radio", { name: /InstaPay/ }));
    await user.click(screen.getByRole("button", { name: en.join.pay.payInstapay }));

    expect(await screen.findByText(en.join.pay.trouble)).toBeVisible();
    expect(opened).not.toHaveBeenCalled();
  });

  it("remembers a transfer from an earlier visit", async () => {
    mockApi({ user: USER, waiting: { orderNumber: 1040, amountCents: 400_000, currency: "EGP" } });
    show();

    expect(await screen.findByText(/Order 1040/)).toBeVisible();
    expect(screen.queryByRole("button", { name: /^Pay EGP/ })).toBeNull();
  });
});

describe("somebody signed in", () => {
  it("sees the address and only has to pay", async () => {
    mockApi({ user: USER });
    show();
    expect(await screen.findByText(USER.email)).toBeVisible();
    expect(screen.queryByLabelText(en.auth.fields.email)).toBeNull();
  });

  it("is sent to his lessons when he already has the course", async () => {
    mockApi({ user: { ...USER, isEnrolled: true } });
    show();
    await waitFor(() => expect(screen.getByTestId("address")).toHaveTextContent("/en/learn"));
  });

  it("gets the form back when a confirmed address is not the one he wants", async () => {
    mockApi({ user: USER });
    show();
    await userEvent.setup().click(await screen.findByRole("button", { name: en.join.account.change }));
    expect(await screen.findByLabelText(en.auth.fields.email)).toBeVisible();
  });

  it("corrects an address nobody has confirmed, and keeps the account", async () => {
    const right = "nadia.right@example.com";
    mockApi({
      user: { ...USER, emailVerified: false },
      changeEmail: { status: 200, body: { ...USER, email: right, emailVerified: false } },
    });
    show();
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: en.join.account.change }));

    const box = screen.getByLabelText(en.join.changeEmail.email);
    await user.clear(box);
    await user.type(box, right);
    await user.type(screen.getByLabelText(en.join.changeEmail.password), "a long password");
    await user.click(screen.getByRole("button", { name: en.join.changeEmail.save }));

    expect(await screen.findByText(right)).toBeVisible();
    expect(posted("/auth/change-email")).toHaveLength(1);
    expect(posted("/auth/logout")).toHaveLength(0);
  });

  it("says a wrong password is wrong, and stays signed in", async () => {
    mockApi({ user: { ...USER, emailVerified: false }, changeEmail: fail(403, "WRONG_PASSWORD") });
    show();
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: en.join.account.change }));
    await user.type(screen.getByLabelText(en.join.changeEmail.password), "not it");
    await user.click(screen.getByRole("button", { name: en.join.changeEmail.save }));

    expect(await screen.findByText(en.join.changeEmail.wrongPassword)).toBeVisible();
  });
});

describe("when nobody can buy", () => {
  it.each([
    ["no price", { offer: { ...LAUNCH_OFFER, priceCents: 0, fullPriceCents: 0 } }, "noPrice"],
    ["enrolment closed", { offer: { ...LAUNCH_OFFER, isEnrollmentOpen: false } }, "closed"],
    [
      "no way to pay",
      { settings: { ...SETTINGS, isInstapayOn: false, supportEmail: "m@example.com" } },
      "settingUp",
    ],
  ] as const)("says why, with the owner's contacts: %s", async (_name, server, key) => {
    mockApi(server);
    show();

    expect(await screen.findByRole("heading", { name: en.join.notNow[key] })).toBeVisible();
    expect(screen.getByRole("link", { name: "WhatsApp" })).toBeVisible();
    expect(screen.queryByLabelText(en.auth.fields.password)).toBeNull();
  });

  it("offers only the ways to pay that are on", async () => {
    mockApi({ settings: SETTINGS });
    show();
    expect(await screen.findByRole("radio", { name: /InstaPay/ })).toBeChecked();
    expect(screen.queryByRole("radio", { name: /Card/ })).toBeNull();
  });
});

describe("in Arabic", () => {
  it("is all in Arabic", async () => {
    mockApi();
    show("ar");
    expect(await screen.findByRole("button", { name: "ادفع 4,000 جنيه" })).toBeVisible();
    expect(screen.getByRole("heading", { level: 1, name: ar.join.heading })).toBeVisible();
    expect(screen.getByRole("radio", { name: /كارت بنكي/ })).toBeChecked();
  });
});

describe("a bill too small for a card", () => {
  /*
   * XPay refuses anything under EGP 50, and a coupon can easily take the
   * price under it. The buyer used to be offered the card anyway and told
   * only "it did not go through", with nothing to say that the amount rather
   * than the card was the problem.
   *
   * The server decides this and sends its verdict with the quote, so these
   * tests feed the verdict rather than a price for the page to judge.
   */
  const applyCode = async (user: ReturnType<typeof userEvent.setup>, code: string) => {
    await user.click(screen.getByText(en.join.card.codeQuestion));
    await user.type(screen.getByLabelText(en.join.card.codeLabel), code);
    await user.click(screen.getByRole("button", { name: en.join.card.apply }));
  };

  it("stops offering the card, and says why", async () => {
    mockApi({ quotes: [NO_COUPON, BELOW_CARD_MINIMUM] });
    show();
    const user = userEvent.setup();
    await payButton();
    await applyCode(user, "NEARLYFREE");

    await waitFor(() => {
      expect(screen.getByText(en.join.pay.cardTooSmall("EGP 50"))).toBeVisible();
    });
    expect(screen.queryByRole("radio", { name: new RegExp(en.join.pay.card.name) })).toBeNull();
  });

  it("leaves InstaPay, which has no such floor", async () => {
    mockApi({ quotes: [NO_COUPON, BELOW_CARD_MINIMUM] });
    show();
    const user = userEvent.setup();
    await payButton();
    await applyCode(user, "NEARLYFREE");

    // There is still a way to pay, which is the whole reason the card can be
    // withdrawn rather than left to fail at XPay. The button stops saying
    // "Pay EGP ..." at the same moment, so it is found by its new name.
    expect(
      await screen.findByRole("button", { name: en.join.pay.payInstapay }),
    ).toBeVisible();
  });

  it("says it in Arabic too", async () => {
    mockApi({ quotes: [NO_COUPON, BELOW_CARD_MINIMUM] });
    show("ar");
    const user = userEvent.setup();
    // `payButton` reads the English label, so wait on the Arabic page's own.
    await screen.findByText(ar.join.card.codeQuestion);
    await user.click(screen.getByText(ar.join.card.codeQuestion));
    await user.type(screen.getByLabelText(ar.join.card.codeLabel), "NEARLYFREE");
    await user.click(screen.getByRole("button", { name: ar.join.card.apply }));

    await waitFor(() => {
      // Arabic keeps Latin digits on this site (ar-EG-u-nu-latn), so the
      // figure reads "50 جنيه" and not "٥٠ جنيه".
      expect(screen.getByText(ar.join.pay.cardTooSmall("50 جنيه"))).toBeVisible();
    });
  });

  it("keeps the card, and changes its advice, when there is no other way", async () => {
    // InstaPay off, so withdrawing the card would leave the page nothing to
    // offer and no room to say why — the buyer would be told enrolment was
    // being set up, which is not what happened.
    mockApi({
      quotes: [NO_COUPON, BELOW_CARD_MINIMUM],
      settings: { ...BOTH, isInstapayOn: false, instapayHandle: null },
    });
    show();
    const user = userEvent.setup();
    await payButton();
    await applyCode(user, "NEARLYFREE");

    await waitFor(() => {
      expect(screen.getByText(en.join.pay.cardTooSmallNoOtherWay("EGP 50"))).toBeVisible();
    });
    // It does not point at InstaPay, which is not there to point at.
    expect(screen.queryByText(/pay by InstaPay instead/)).toBeNull();
  });

  it("keeps the card when the bill is big enough", async () => {
    mockApi({ quotes: [NO_COUPON, WITH_COUPON] });
    show();
    const user = userEvent.setup();
    await payButton();
    await applyCode(user, "FAYED10");

    expect(await payButton()).toHaveAccessibleName("Pay EGP 3,600");
    expect(screen.queryByText(/Card payment needs at least/)).toBeNull();
  });
});
