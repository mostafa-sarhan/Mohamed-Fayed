import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "../src/features/auth/AuthProvider";
import { ThemeProvider } from "../src/features/theme/ThemeProvider";
import { Footer } from "../src/components/layout/Footer";
import { WhatsAppButton } from "../src/components/layout/WhatsAppButton";
import { resetRefreshState } from "../src/lib/api";
import { WithLanguage } from "./helpers/i18n";

/**
 * The floating WhatsApp circle, and the footer it used to sit on top of.
 *
 * Measured in a real browser at 820 high: between 900 and 1080 wide the
 * circle covered "Privacy Policy" in English and «سياسة الخصوصية» in Arabic,
 * at several of the scroll positions a reader stops at. Padding is no answer
 * — a fixed element floats over whatever the viewport's corner holds, not
 * over the end of the document — so the button yields while the footer is on
 * screen, where the same address is written out anyway.
 */

function serve() {
  vi.stubGlobal(
    "fetch",
    vi.fn((input: RequestInfo | URL) => {
      const url =
        typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const site = url.includes("/api/site");
      const body = site
        ? { savedAt: null, home: {}, settings: { whatsappNumber: "+201553950857", socials: [] } }
        : { error: { code: "UNAUTHENTICATED", message: "no" } };
      return Promise.resolve(
        new Response(JSON.stringify(body), {
          status: site ? 200 : 401,
          headers: { "Content-Type": "application/json" },
        }),
      );
    }),
  );
}

/** An observer that reports whatever it is given as on screen, or not. */
function observerReporting(onScreen: boolean) {
  class Fixed implements IntersectionObserver {
    readonly root = null;
    readonly rootMargin = "";
    readonly thresholds: readonly number[] = [];
    constructor(private readonly fire: IntersectionObserverCallback) {}
    observe(target: Element): void {
      this.fire(
        [{ isIntersecting: onScreen, target } as unknown as IntersectionObserverEntry],
        this,
      );
    }
    unobserve(): void {}
    disconnect(): void {}
    takeRecords(): IntersectionObserverEntry[] {
      return [];
    }
  }
  vi.stubGlobal("IntersectionObserver", Fixed);
}

const show = () =>
  render(
    <MemoryRouter initialEntries={["/en"]}>
      <WithLanguage lang="en">
        <ThemeProvider>
          <AuthProvider>
            <Footer aboveBar={false} />
            <WhatsAppButton aboveBar={false} />
          </AuthProvider>
        </ThemeProvider>
      </WithLanguage>
    </MemoryRouter>,
  );

const circle = () =>
  screen
    .queryAllByRole("link", { hidden: true })
    .find((a) => a.className.includes("fixed") && a.getAttribute("href")?.includes("wa.me"));

beforeEach(() => {
  resetRefreshState();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the WhatsApp circle and the footer", () => {
  it("is there, and pressable, while the footer is off screen", async () => {
    observerReporting(false);
    serve();
    show();

    await waitFor(() => {
      expect(circle()).toBeDefined();
    });
    const button = circle()!;
    expect(button.className).not.toContain("pointer-events-none");
    expect(button.className).toContain("opacity-100");
    expect(button.getAttribute("aria-hidden")).toBe("false");
  });

  it("gets out of the way once the footer is on screen", async () => {
    observerReporting(true);
    serve();
    show();

    await waitFor(() => {
      expect(circle()).toBeDefined();
    });
    const button = circle()!;
    // Faded, unpressable and out of the keyboard's path, all three: a circle
    // that is merely transparent still swallows the click on the link under it.
    expect(button.className).toContain("opacity-0");
    expect(button.className).toContain("pointer-events-none");
    expect(button.getAttribute("aria-hidden")).toBe("true");
    expect(button.getAttribute("tabindex")).toBe("-1");
  });

  it("leaves the footer's own WhatsApp address reachable", async () => {
    observerReporting(true);
    serve();
    show();

    // Nothing is lost by the circle going: the address is written out in the
    // footer's contact block, which is on screen precisely when the circle
    // is not.
    await waitFor(() => {
      const written = screen
        .queryAllByRole("link")
        .filter((a) => a.getAttribute("href")?.includes("wa.me"))
        .filter((a) => !a.className.includes("fixed"));
      expect(written.length).toBeGreaterThan(0);
    });
  });
});
