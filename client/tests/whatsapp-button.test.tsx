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
 * The floating WhatsApp circle, and the footer it has to share a corner with.
 *
 * It used to fade out while the footer was on screen. That was wrong twice
 * over, both measured in a real browser on `/ar/content` at 1100x900: the
 * footer is already on screen there when the page opens, so the circle was
 * never seen at all on that page, and before the first scroll it was still
 * fully opaque and sitting 48px on top of the footer. The fade also left an
 * `aria-hidden` link in the page that nothing could read or reach.
 *
 * So it rises instead, and these tests are the arithmetic of that rise.
 */

const BUTTON_HEIGHT = 54;
const RESTING_BOTTOM = 20;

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

/**
 * jsdom lays nothing out, so the two measurements the hook takes are supplied
 * here: how tall the window is, and where the footer's top edge sits in it.
 */
function layout(innerHeight: number) {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    },
  );
  window.innerHeight = innerHeight;
}

/** Puts the footer's top edge at `top` and lets the hook measure again. */
function footerTopAt(top: number) {
  const footer = document.querySelector("footer")!;
  Object.defineProperty(footer, "getBoundingClientRect", {
    configurable: true,
    value: () => ({ top, bottom: top + 400, left: 0, right: 0, width: 0, height: 400, x: 0, y: top }),
  });
  window.dispatchEvent(new Event("scroll"));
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

/** Waits for the circle to appear, and gives it a height jsdom will report. */
async function circleOnScreen() {
  await waitFor(() => {
    expect(circle()).toBeDefined();
  });
  const button = circle()!;
  // jsdom reads no stylesheet, so the two things the hook measures on the
  // element are put there by hand: its resting place and its height. The
  // resting place is an inline `bottom`, which is what `getComputedStyle`
  // reports; the lift is a margin, so the two never overwrite each other.
  button.style.bottom = `${RESTING_BOTTOM}px`;
  Object.defineProperty(button, "offsetHeight", { configurable: true, value: BUTTON_HEIGHT });
  return button;
}

const liftOf = (button: HTMLElement) => Number.parseFloat(button.style.marginBottom || "0");

beforeEach(() => {
  resetRefreshState();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("the WhatsApp circle and the footer", () => {
  it("sits in its corner while the footer is far below", async () => {
    layout(900);
    serve();
    show();
    const button = await circleOnScreen();

    footerTopAt(2000);
    await waitFor(() => {
      expect(liftOf(button)).toBe(0);
    });
  });

  it("is still there, pressable and reachable, once the footer is on screen", async () => {
    layout(900);
    serve();
    show();
    const button = await circleOnScreen();

    footerTopAt(828); // `/ar/content` at 1100x900, before any scrolling
    await waitFor(() => {
      expect(liftOf(button)).toBeGreaterThan(0);
    });

    // The whole point of the change: it does not go away, go quiet, or drop
    // out of the keyboard's path. It is a link with a name, like any other.
    expect(button.className).not.toContain("opacity-0");
    expect(button.className).not.toContain("pointer-events-none");
    expect(button.getAttribute("aria-hidden")).toBeNull();
    expect(button.getAttribute("tabindex")).toBeNull();
    expect(button.getAttribute("aria-label")).toBeTruthy();
  });

  it("rises exactly far enough to clear the footer, and no further", async () => {
    layout(900);
    serve();
    show();
    const button = await circleOnScreen();

    // Resting bottom edge is 900 - 20 = 880. To leave 16px above a footer
    // whose top edge is at 828, it must rise 880 - (828 - 16) = 68.
    footerTopAt(828);
    await waitFor(() => {
      expect(liftOf(button)).toBe(68);
    });

    // Twice as much footer showing lifts it twice as far, not further.
    footerTopAt(728);
    await waitFor(() => {
      expect(liftOf(button)).toBe(168);
    });
  });

  it("never covers the footer, at any scroll position", async () => {
    layout(900);
    serve();
    show();
    const button = await circleOnScreen();

    for (const top of [900, 828, 700, 500, 300, 150]) {
      footerTopAt(top);
      await waitFor(() => {
        const bottomEdge = window.innerHeight - RESTING_BOTTOM - liftOf(button);
        expect(bottomEdge).toBeLessThanOrEqual(top);
      });
    }
  });

  it("stays on screen even where the footer is taller than the window", async () => {
    // A 320px phone: the footer alone is 757px of a 568px window, so keeping
    // clear of it would push the circle off the top. It stops instead.
    layout(568);
    serve();
    show();
    const button = await circleOnScreen();

    footerTopAt(-189); // the very bottom of the page
    await waitFor(() => {
      const top = window.innerHeight - RESTING_BOTTOM - liftOf(button) - BUTTON_HEIGHT;
      expect(top).toBeGreaterThanOrEqual(12);
    });
    expect(liftOf(button)).toBe(window.innerHeight - RESTING_BOTTOM - BUTTON_HEIGHT - 12);
  });

  it("keeps the footer's own written WhatsApp address as well", async () => {
    layout(900);
    serve();
    show();
    await circleOnScreen();

    await waitFor(() => {
      const written = screen
        .queryAllByRole("link")
        .filter((a) => a.getAttribute("href")?.includes("wa.me"))
        .filter((a) => !a.className.includes("fixed"));
      expect(written.length).toBeGreaterThan(0);
    });
  });
});
