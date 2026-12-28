import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Footer } from "../src/components/layout/Footer";
import { Navbar } from "../src/components/layout/Navbar";
import { AuthProvider } from "../src/features/auth/AuthProvider";
import { OfferProvider } from "../src/features/offer/OfferProvider";
import { ThemeProvider } from "../src/features/theme/ThemeProvider";
import type { Lang } from "../src/i18n/lang";
import { resetRefreshState } from "../src/lib/api";
import { WithLanguage } from "./helpers/i18n";
import { isOfferRequest, offerResponse } from "./helpers/offer";

/** Both states of the bar: a visitor, and someone signed in. */

const USER = {
  id: "u1",
  name: "Youssef Hassan",
  email: "youssef@example.com",
  avatarUrl: null,
  role: "STUDENT",
  emailVerified: true,
  isEnrolled: false,
};

/** The same account, having bought the course. */
const LEARNER = { ...USER, isEnrolled: true };

/** What the owner has saved in Settings, when a test wants him to have. */
type Contacts = Partial<{
  whatsappNumber: string | null;
  supportEmail: string | null;
  socials: { platform: string; url: string; isVisible: boolean }[];
}>;

function mockSession(user: typeof USER | null, contacts: Contacts | null = null) {
  vi.stubGlobal(
    "fetch",
    vi.fn((input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;

      // The bar states the launch price, which it now reads from the server.
      if (isOfferRequest(input)) return Promise.resolve(offerResponse());

      if (url.includes("/api/site")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              home: {},
              settings: {
                whatsappNumber: null,
                supportEmail: null,
                socials: [],
                ...(contacts ?? {}),
              },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        );
      }

      if (url.endsWith("/auth/me") && user) {
        return Promise.resolve(
          new Response(JSON.stringify(user), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        );
      }
      return Promise.resolve(
        new Response(JSON.stringify({ error: { code: "UNAUTHENTICATED", message: "no" } }), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        }),
      );
    }),
  );
}

function renderChrome(lang: Lang = "en", at = `/${lang}`) {
  return render(
    <MemoryRouter initialEntries={[at]}>
      <ThemeProvider>
        <WithLanguage lang={lang}>
          <AuthProvider>
            {/*
              The price comes from the server now, and `SiteLayout` is what
              puts this provider around the bar in the real application.
              Rendering the bar on its own without it is what a page would
              look like before the answer arrives: correct, and silent about
              the figures.
            */}
            <OfferProvider>
              <Navbar />
              <Footer aboveBar={false} />
            </OfferProvider>
            <Routes>
              <Route path="/:lang" element={<p>home</p>} />
              <Route path="/:lang/login" element={<p>sign in</p>} />
              <Route path="/:lang/account" element={<p>account</p>} />
            </Routes>
          </AuthProvider>
        </WithLanguage>
      </ThemeProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  resetRefreshState();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the bar, signed out", () => {
  beforeEach(() => mockSession(null));

  it("offers sign in, enrol, and both switches", async () => {
    renderChrome("en");

    expect(await screen.findAllByRole("link", { name: "Sign in" })).not.toHaveLength(0);
    expect(screen.getAllByRole("link", { name: "Enrol now" })).not.toHaveLength(0);
    expect(screen.getAllByRole("link", { name: "العربية" })).not.toHaveLength(0);
    expect(screen.getAllByRole("switch", { name: "Dark theme" })).not.toHaveLength(0);
  });

  it("shows no account menu", async () => {
    renderChrome("en");
    await screen.findAllByRole("link", { name: "Sign in" });

    expect(screen.queryByRole("button", { name: /My account/ })).not.toBeInTheDocument();
  });

  it("states the launch offer without linking anywhere", async () => {
    renderChrome("en");

    const strip = await screen.findByText(/Launch offer/);
    expect(strip).toHaveTextContent("EGP 4,000");
    expect(strip).toHaveTextContent("6,000");
    expect(strip).toHaveTextContent("for the first 50 students");
    expect(within(strip.closest("div")!).queryByRole("link")).not.toBeInTheDocument();
  });

  it("writes the offer in Arabic with Western digits", async () => {
    renderChrome("ar");

    const strip = await screen.findByText(/عرض الإطلاق/);
    expect(strip).toHaveTextContent("4,000 جنيه");
    expect(strip).toHaveTextContent("لأول 50 مشترك");
    expect(strip.textContent).not.toMatch(/[\u0660-\u0669]/);
  });

  it("names the four sections in the bar and the fifth in the phone menu", async () => {
    const user = userEvent.setup();
    renderChrome("en");

    await screen.findAllByRole("link", { name: "Sign in" });
    for (const label of ["Gallery", "Instructor", "Pricing"]) {
      expect(screen.getAllByRole("link", { name: label })).not.toHaveLength(0);
    }

    await user.click(screen.getByRole("button", { name: "Menu" }));
    expect(screen.getAllByRole("link", { name: "FAQ" })).not.toHaveLength(0);
  });
});

