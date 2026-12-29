import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "../src/features/auth/AuthProvider";
import { OfferProvider } from "../src/features/offer/OfferProvider";
import { homeContent, siteResponse } from "./helpers/home";
import { HomePage } from "../src/pages/HomePage";
import type { Lang } from "../src/i18n/lang";
import { resetRefreshState } from "../src/lib/api";
import { WithLanguage } from "./helpers/i18n";
import { isOfferRequest, offerResponse } from "./helpers/offer";

/**
 * The home page as a page: what is on it, what it says, and where its one
 * button goes.
 *
 * Deliberately not about the movement. Every effect on this page is driven by
 * scroll position or by an IntersectionObserver, and jsdom has neither a
 * viewport nor a layout — a test that claimed to check the scene lighting up
 * would be checking a stand-in observer that reports nothing. The movement is
 * checked in a real browser instead, at every width, and the result is in the
 * report; what is checked here is everything that is true before anything
 * moves.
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

function mockSession(user: typeof USER | null) {
  vi.stubGlobal(
    "fetch",
    vi.fn((input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;

      if (url.endsWith("/site")) return Promise.resolve(siteResponse());
      if (isOfferRequest(input)) return Promise.resolve(offerResponse());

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

async function renderHome(lang: Lang = "en", hash = "") {
  const page = render(
    <MemoryRouter initialEntries={[`/${lang}${hash}`]}>
      <WithLanguage lang={lang}>
        <AuthProvider>
          {/* `SiteLayout` puts this around the page in the real application. */}
          <OfferProvider>
            <Routes>
              <Route path="/:lang" element={<HomePage />} />
            </Routes>
          </OfferProvider>
        </AuthProvider>
      </WithLanguage>
    </MemoryRouter>,
  );
  // Nothing is drawn until the content has come.
  await screen.findByRole("heading", { level: 1 });
  return page;
}

