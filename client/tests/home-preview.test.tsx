import { act, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "../src/features/auth/AuthProvider";
import { OfferProvider } from "../src/features/offer/OfferProvider";
import { PREVIEW_MESSAGE } from "../src/features/home/use-site-content";
import { HomePage } from "../src/pages/HomePage";
import { resetRefreshState } from "../src/lib/api";
import { WithLanguage } from "./helpers/i18n";
import { isOfferRequest, offerResponse } from "./helpers/offer";

/**
 * The home page listening to the editor around it.
 *
 * The page accepts a redrawn version of itself from `postMessage`, which is
 * the kind of feature that is a convenience when it is right and a defacement
 * when it is wrong. Most of this file is about who is refused.
 */

const pair = (en: string, ar: string) => ({ en, ar });

const SAVED = {
  heroKicker: pair("Saved kicker", "مقدمة محفوظة"),
  heroTitle: pair("The saved headline", "العنوان المحفوظ"),
  heroSubtitle: pair("", ""),
  heroCtaLabel: pair("Join now", "اشترك"),
  mentorName: pair("Mohamed Fayed", "محمد فايد"),
  mentorRole: pair("", ""),
  mentorBio: pair("", ""),
  footerDescription: pair("A sentence.", "جملة."),
  galleryLead: pair("", ""),
  audiences: [
    { heading: pair("", ""), body: pair("", "") },
    { heading: pair("", ""), body: pair("", "") },
  ],
  numbers: [
    { value: null, suffix: "", label: pair("", "") },
    { value: null, suffix: "", label: pair("", "") },
  ],

  trailerSrc: null,
  trailerPosterSrc: null,
  mentorPhotoSrc: null,
  films: [],
  logos: [],
  questions: [],
};

function mockServer(site: unknown = { home: SAVED, settings: {}, savedAt: null }) {
  vi.stubGlobal(
    "fetch",
    vi.fn((input: RequestInfo | URL) => {
      if (isOfferRequest(input)) return Promise.resolve(offerResponse());

      const url =
        typeof input === "string" ? input : input instanceof URL ? input.href : input.url;

      if (url.includes("/api/site")) {
        return Promise.resolve(
          new Response(JSON.stringify(site), {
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

function renderHome(lang: "en" | "ar" = "en") {
  return render(
    <MemoryRouter initialEntries={[`/${lang}`]}>
      <WithLanguage lang={lang}>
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
}

/** A message as the editor would send it, from a chosen window and origin. */
function post(home: unknown, { origin = window.location.origin, source = window.parent } = {}) {
  act(() => {
    window.dispatchEvent(
      new MessageEvent("message", {
        data: { type: PREVIEW_MESSAGE, home },
        origin,
        source,
      }),
    );
  });
}

beforeEach(() => {
  resetRefreshState();
  mockServer();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the page on its own", () => {
  it("is readable before anything arrives from the server", () => {
    // The built-in copy is a real page, not a scaffold.
    renderHome("en");
    expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();
  });

  it("takes the saved headline once it arrives", async () => {
    renderHome("en");

    await waitFor(() => {
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("The saved headline");
    });
  });

  it("takes the Arabic one on the Arabic page", async () => {
    renderHome("ar");

    await waitFor(() => {
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("العنوان المحفوظ");
    });
  });

  it("stands as it is when the server cannot be reached", async () => {
    // A marketing page that showed a banner because one request was slow
    // would be worse than one that says last week's headline.
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) =>
        isOfferRequest(input)
          ? Promise.resolve(offerResponse())
          : Promise.reject(new Error("offline")),
      ),
    );

    renderHome("en");
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("who may redraw the page", () => {
  /*
   * In these tests the page is not framed — `window.parent === window` — so
   * the guard refuses every message, including a well-formed one. That is
   * the behaviour being checked: a page nobody framed takes instructions
   * from nobody.
   */
  it("nobody, when the page was not framed at all", async () => {
    renderHome("en");
    await waitFor(() => {
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("The saved headline");
    });

    post({ ...SAVED, heroTitle: pair("Injected", "مدسوس") });

    expect(screen.getByRole("heading", { level: 1 })).not.toHaveTextContent("Injected");
  });

  it("not another origin", async () => {
    renderHome("en");
    await waitFor(() => {
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("The saved headline");
    });

    // A page on another site can frame this one and post to it. Without the
    // origin check it could rewrite the headline and screenshot it as ours.
    post({ ...SAVED, heroTitle: pair("Injected", "مدسوس") }, { origin: "https://evil.example" });

    expect(screen.getByRole("heading", { level: 1 })).not.toHaveTextContent("Injected");
  });

  it("not a message of a shape we do not know", async () => {
    renderHome("en");
    await waitFor(() => {
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("The saved headline");
    });

    for (const data of [null, "a string", { type: "something-else" }, { type: 1 }]) {
      act(() => {
        window.dispatchEvent(
          new MessageEvent("message", { data, origin: window.location.origin }),
        );
      });
    }

    // Still standing, and still saying what it said.
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("The saved headline");
  });
});

describe("the trailer", () => {
  it("starts by itself, silently, and a press plays it with its sound", async () => {
    mockServer({
      home: { ...SAVED, trailerSrc: "/api/site/media/abc" },
      settings: {},
      savedAt: null,
    });
    const { container } = renderHome("en");

    const film = await waitFor(() => {
      const found = container.querySelector<HTMLVideoElement>(".hm-trailer video");
      expect(found).not.toBeNull();
      return found!;
    });
    expect(film.muted).toBe(true);
    expect(film.loop).toBe(true);
    expect(film.controls).toBe(false);

    act(() => container.querySelector<HTMLButtonElement>(".hm-play")!.click());
    const loud = container.querySelector<HTMLVideoElement>(".hm-trailer video")!;
    expect(loud.muted).toBe(false);
    expect(loud.controls).toBe(true);
  });
});

describe("pressing things on the page", () => {
  it("is left alone when nobody framed it", () => {
    // Only our own editor may turn the page into something to point at.
    const { container } = renderHome("en");
    act(() => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data: { type: "home-preview/show/1", part: "opening" },
          origin: window.location.origin,
          source: window,
        }),
      );
    });
    const click = new MouseEvent("click", { bubbles: true, cancelable: true });
    act(() => void container.querySelector(".hm-faq h2")!.dispatchEvent(click));
    expect(click.defaultPrevented).toBe(false);
  });
});