describe("the curriculum menu", () => {
  beforeEach(() => mockSession(null));

  it("opens on the button and lists the eight modules", async () => {
    const user = userEvent.setup();
    renderChrome("en");

    const button = await screen.findByRole("button", { name: /Curriculum/ });
    expect(button).toHaveAttribute("aria-expanded", "false");

    await user.click(button);
    expect(button).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("AI Video Production")).toBeInTheDocument();
    expect(screen.getByText("8 modules, from the basics to your first client")).toBeInTheDocument();
  });

  it("closes on Escape and gives focus back to the button", async () => {
    const user = userEvent.setup();
    renderChrome("en");

    const button = await screen.findByRole("button", { name: /Curriculum/ });
    await user.click(button);
    expect(screen.getByText("AI Video Production")).toBeInTheDocument();

    await user.keyboard("{Escape}");

    await waitFor(() => expect(button).toHaveAttribute("aria-expanded", "false"));
    expect(screen.queryByText("AI Video Production")).not.toBeInTheDocument();
    expect(button).toHaveFocus();
  });

  it("closes on a click outside", async () => {
    const user = userEvent.setup();
    renderChrome("en");

    const button = await screen.findByRole("button", { name: /Curriculum/ });
    await user.click(button);
    expect(screen.getByText("AI Video Production")).toBeInTheDocument();

    await user.click(document.body);
    await waitFor(() => expect(screen.queryByText("AI Video Production")).not.toBeInTheDocument());
  });

  it("is in Arabic on an Arabic page", async () => {
    const user = userEvent.setup();
    renderChrome("ar");

    await user.click(await screen.findByRole("button", { name: /محتوى البرنامج/ }));
    expect(screen.getByText("إنتاج الفيديو بالذكاء الاصطناعي")).toBeInTheDocument();
  });
});

describe("the bar, signed in", () => {
  beforeEach(() => mockSession(USER));

  it("replaces the switches and sign-in with the account button", async () => {
    renderChrome("en");

    expect(await screen.findByRole("button", { name: /My account/ })).toBeInTheDocument();
    // Scoped to the bar, because the footer now says "My account" too and
    // this is about the bar's own controls.
    const bar = screen.getByRole("banner");
    expect(within(bar).queryByRole("link", { name: "Sign in" })).not.toBeInTheDocument();
    // Enrol stays.
    expect(within(bar).getAllByRole("link", { name: "Enrol now" })).not.toHaveLength(0);
  });

  /** The rule: the account is its email address and nothing else. */
  it("shows the email and never the name", async () => {
    const user = userEvent.setup();
    renderChrome("en");

    await user.click(await screen.findByRole("button", { name: /My account/ }));

    expect(screen.getByText("youssef@example.com")).toBeInTheDocument();
    expect(screen.queryByText(/Youssef/)).not.toBeInTheDocument();
    expect(screen.queryByText("YH")).not.toBeInTheDocument();
  });

  it("carries the language and theme switches inside the menu", async () => {
    const user = userEvent.setup();
    renderChrome("en");

    await user.click(await screen.findByRole("button", { name: /My account/ }));

    expect(screen.getByRole("link", { name: /Language/ })).toBeInTheDocument();
    expect(screen.getAllByRole("switch", { name: /Dark theme/ })).not.toHaveLength(0);
    expect(screen.getByRole("button", { name: /Sign out/ })).toBeInTheDocument();
  });

  /** The page does not exist yet, so the entry is left out rather than dead. */
  it("leaves Payments out", async () => {
    const user = userEvent.setup();
    renderChrome("en");

    await user.click(await screen.findByRole("button", { name: /My account/ }));
    expect(screen.queryByText("Payments")).not.toBeInTheDocument();
  });
});