beforeEach(() => {
  resetRefreshState();
  mockSession(null);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("what is on the page", () => {
  it("opens with the promise, in the language of the page", async () => {
    await renderHome("en");
    const heading = screen.getByRole("heading", { level: 1 });
    for (const line of homeContent("en").hero.headingLines) {
      expect(heading).toHaveTextContent(line);
    }
  });

  it("is one heading, not three", async () => {
    // The lines rise one at a time, but they are one sentence and a screen
    // reader has to hear it as one.
    await renderHome("en");
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  });

  it("opens with the Arabic promise on the Arabic page", async () => {
    await renderHome("ar");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      homeContent("ar").hero.headingLines[0]!,
    );
  });

  it("states the four facts as a description list", async () => {
    await renderHome("en");
    for (const fact of homeContent("en").facts) {
      expect(screen.getByText(fact.term)).toBeInTheDocument();
      expect(screen.getByText(fact.detail)).toBeInTheDocument();
    }
  });

  it("carries every section the chrome links to", async () => {
    const { container } = await renderHome("en");
    for (const id of ["work", "course", "mentor", "price", "faq"]) {
      expect(container.querySelector(`#${id}`)).not.toBeNull();
    }
  });

  it("names every film in the gallery", async () => {
    await renderHome("en");
    const content = homeContent("en");

    // Several films share a caption — three of them are perfume ads — so
    // what is checked is that each caption appears as often as it is used,
    // and that each film's place in the list is said exactly once.
    const expected = new Map<string, number>();
    for (const work of content.works) {
      expected.set(work.caption, (expected.get(work.caption) ?? 0) + 1);
    }

    for (const [caption, times] of expected) {
      expect(screen.getAllByText(caption)).toHaveLength(times);
    }
    for (const work of content.works) {
      expect(screen.getByText(work.index)).toBeInTheDocument();
    }
  });

  /**
   * The audiences section names itself out loud.
   *
   * It used to carry its heading as `sr-only`: the markup had it, so the page
   * already agreed it was needed, and only sighted readers went without —
   * they met two unlabelled statements about people and had to work out
   * backwards what question was being answered.
   */
  it("asks who the course is for, where it can be read", async () => {
    await renderHome("en");

    const heading = screen.getByRole("heading", { level: 2, name: "Who is this course for?" });
    expect(heading).toBeInTheDocument();
    expect(heading).not.toHaveClass("sr-only");
    // The two statements it is a heading for, under it and not inside it.
    for (const item of homeContent("en").audiences.items) {
      expect(screen.getByRole("heading", { level: 3, name: item.heading })).toBeInTheDocument();
    }
  });

  it("asks it in Arabic on the Arabic page", async () => {
    await renderHome("ar");

    const heading = screen.getByRole("heading", { level: 2, name: "الكورس ده لمين؟" });
    expect(heading).toBeInTheDocument();
    expect(heading).not.toHaveClass("sr-only");
  });

  it("lists what the price includes", async () => {
    await renderHome("en");
    for (const line of homeContent("en").price.includes) {
      expect(screen.getByText(line)).toBeInTheDocument();
    }
  });

  it("announces the price as one figure, not as its digits", async () => {
    await renderHome("en");
    // role="img" with the price as its label: "EGP 4,000" once, rather than
    // the 6 and the 5 the animation passes through.
    //
    // Found rather than got: the figure comes from the server now, and until
    // it arrives the section holds the space without naming a price.
    expect(await screen.findByRole("img", { name: "EGP 4,000" })).toBeInTheDocument();
  });

  it("asks the questions as headings, so they can be found", async () => {
    await renderHome("en");
    for (const item of homeContent("en").faq.items) {
      expect(screen.getByRole("button", { name: item.question })).toBeInTheDocument();
    }
  });
});

describe("the parts that wait for something that does not exist yet", () => {
  it("shows no picture and nothing to press until there is a trailer", async () => {
    await renderHome("en");
    const { play } = homeContent("en").trailer;
    const box = document.querySelector(".hm-trailer");
    expect(box).not.toBeNull();
    expect(box?.querySelector("img, video")).toBeNull();
    expect(screen.queryByRole("button", { name: play })).toBeNull();
  });

  it("does not offer InstaPay or Contact with no number to reach", async () => {
    await renderHome("en");
    const content = homeContent("en");
    expect(screen.queryByText(content.hero.instapay)).not.toBeInTheDocument();
    expect(screen.queryByText(content.faq.contact)).not.toBeInTheDocument();
  });
});

describe("where Join the course goes", () => {
  /*
   * All three used to be different answers, and now they are one.
   *
   * Every "Join the course" opens the join page, whoever is reading: that
   * is where the price, the free lessons and the coupon box are, and sending
   * a visitor to a sign-up form before they have seen any of it was asking
   * for a commitment before the offer. What is still different per visitor is
   * what the button at the *end* of that page says — "Create an account and
   * pay", "Confirm your email first", "Pay EGP 4,000" — which is where those
   * two cases went, and where they are tested.
   */
  it("sends a visitor to the join page", async () => {
    await renderHome("en");

    const joins = await screen.findAllByRole("link", { name: "Join the course" });
    expect(joins).not.toHaveLength(0);
    for (const join of joins) {
      expect(join).toHaveAttribute("href", "/en/join");
    }
  });

  it("sends a signed-in account that has not bought it to the same place", async () => {
    vi.unstubAllGlobals();
    mockSession(USER);
    await renderHome("en");

    await waitFor(() => {
      const [join] = screen.getAllByRole("link", { name: "Join the course" });
      expect(join).toHaveAttribute("href", "/en/join");
    });
  });

  it("sends an unconfirmed address there too, and asks on the page", async () => {
    vi.unstubAllGlobals();
    mockSession({ ...USER, emailVerified: false });
    await renderHome("en");

    await waitFor(() => {
      const [join] = screen.getAllByRole("link", { name: "Join the course" });
      expect(join).toHaveAttribute("href", "/en/join");
    });
  });
});

describe("the curriculum on the page", () => {
  it("opens one module at a time, and says which is open", async () => {
    const user = userEvent.setup();
    await renderHome("en");

    const first = screen.getByRole("button", { name: /Introduction/ });
    const second = screen.getByRole("button", { name: /AI Fundamentals/ });

    expect(first).toHaveAttribute("aria-expanded", "true");
    expect(second).toHaveAttribute("aria-expanded", "false");

    await user.click(second);

    expect(second).toHaveAttribute("aria-expanded", "true");
    expect(first).toHaveAttribute("aria-expanded", "false");
  });

  it("shows what a module has in it", async () => {
    const user = userEvent.setup();
    await renderHome("en");

    await user.click(screen.getByRole("button", { name: /AI Video Production/ }));

    // Under its own name for a phone, and on the green card for a computer.
    await waitFor(() => {
      expect(screen.getAllByText("Product references")).toHaveLength(2);
    });
    // Five names and then how many more, and the count of all of them.
    expect(screen.getAllByText("+2")).not.toHaveLength(0);
    expect(screen.getAllByText("7 lessons")).toHaveLength(2);
  });
});

describe("the questions", () => {
  it("open and close, and several may be open at once", async () => {
    const user = userEvent.setup();
    await renderHome("en");

    const [first, second] = homeContent("en").faq.items;
    const one = screen.getByRole("button", { name: first!.question });
    const two = screen.getByRole("button", { name: second!.question });

    await user.click(one);
    await user.click(two);

    // Comparing two answers should not mean closing the first.
    expect(one).toHaveAttribute("aria-expanded", "true");
    expect(two).toHaveAttribute("aria-expanded", "true");

    await user.click(one);
    expect(one).toHaveAttribute("aria-expanded", "false");
  });
});

describe("the gallery", () => {
  it("is announced as a carousel, with arrows that are named", async () => {
    await renderHome("en");
    const slider = screen.getByRole("group", { name: "Gallery" });
    expect(slider).toHaveAttribute("aria-roledescription", "carousel");

    expect(within(slider).getByRole("button", { name: "Previous" })).toBeInTheDocument();
    expect(within(slider).getByRole("button", { name: "Next" })).toBeInTheDocument();
  });

  it("can be reached and driven by the keyboard", async () => {
    await renderHome("en");
    // Focusable, which is what makes the arrow keys reachable at all.
    expect(screen.getByRole("group", { name: "Gallery" })).toHaveAttribute("tabindex", "0");
  });

  it("gives every film a caption and its place in the list", async () => {
    await renderHome("en");
    const slider = screen.getByRole("group", { name: "Gallery" });
    expect(within(slider).getByText("Video 1")).toBeInTheDocument();
    expect(within(slider).getByText("Video 7")).toBeInTheDocument();
  });
});

describe("the way through WhatsApp", () => {
  it("appears once the owner has given a number", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) => {
        if (isOfferRequest(input)) return Promise.resolve(offerResponse());
        const url = input instanceof Request ? input.url : String(input);
        return Promise.resolve(
          url.endsWith("/site")
            ? siteResponse({ whatsappNumber: "+201012345678", isInstapayOn: true })
            : new Response("{}", { status: 401 }),
        );
      }),
    );
    await renderHome("en");

    const contact = await screen.findByRole("link", { name: "Contact us" });
    expect(contact).toHaveAttribute("href", "https://wa.me/201012345678");
    const transfer = screen.getAllByRole("link", { name: homeContent("en").hero.instapay });
    expect(transfer).toHaveLength(2);
    // To the join page and not to a chat: a transfer with no account and no
    // order behind it is money the owner cannot open the course for.
    for (const link of transfer) expect(link).toHaveAttribute("href", "/en/join?pay=instapay");
  });
});

