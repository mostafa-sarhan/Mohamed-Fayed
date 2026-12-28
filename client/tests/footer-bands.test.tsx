import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Footer } from "../src/components/layout/Footer";
import { AuthProvider } from "../src/features/auth/AuthProvider";
import { OfferProvider } from "../src/features/offer/OfferProvider";
import { ThemeProvider } from "../src/features/theme/ThemeProvider";
import type { Lang } from "../src/i18n/lang";
import { resetRefreshState } from "../src/lib/api";
import { WithLanguage } from "./helpers/i18n";
import { isOfferRequest, offerResponse } from "./helpers/offer";

/**
 * The four bands of the footer, as the approved layout draws them.
 *
 * The social row has `footer-socials.test.tsx` and the columns' links have
 * `navbar.test.tsx`; what is here is the shape — which band holds what, and
 * the two things in it that leave the site.
 */

type Settings = Partial<{
  whatsappNumber: string | null;
  supportEmail: string | null;
  socials: { platform: string; url: string; isVisible: boolean }[];
}>;

function mockSite(settings: Settings = {}) {
  vi.stubGlobal(
    "fetch",
    vi.fn((input: RequestInfo | URL) => {
      if (isOfferRequest(input)) return Promise.resolve(offerResponse());
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;

      if (url.includes("/api/site")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              home: {},
              settings: { whatsappNumber: null, supportEmail: null, socials: [], ...settings },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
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

function renderFooter(lang: Lang = "en", aboveBar = false) {
  return render(
    <MemoryRouter initialEntries={[`/${lang}`]}>
      <ThemeProvider>
        <WithLanguage lang={lang}>
          <AuthProvider>
            <OfferProvider>
              <Footer aboveBar={aboveBar} />
            </OfferProvider>
            <Routes>
              <Route path="/:lang" element={<p>home</p>} />
            </Routes>
          </AuthProvider>
        </WithLanguage>
      </ThemeProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  resetRefreshState();
  mockSite();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("the credit strip", () => {
  it("names the studio and goes to its site in a new tab", async () => {
    renderFooter("en");

    const credit = await screen.findByRole("link", { name: "Sarhan Tech" });
    expect(credit).toHaveAttribute("href", "https://sarhantech.mostafasarhan.tech/en");
    expect(credit).toHaveAttribute("target", "_blank");
    // `noopener` so the page it opens cannot reach back through `window.opener`.
    expect(credit.getAttribute("rel")).toContain("noopener");
    expect(screen.getByText("Designed and built by")).toBeInTheDocument();
  });

  /** The studio has an Arabic page, so an Arabic reader gets it. */
  it("goes to the Arabic page from an Arabic page", async () => {
    renderFooter("ar");

    expect(await screen.findByRole("link", { name: "Sarhan Tech" })).toHaveAttribute(
      "href",
      "https://sarhantech.mostafasarhan.tech/ar",
    );
    expect(screen.getByText("تصميم وتطوير")).toBeInTheDocument();
  });

  /**
   * No underline, in any state.
   *
   * The arrow moves instead. A hover underline cannot be read from jsdom,
   * which computes no stylesheet, so what is checked is the declaration the
   * design turns on it: `no-underline` resting and on hover both.
   */
  it("never underlines, and moves its arrow instead", async () => {
    renderFooter("en");

    const credit = await screen.findByRole("link", { name: "Sarhan Tech" });
    expect(credit.className).toContain("no-underline");
    expect(credit.className).toContain("hover:no-underline");

    const arrow = credit.querySelector("svg")!;
    expect(arrow.getAttribute("class")).toContain("group-hover:translate-x-px");
    // And it stays still for somebody who asked for less motion.
    expect(arrow.getAttribute("class")).toContain("motion-reduce:group-hover:translate-x-0");
  });

  /** On the green, in the green's own light text: one pair, both themes. */
  it("is drawn in the site's green", async () => {
    const { container } = renderFooter("en");
    await screen.findByRole("link", { name: "Sarhan Tech" });

    const strip = container.querySelector(".bg-accent")!;
    expect(strip.className).toContain("text-on-accent");
    expect(strip.contains(screen.getByText("Designed and built by"))).toBe(true);
  });
});

describe("the bottom row", () => {
  it("gives the theme switch and back-to-top equal round buttons with names", async () => {
    renderFooter("en");

    const top = await screen.findByRole("button", { name: /Back to top/i });
    const theme = screen.getByRole("switch", { name: /Dark theme/i });

    for (const button of [top, theme]) {
      expect(button.className).toContain("h-11");
      expect(button.className).toContain("w-11");
      expect(button.className).toContain("rounded-full");
    }
  });

  it("keeps the copyright and the small print together, away from the buttons", async () => {
    renderFooter("en");

    const small = await screen.findByRole("navigation", { name: "Legal" });
    expect(within(small).getByRole("link", { name: "Privacy Policy" })).toBeInTheDocument();
    expect(within(small).getByRole("link", { name: "Terms of Service" })).toBeInTheDocument();
    expect(screen.getByText(/All rights reserved/)).toBeInTheDocument();
  });

  /** There is no "Policies" column any more, and no third column. */
  it("leaves no third column in the links", async () => {
    renderFooter("en");

    await screen.findByRole("navigation", { name: "Course" });
    const columns = screen
      .getAllByRole("navigation")
      .map((nav) => nav.getAttribute("aria-label"));
    expect(columns).toEqual(["Course", "Help", "Legal"]);
  });
});

describe("the two link columns", () => {
  /** Four each, in the order the approved layout lists them. */
  it("keeps the order of both columns", async () => {
    mockSite({ whatsappNumber: "+20 100 000 0000" });
    renderFooter("en");

    const course = await screen.findByRole("navigation", { name: "Course" });
    expect(within(course).getAllByRole("link").map((a) => a.textContent)).toEqual([
      "Curriculum",
      "Gallery",
      "Instructor",
      "Pricing",
    ]);

    await waitFor(() => {
      const help = screen.getByRole("navigation", { name: "Help" });
      expect(within(help).getAllByRole("link").map((a) => a.textContent)).toEqual([
        "FAQ",
        "Contact us",
        "Refund policy",
        "Sign in",
      ]);
    });
  });
});

describe("contact us", () => {
  /*
   * Queried again inside the wait rather than once before it.
   *
   * The link is drawn before the settings arrive, and with no number yet it
   * is the questions link; when the number lands React swaps that element
   * for an anchor leaving the site. Holding the first element and asserting
   * on it afterwards reads a node that is no longer in the page — which is
   * how this test failed while the footer was right.
   */
  it("opens WhatsApp when Settings has a number", async () => {
    mockSite({ whatsappNumber: "+20 100 000 0000" });
    renderFooter("en");

    await waitFor(() => {
      expect(screen.getByRole("link", { name: "Contact us" })).toHaveAttribute(
        "href",
        "https://wa.me/201000000000",
      );
    });
    const contact = screen.getByRole("link", { name: "Contact us" });
    expect(contact).toHaveAttribute("target", "_blank");
    expect(contact.getAttribute("rel")).toContain("noopener");
  });

  /** No number saved: the questions, which is where it used to go anyway. */
  it("goes to the questions when there is no number", async () => {
    renderFooter("en");

    expect(await screen.findByRole("link", { name: "Contact us" })).toHaveAttribute(
      "href",
      "/en#faq",
    );
  });

  /**
   * A number the owner typed in a shape `wa.me` cannot take.
   *
   * The same rule the contact block under the policies follows: no link
   * rather than a broken one, and the questions are still there.
   */
  it("goes to the questions for a number that makes no link", async () => {
    mockSite({
      whatsappNumber: "call me",
      // Something else from the same answer, so the wait below proves the
      // settings arrived rather than catching the page before they did —
      // which is the state this test would otherwise agree with by accident.
      socials: [{ platform: "INSTAGRAM", url: "https://instagram.com/a", isVisible: true }],
    });
    renderFooter("en");

    await screen.findByRole("link", { name: "Instagram" });
    expect(screen.getByRole("link", { name: "Contact us" })).toHaveAttribute("href", "/en#faq");
  });
});

describe("the phone's buy bar", () => {
  afterEach(() => {
    document.querySelector("[data-buy-bar]")?.remove();
  });

  /** No bar on the page: nothing under the strip at all. */
  it("leaves no space under the strip when there is no bar", async () => {
    const { container } = renderFooter("en", true);
    await screen.findByRole("link", { name: "Sarhan Tech" });

    const strip = container.querySelector(".bg-accent")!;
    expect(strip.nextElementSibling).toBeNull();
  });

  /**
   * With a bar, exactly its height — so the strip ends where the bar begins.
   *
   * jsdom gives every element a zero box, so the height is stubbed on
   * `getBoundingClientRect` the way a browser would report it. What is being
   * tested is that the number comes from the bar and not from a constant: the
   * old footer had 104px written into it, and the bar is 104px only on the
   * phone it was measured on. The one pixel it comes up short by is the
   * tuck that keeps the strip's last hairline behind the bar rather than a
   * hairline of page in front of it.
   */
  it("ends the strip exactly where the bar begins", async () => {
    const bar = document.createElement("div");
    bar.setAttribute("data-buy-bar", "");
    bar.getBoundingClientRect = () => ({ height: 87, width: 0, top: 0, bottom: 0, left: 0, right: 0, x: 0, y: 0, toJSON: () => ({}) });
    document.body.append(bar);

    const { container } = renderFooter("en", true);
    await screen.findByRole("link", { name: "Sarhan Tech" });

    const strip = container.querySelector(".bg-accent")!;
    const spacer = strip.nextElementSibling as HTMLElement | null;
    expect(spacer).not.toBeNull();
    // One pixel short of the bar on purpose: see TUCK in use-bar-height.ts.
    expect(spacer?.style.height).toBe("86px");
    // And it is not read out: it is a gap, not content.
    expect(spacer?.getAttribute("aria-hidden")).toBe("true");
  });
});