describe("the footer", () => {
  beforeEach(() => mockSession(null));

  it("names the columns that have somewhere to go", async () => {
    renderChrome("en");

    expect(await screen.findByRole("navigation", { name: "Course" })).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Help" })).toBeInTheDocument();
  });

  /** No way of reaching him has an address yet, so the row is not drawn. */
  it("leaves out the contact row until the addresses exist", async () => {
    renderChrome("en");

    await screen.findByRole("navigation", { name: "Course" });
    expect(screen.queryByRole("link", { name: "Instagram" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "WhatsApp" })).not.toBeInTheDocument();
  });

  /**
   * All six come from the dashboard Settings and nowhere else.
   *
   * There used to be a built-in list in `config/site.ts` holding four nulls,
   * which drew nothing and so looked harmless — until the lesson page read
   * its WhatsApp number from it and never had one. Facebook could be saved
   * and was never drawn at all.
   */
  it("draws WhatsApp, the email address and the four accounts, in order", async () => {
    mockSession(null, {
      whatsappNumber: "+20 100 000 0000",
      supportEmail: "hello@example.com",
      socials: [
        { platform: "FACEBOOK", url: "https://facebook.com/fayed", isVisible: true },
        { platform: "INSTAGRAM", url: "https://instagram.com/fayed", isVisible: true },
        { platform: "YOUTUBE", url: "https://youtube.com/@fayed", isVisible: true },
      ],
    });
    renderChrome("en");

    const whatsapp = await screen.findByRole("link", { name: "WhatsApp" });
    expect(whatsapp).toHaveAttribute("href", "https://wa.me/201000000000");
    expect(screen.getByRole("link", { name: "Email" })).toHaveAttribute(
      "href",
      "mailto:hello@example.com",
    );
    expect(screen.getByRole("link", { name: "Facebook" })).toHaveAttribute(
      "href",
      "https://facebook.com/fayed",
    );
    // TikTok was not filled in, so it is not drawn.
    expect(screen.queryByRole("link", { name: "TikTok" })).not.toBeInTheDocument();

    /* The design's order, not the order the server happened to send: the row
       has a shape, and adding an account should not shuffle it. */
    const row = whatsapp.parentElement;
    expect([...(row?.children ?? [])].map((a) => a.getAttribute("aria-label"))).toEqual([
      "WhatsApp",
      "Email",
      "Instagram",
      "YouTube",
      "Facebook",
    ]);
  });

  it("draws nothing for an account saved with a placeholder address", async () => {
    /* The seed writes "#". A circle that goes nowhere looks like the real
       thing until somebody presses it. */
    mockSession(null, {
      socials: [{ platform: "TIKTOK", url: "#", isVisible: true }],
    });
    renderChrome("en");

    await screen.findByRole("navigation", { name: "Course" });
    expect(screen.queryByRole("link", { name: "TikTok" })).not.toBeInTheDocument();
  });

  /**
   * The legal column used to be left out, because the three pages did not
   * exist. They do now, so it is drawn — and each link carries the language
   * being read, which is the thing config/site.ts holding bare paths could
   * not have done.
   */
  /**
   * The three policies, in the two places the approved layout puts them.
   *
   * The refund policy is a link somebody looks for before buying, so it sits
   * with the rest of the help; privacy and terms are small print and live in
   * the bottom row with the copyright. There is no "Policies" column any
   * more, which is why this asks for each by where it now is.
   */
  it("links the three policies, in this language", async () => {
    renderChrome("ar");

    const help = await screen.findByRole("navigation", { name: "المساعدة" });
    expect(within(help).getByRole("link", { name: "سياسة الاسترجاع" })).toHaveAttribute(
      "href",
      "/ar/refund",
    );

    const small = screen.getByRole("navigation", { name: "السياسات" });
    expect(within(small).getByRole("link", { name: "سياسة الخصوصية" })).toHaveAttribute(
      "href",
      "/ar/privacy",
    );
    expect(within(small).getByRole("link", { name: "شروط الاستخدام" })).toHaveAttribute(
      "href",
      "/ar/terms",
    );
    // And the refund policy is not repeated down there.
    expect(within(small).queryByRole("link", { name: "سياسة الاسترجاع" })).not.toBeInTheDocument();
  });

  it("points sign-in at the sign-in page, in this language", async () => {
    renderChrome("ar");

    const help = await screen.findByRole("navigation", { name: "المساعدة" });
    expect(within(help).getByRole("link", { name: "تسجيل الدخول" })).toHaveAttribute(
      "href",
      "/ar/login",
    );
  });

  /**
   * And it stops offering it to somebody who is already signed in.
   *
   * The row used to become "My account", pointing at the account page. There
   * is no account page now — what it showed is in the menu under the email
   * address, which signed-in readers already have in the bar — so the row is
   * simply not drawn. A "Sign in" link to somebody who is signed in worked;
   * it just took them to a page that sent them straight back out again.
   */
  it("offers no sign-in row to somebody signed in", async () => {
    mockSession(USER);
    renderChrome("en");

    const help = await screen.findByRole("navigation", { name: "Help" });
    await waitFor(() => {
      expect(within(help).queryByRole("link", { name: "Sign in" })).not.toBeInTheDocument();
    });
    expect(within(help).queryByRole("link", { name: "My account" })).not.toBeInTheDocument();
  });

  it("does the same in Arabic", async () => {
    mockSession(USER);
    renderChrome("ar");

    const help = await screen.findByRole("navigation", { name: "المساعدة" });
    await waitFor(() => {
      expect(
        within(help).queryByRole("link", { name: "تسجيل الدخول" }),
      ).not.toBeInTheDocument();
    });
    expect(within(help).queryByRole("link", { name: "حسابي" })).not.toBeInTheDocument();
  });

  /**
   * While the session is still unknown the visitor's wording stands.
   *
   * It is what nearly every reader wants, and a label that rewrites itself
   * after the page has settled is worse than one that was right all along.
   */
  it("says Sign in while the session is still being read", async () => {
    // A request that never comes back, so the provider stays in "loading".
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(() => undefined)));
    renderChrome("en");

    const help = await screen.findByRole("navigation", { name: "Help" });
    expect(within(help).getByRole("link", { name: "Sign in" })).toBeInTheDocument();
  });

  /**
   * A year is not a quantity. Running it through the number formatter, which
   * is what every other figure on the page needs, prints "2,026".
   */
  it("writes the year plainly, in Western digits, in both languages", async () => {
    const year = String(new Date().getFullYear());

    renderChrome("ar");
    const arabic = await screen.findByText(/كل الحقوق محفوظة/);
    expect(arabic).toHaveTextContent(year);
    expect(arabic.textContent).not.toMatch(/[\u0660-\u0669]/);
    expect(arabic.textContent).not.toContain(",");

    cleanup();

    renderChrome("en");
    const english = await screen.findByText(/All rights reserved/);
    expect(english).toHaveTextContent(year);
    expect(english.textContent).not.toContain(",");
  });
});