describe("while the content is on its way", () => {
  it("follows a link to one section once the section is there", async () => {
    const scrolled = vi.fn();
    // jsdom has none of its own.
    window.HTMLElement.prototype.scrollIntoView = function (this: HTMLElement) {
      scrolled(this.id);
    };
    await renderHome("en", "#faq");
    expect(scrolled).toHaveBeenCalledWith("faq");
  });

  it("draws nothing that might not be the owner's, and offers another try", async () => {
    const user = userEvent.setup();
    let isUp = false;
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) => {
        if (isOfferRequest(input)) return Promise.resolve(offerResponse());
        const url = input instanceof Request ? input.url : String(input);
        const answers = url.endsWith("/site") && isUp;
        return Promise.resolve(answers ? siteResponse() : new Response("{}", { status: 500 }));
      }),
    );
    const page = renderHome("en");
    const again = await screen.findByRole("button", { name: "Try again" });
    expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
    expect(document.querySelector(".hm img, .hm video")).toBeNull();

    isUp = true;
    await user.click(again);
    await page;
    expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();
  });
});

describe("the films themselves", () => {
  it("are muted, inline, looping, and load nothing until they are near", async () => {
    const { container } = await renderHome("en");

    const films = [...container.querySelectorAll("video")];
    expect(films.length).toBeGreaterThan(0);

    for (const film of films) {
      expect(film.muted).toBe(true);
      expect(film).toHaveAttribute("playsinline");
      expect(film).toHaveAttribute("loop");
      // Nothing on screen in jsdom, so nothing is near: every one starts at
      // "none" and a cold page fetches no video at all.
      expect(film).toHaveAttribute("preload", "none");
      expect(film).toHaveAttribute("poster");
    }
  });
});

