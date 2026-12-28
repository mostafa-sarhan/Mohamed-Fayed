import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "../src/features/auth/AuthProvider";
import { ThemeProvider } from "../src/features/theme/ThemeProvider";
import { Footer } from "../src/components/layout/Footer";
import { resetRefreshState } from "../src/lib/api";
import { WithLanguage } from "./helpers/i18n";

/**
 * The social row, which the owner now fills in from the dashboard.
 *
 * The footer's promise is that an icon appears only once its link exists.
 * The database can hold a row with no address — the seed makes one per
 * platform so the order is decided in advance — so the promise has to be
 * kept here rather than assumed of the data.
 */

function serve(socials: { platform: string; url: string; isVisible: boolean }[]) {
  vi.stubGlobal(
    "fetch",
    vi.fn((input: RequestInfo | URL) => {
      const url =
        typeof input === "string" ? input : input instanceof URL ? input.href : input.url;

      // Everything but /api/site is a signed-out visitor, which is what a
      // footer on a public page is.
      const body = url.includes("/api/site")
        ? { savedAt: null, home: {}, settings: { socials } }
        : { error: { code: "UNAUTHENTICATED", message: "no" } };

      return Promise.resolve(
        new Response(JSON.stringify(body), {
          status: url.includes("/api/site") ? 200 : 401,
          headers: { "Content-Type": "application/json" },
        }),
      );
    }),
  );
}

const show = () =>
  render(
    <MemoryRouter initialEntries={["/en"]}>
      <WithLanguage lang="en">
        <ThemeProvider>
          <AuthProvider>
            <Footer aboveBar={false} />
          </AuthProvider>
        </ThemeProvider>
      </WithLanguage>
    </MemoryRouter>,
  );

/**
 * The contact icons, and only those.
 *
 * Every address in this row is one the owner typed into Settings, so the row
 * is found by the icons' own labels rather than by "every link that leaves
 * the site" — the footer has two others of those now, the credit strip and
 * "Contact us" when a WhatsApp number is saved, and neither belongs to this
 * row or to this test.
 */
const SOCIAL_LABELS = ["WhatsApp", "Email", "Instagram", "TikTok", "YouTube", "Facebook"];

const links = () =>
  screen
    .queryAllByRole("link")
    .filter((a) => SOCIAL_LABELS.includes(a.getAttribute("aria-label") ?? ""))
    .map((a) => a.getAttribute("href"))
    .filter((href) => href?.startsWith("http"));

beforeEach(() => {
  resetRefreshState();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the social row", () => {
  it("draws what the owner has set", async () => {
    serve([{ platform: "INSTAGRAM", url: "https://instagram.com/a", isVisible: true }]);
    show();

    await waitFor(() => {
      expect(links()).toContain("https://instagram.com/a");
    });
  });

  it("draws nothing for a row with no address", async () => {
    serve([
      { platform: "INSTAGRAM", url: "", isVisible: true },
      { platform: "TIKTOK", url: "", isVisible: true },
    ]);
    show();

    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(links()).toEqual([]);
  });

  it("draws nothing for the old # placeholder", async () => {
    serve([{ platform: "INSTAGRAM", url: "#", isVisible: true }]);
    show();

    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(links()).toEqual([]);
  });

  it("leaves out one the owner hid", async () => {
    serve([
      { platform: "INSTAGRAM", url: "https://instagram.com/a", isVisible: true },
      { platform: "YOUTUBE", url: "https://youtube.com/@a", isVisible: false },
    ]);
    show();

    await waitFor(() => {
      expect(links()).toEqual(["https://instagram.com/a"]);
    });
  });

  it("keeps the design's order, not the server's", async () => {
    // The row has a shape the design chose; adding an account should not
    // shuffle the ones already there.
    serve([
      { platform: "YOUTUBE", url: "https://youtube.com/@a", isVisible: true },
      { platform: "INSTAGRAM", url: "https://instagram.com/a", isVisible: true },
    ]);
    show();

    await waitFor(() => {
      expect(links()).toEqual(["https://instagram.com/a", "https://youtube.com/@a"]);
    });
  });

  it("leaves out a platform the footer has no icon for", async () => {
    serve([
      { platform: "LINKEDIN", url: "https://linkedin.com/in/a", isVisible: true },
      { platform: "INSTAGRAM", url: "https://instagram.com/a", isVisible: true },
    ]);
    show();

    await waitFor(() => {
      expect(links()).toEqual(["https://instagram.com/a"]);
    });
  });

  /**
   * An answer with no settings in it at all.
   *
   * Not a failure the fetch reports — a 200 whose body is simply missing the
   * half this reads. It used to be stored as `undefined`, which is not the
   * null that means "not known yet", so the next line asked `undefined` for
   * its WhatsApp number and threw. The footer is on every public page, so
   * that one answer took every page down with it.
   */
  it("draws no row when the answer carries no settings, and keeps the footer", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) => {
        const url =
          typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        const site = url.includes("/api/site");

        return Promise.resolve(
          new Response(
            JSON.stringify(
              site
                ? { savedAt: null, home: {} }
                : { error: { code: "UNAUTHENTICATED", message: "no" } },
            ),
            { status: site ? 200 : 401, headers: { "Content-Type": "application/json" } },
          ),
        );
      }),
    );
    show();

    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(links()).toEqual([]);
    expect(screen.getByRole("contentinfo")).toBeInTheDocument();
  });

  it("stands as it is when the server cannot be reached", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.reject(new Error("offline"))),
    );
    show();

    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(screen.getByRole("contentinfo")).toBeInTheDocument();
  });
});

describe("an address that names no account", () => {
  /*
   * Four of these are in the live database right now — YouTube, Facebook, X
   * and LinkedIn as bare roots, all marked visible — saved before the server
   * learned to refuse them. An icon leading to YouTube's own front page is
   * worse than no icon: it looks like his channel until somebody presses it.
   */
  it("does not draw a bare platform address", async () => {
    serve([
      { platform: "YOUTUBE", url: "https://youtube.com", isVisible: true },
      { platform: "FACEBOOK", url: "https://facebook.com/", isVisible: true },
      { platform: "X", url: "https://x.com", isVisible: true },
      { platform: "LINKEDIN", url: "https://linkedin.com", isVisible: true },
    ]);
    show();

    await waitFor(() => {
      expect(screen.getByRole("contentinfo")).toBeInTheDocument();
    });
    expect(links()).toEqual([]);
  });

  it("draws one that does name an account, in each platform's own shape", async () => {
    // Only the four the footer has icons for; LinkedIn and X are left out
    // whatever their address, which is the rule above this one.
    serve([
      { platform: "INSTAGRAM", url: "https://www.instagram.com/mohamedfayed.one", isVisible: true },
      { platform: "TIKTOK", url: "https://www.tiktok.com/@mohamedfayed.one", isVisible: true },
      { platform: "YOUTUBE", url: "https://youtube.com/@mohamedfayed", isVisible: true },
      { platform: "FACEBOOK", url: "https://facebook.com/profile.php?id=61560", isVisible: true },
    ]);
    show();

    await waitFor(() => {
      expect(links().length).toBe(4);
    });
  });

  it("keeps the real one when a bare one sits beside it", async () => {
    serve([
      { platform: "YOUTUBE", url: "https://youtube.com", isVisible: true },
      { platform: "INSTAGRAM", url: "https://www.instagram.com/mohamedfayed.one", isVisible: true },
    ]);
    show();

    await waitFor(() => {
      expect(links()).toEqual(["https://www.instagram.com/mohamedfayed.one"]);
    });
  });
});