/**
 * The bar for somebody who has the course.
 *
 * Everything here is about what is *not* drawn. A student who has paid is
 * being shown a price, a count of remaining seats and a button to buy — three
 * answers to a question they have already answered — and on a phone the buy
 * bar covers the bottom 80px of every page while it does it.
 */
describe("the bar, for a student who has the course", () => {
  beforeEach(() => mockSession(LEARNER));

  it("says continue learning instead of enrol", async () => {
    renderChrome("en");

    const bar = await screen.findByRole("banner");
    expect(within(bar).getAllByRole("link", { name: "Continue learning" })).not.toHaveLength(0);
    expect(within(bar).queryByRole("link", { name: "Enrol now" })).not.toBeInTheDocument();
  });

  it("says it in Arabic too", async () => {
    renderChrome("ar");

    const bar = await screen.findByRole("banner");
    expect(within(bar).getAllByRole("link", { name: "كمّل التعلم" })).not.toHaveLength(0);
  });

  it("drops the green strip", async () => {
    renderChrome("en");

    await screen.findByRole("button", { name: /My account/ });
    expect(screen.queryByText(/Launch offer/)).not.toBeInTheDocument();
  });

  it("drops the phone buy bar, price and all", async () => {
    renderChrome("en");

    await screen.findByRole("button", { name: /My account/ });
    expect(screen.queryByText("EGP 4,000")).not.toBeInTheDocument();
    expect(screen.queryByText(/for the first 50 students/)).not.toBeInTheDocument();
  });

  it("still shows both of them to somebody who has not bought it", async () => {
    vi.unstubAllGlobals();
    mockSession(USER);
    renderChrome("en");

    expect(await screen.findByText(/Launch offer/)).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Enrol now" })).not.toHaveLength(0);
  });
});
