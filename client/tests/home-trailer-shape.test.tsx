import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "../src/features/auth/AuthProvider";
import { OfferProvider } from "../src/features/offer/OfferProvider";
import { drawHome } from "../src/features/home/draw-home";
import { pageWords } from "../src/features/home/page-words";
import type { SavedHome } from "../src/features/home/site.api";
import { HOME } from "./helpers/home";
import { HomePage } from "../src/pages/HomePage";
import { resetRefreshState } from "../src/lib/api";
import { WithLanguage } from "./helpers/i18n";
import { isOfferRequest, offerResponse } from "./helpers/offer";

/**
 * The trailer frame takes its shape from the film in it.
 *
 * The frame used to be 16:9 whatever the film was, and the owner's trailer is
 * 1.85:1, so the page drew black bars: at the sides on a wide, short window,
 * and thin ones above and below everywhere else. The film's own proportions
 * now come down with the page — the server knows them, it stored them when it
 * encoded the film — and the frame is built from them.
 *
 * jsdom has no layout, so what is checked here is that the number arrives and
 * is handed to the stylesheet. Whether the result has bars was measured in a
 * real browser, with a 16:9 film, a 4:5 one and a 1.85:1 one, at six window
 * sizes; that run is in the report.
 */

const CSS_PROPERTY = "--film";

function sendingHome(home: Partial<SavedHome>) {
  const site = { home: { ...HOME, ...home }, settings: { socials: [] }, savedAt: null };

  vi.stubGlobal(
    "fetch",
    vi.fn((input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url.endsWith("/site")) {
        return Promise.resolve(
          new Response(JSON.stringify(site), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        );
      }
      if (isOfferRequest(input)) return Promise.resolve(offerResponse());
      return Promise.resolve(
        new Response(JSON.stringify({ error: { code: "UNAUTHENTICATED", message: "no" } }), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        }),
      );
    }),
  );
}

async function renderHome() {
  const page = render(
    <MemoryRouter initialEntries={["/en"]}>
      <WithLanguage lang="en">
        <AuthProvider>
          <OfferProvider>
            <Routes>
              <Route path="/:lang" element={<HomePage />} />
            </Routes>
          </OfferProvider>
        </AuthProvider>
      </WithLanguage>
    </MemoryRouter>,
  );
  await screen.findByRole("heading", { level: 1 });
  return page;
}

const frame = (): HTMLElement => {
  const box = document.querySelector(".hm-trailer");
  expect(box).not.toBeNull();
  return box as HTMLElement;
};

beforeEach(() => {
  resetRefreshState();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the shape the page is given", () => {
  it("carries the film's proportions from the server to the content", () => {
    const drawn = drawHome(pageWords("en"), { ...HOME, trailerRatio: 1.8497 }, "en");
    expect(drawn.trailer.ratio).toBe(1.8497);
  });

  it("has no shape when the server does not know the film's size", () => {
    const drawn = drawHome(pageWords("en"), { ...HOME, trailerRatio: null }, "en");
    expect(drawn.trailer.ratio).toBeNull();
  });

  it("survives a server too old to send the number at all", () => {
    const old = { ...HOME };
    delete (old as { trailerRatio?: number | null }).trailerRatio;
    const drawn = drawHome(pageWords("en"), old, "en");
    expect(drawn.trailer.ratio).toBeNull();
  });
});

describe("the frame the page draws", () => {
  it("hands the film's proportions to the stylesheet", async () => {
    sendingHome({
      trailerSrc: "/api/site/media/film_1",
      trailerPosterSrc: "/api/site/media/still_1",
      trailerRatio: 1.8497,
    });

    await renderHome();

    // The stylesheet builds both the frame's shape and the cap on its width
    // out of this one number.
    expect(frame().style.getPropertyValue(CSS_PROPERTY)).toBe("1.8497");
  });

  it("takes a portrait film as readily as a wide one", async () => {
    sendingHome({
      trailerSrc: "/api/site/media/film_2",
      trailerPosterSrc: "/api/site/media/still_2",
      trailerRatio: 0.8,
    });

    await renderHome();

    expect(frame().style.getPropertyValue(CSS_PROPERTY)).toBe("0.8");
  });

  it("sets nothing when the film's size is unknown, leaving the fallback", async () => {
    sendingHome({
      trailerSrc: "/api/site/media/film_3",
      trailerPosterSrc: "/api/site/media/still_3",
      trailerRatio: null,
    });

    await renderHome();

    /*
     * No property rather than a guessed one: `var(--film, 1.7778)` in the
     * stylesheet is the fallback, and it is the same 16:9 the frame had
     * before. A film whose size the server never recorded is drawn as it
     * always was, not squashed into a number invented here.
     */
    expect(frame().style.getPropertyValue(CSS_PROPERTY)).toBe("");
  });

  it("keeps the still free of a size of its own, and gives it the frame", async () => {
    /*
     * No film: either none uploaded yet, or one still being prepared. The
     * still stands in its place, and the server sends the still's own shape
     * so the frame fits it too — a 4:5 photograph in a 16:9 frame is the
     * bars again, in the one state the owner looks at most while waiting.
     */
    sendingHome({
      trailerSrc: null,
      trailerPosterSrc: "/api/site/media/still_4",
      trailerRatio: 0.8,
    });

    await renderHome();

    /*
     * The still is a frame of the film, so it is the film's shape; a `width`
     * and `height` of 1600x900 on it told the browser otherwise, and a 16:9
     * box inside a 1.85:1 frame is the bars again, in the one moment before
     * anything has been pressed.
     */
    expect(frame().style.getPropertyValue(CSS_PROPERTY)).toBe("0.8");

    const poster = frame().querySelector("img");
    expect(poster).not.toBeNull();
    expect(poster).not.toHaveAttribute("width");
    expect(poster).not.toHaveAttribute("height");
  });
});