describe("what the page tells a search engine and a shared link", () => {
  it("sets the description and the preview tags in this language", async () => {
    await renderHome("ar");

    await waitFor(() => {
      const description = document.head.querySelector('meta[name="description"]');
      expect(description).toHaveAttribute("content", homeContent("ar").meta.description);
    });

    expect(document.head.querySelector('meta[property="og:title"]')).toHaveAttribute(
      "content",
      homeContent("ar").meta.title,
    );
    expect(document.head.querySelector('meta[name="twitter:card"]')).toHaveAttribute(
      "content",
      "summary_large_image",
    );
  });

  /**
   * The page used to put the trailer's poster here, which is a still from a
   * film and not the 1200\u00d7630 card the copy was approved with \u2014 so every
   * link pasted from the home page unfurled with the wrong picture. The
   * build writes the approved one and the page leaves it alone.
   */
  it("keeps the approved share picture the build wrote", async () => {
    document.head.insertAdjacentHTML(
      "beforeend",
      '<meta property="og:image" content="https://example.com/share-en.jpg">',
    );

    await renderHome("en");

    await waitFor(() => {
      expect(document.head.querySelector('meta[name="description"]')).not.toBeNull();
    });

    const images = document.head.querySelectorAll('meta[property="og:image"]');
    expect(images).toHaveLength(1);
    expect(images[0]?.getAttribute("content")).toBe("https://example.com/share-en.jpg");
  });

  it("claims its own address rather than being left with the build's", async () => {
    await renderHome("en");

    await waitFor(() => {
      const canonical = document.head.querySelector('link[rel="canonical"]');
      expect(canonical?.getAttribute("href")).toMatch(/^https?:\/\/[^/]+\/en$/);
    });

    const arabic = document.head.querySelector('link[rel="alternate"][hreflang="ar"]');
    expect(arabic?.getAttribute("href")).toMatch(/^https?:\/\/[^/]+\/ar$/);
  });
});

describe("pictures that hold their own space", () => {
  it("gives every image a width and a height", async () => {
    // The whole of this page's layout-shift budget comes down to this: an
    // image with no dimensions is zero tall until it arrives and then pushes
    // everything below it down the page.
    const { container } = await renderHome("en");

    for (const image of container.querySelectorAll("img")) {
      expect(image).toHaveAttribute("width");
      expect(image).toHaveAttribute("height");
    }
  });
});
