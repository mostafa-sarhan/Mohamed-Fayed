/**
 * What Mohamed saved beats what is written in the code.
 *
 * The site ships with words of its own — the first seed's, and the
 * dictionary's. He then edits the page on the live server. From that moment
 * the code's copy is a fallback and nothing more, and the one failure that
 * matters is the quiet one: a field he filled in that some page never reads,
 * so the site goes on showing the shipped line and the dashboard goes on
 * showing him his own.
 *
 * So every one of these uses content that differs from **every** default, in
 * both languages, and asks the page what it put on the screen. A field that
 * is ignored shows the default, and the default is what is asserted against.
 */

import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Footer } from "../src/components/layout/Footer";
import { drawHome } from "../src/features/home/draw-home";
import { pageWords } from "../src/features/home/page-words";
import type { SavedHome } from "../src/features/home/site.api";
import { AuthProvider } from "../src/features/auth/AuthProvider";
import { OfferProvider } from "../src/features/offer/OfferProvider";
import { ThemeProvider } from "../src/features/theme/ThemeProvider";
import { LANGS, type Lang } from "../src/i18n/lang";
import { DICTIONARIES } from "../src/i18n/dictionaries";
import { resetRefreshState } from "../src/lib/api";
import { WithLanguage } from "./helpers/i18n";
import { HOME } from "./helpers/home";
import { isOfferRequest, offerResponse } from "./helpers/offer";

/**
 * His page, with nothing left as it shipped.
 *
 * Every line is marked with the field it came from, so a failure names the
 * field rather than saying two strings differ.
 */
const HIS: SavedHome = {
  ...HOME,
  heroKicker: { en: "HIS kicker EN", ar: "HIS kicker AR" },
  heroTitle: { en: "HIS heroTitle EN", ar: "HIS heroTitle AR" },
  heroSubtitle: { en: "HIS heroSubtitle EN", ar: "HIS heroSubtitle AR" },
  heroCtaLabel: { en: "HIS heroCtaLabel EN", ar: "HIS heroCtaLabel AR" },
  mentorName: { en: "HIS mentorName EN", ar: "HIS mentorName AR" },
  mentorRole: { en: "HIS mentorRole EN", ar: "HIS mentorRole AR" },
  mentorBio: { en: "HIS mentorBio EN", ar: "HIS mentorBio AR" },
  footerDescription: { en: "HIS footerDescription EN", ar: "HIS footerDescription AR" },
  galleryLead: { en: "HIS galleryLead EN", ar: "HIS galleryLead AR" },
  audiences: [
    {
      heading: { en: "HIS audience heading EN", ar: "HIS audience heading AR" },
      body: { en: "HIS audience body EN", ar: "HIS audience body AR" },
    },
    {
      heading: { en: "HIS second heading EN", ar: "HIS second heading AR" },
      body: { en: "HIS second body EN", ar: "HIS second body AR" },
    },
  ],
  questions: [
    {
      id: "q1",
      question: { en: "HIS question EN", ar: "HIS question AR" },
      answer: { en: "HIS answer EN", ar: "HIS answer AR" },
      isVisible: true,
    },
  ],
};

/* -- the home page -------------------------------------------------------- */

describe("the home page shows his words, not the shipped ones", () => {
  /**
   * Field by field, in both languages.
   *
   * `drawHome` is the whole of the page's content decision, so asking it
   * directly covers every section at once without rendering six screens of
   * markup — and it is where a field quietly dropped on the floor shows up.
   */
  for (const lang of LANGS) {
    it(`keeps every line he typed, in ${lang}`, () => {
      const shipped = drawHome(pageWords(lang), HOME, lang);
      const his = drawHome(pageWords(lang), HIS, lang);
      const upper = lang.toUpperCase();

      expect(his.hero.headingLines.join(" ")).toBe(`HIS heroTitle ${upper}`);
      expect(his.hero.body).toBe(`HIS heroSubtitle ${upper}`);
      expect(his.hero.join).toBe(`HIS heroCtaLabel ${upper}`);
      expect(his.mentor.nameLines.join(" ")).toBe(`HIS mentorName ${upper}`);
      expect(his.mentor.body).toBe(`HIS mentorBio ${upper}`);
      expect(his.gallery.lead).toBe(`HIS galleryLead ${upper}`);

      expect(his.audiences.items.map((panel) => panel.heading)).toEqual([
        `HIS audience heading ${upper}`,
        `HIS second heading ${upper}`,
      ]);
      expect(his.audiences.items.map((panel) => panel.body)).toEqual([
        `HIS audience body ${upper}`,
        `HIS second body ${upper}`,
      ]);

      expect(his.faq.items.map((item) => item.question)).toEqual([`HIS question ${upper}`]);
      expect(his.faq.items.map((item) => item.answer)).toEqual([`HIS answer ${upper}`]);

      // And none of the shipped lines survived anywhere in what is drawn.
      const drawn = JSON.stringify(his);
      for (const line of [
        shipped.hero.body,
        shipped.mentor.body,
        shipped.gallery.lead,
        ...shipped.audiences.items.map((panel) => panel.body),
        ...shipped.faq.items.map((item) => item.answer),
      ]) {
        if (line.trim() !== "") expect(drawn).not.toContain(line);
      }
    });
  }

  /**
   * The audiences section's own heading is the software's, and stays.
   *
   * «الكورس ده لمين؟» is not something the dashboard offers him: the panels
   * inside the section are his, the title over them belongs to the page, the
   * same as "Gallery" or "FAQ". This pins that distinction, because the
   * section was changed recently and the easy mistake in either direction —
   * showing his panel heading as the section title, or hiding the title
   * again — is silent.
   */
  for (const lang of LANGS) {
    it(`keeps the audiences section's own heading in ${lang}`, () => {
      const his = drawHome(pageWords(lang), HIS, lang);
      expect(his.audiences.heading).toBe(pageWords(lang).audiences.heading);
      expect(his.audiences.heading.trim()).not.toBe("");
      // Not one of his panel headings, which is the mistake being guarded.
      expect(his.audiences.items.map((panel) => panel.heading)).not.toContain(
        his.audiences.heading,
      );
    });
  }

  /** A line he emptied is empty: the shipped words do not show through. */
  for (const lang of LANGS) {
    it(`leaves a line he cleared cleared, in ${lang}`, () => {
      const cleared = drawHome(
        pageWords(lang),
        { ...HIS, galleryLead: { en: "", ar: "" } },
        lang,
      );
      expect(cleared.gallery.lead).toBe("");
      expect(cleared.gallery.lead).not.toBe(drawHome(pageWords(lang), HOME, lang).gallery.lead);
    });
  }
});

/* -- the footer ----------------------------------------------------------- */

function mockSite(home: SavedHome) {
  vi.stubGlobal(
    "fetch",
    vi.fn((input: RequestInfo | URL) => {
      if (isOfferRequest(input)) return Promise.resolve(offerResponse());
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;

      if (url.includes("/api/site")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              home,
              settings: { whatsappNumber: null, supportEmail: null, socials: [] },
              savedAt: "2026-12-28T00:00:00.000Z",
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

function renderFooter(lang: Lang) {
  return render(
    <MemoryRouter initialEntries={[`/${lang}`]}>
      <ThemeProvider>
        <WithLanguage lang={lang}>
          <AuthProvider>
            <OfferProvider>
              <Footer aboveBar={false} />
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
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("the footer shows the line he typed", () => {
  /**
   * The bug this test was written for.
   *
   * The dashboard offers him a footer description, the server stores it and
   * sends it with the rest of the page — and the footer printed a line out of
   * the dictionary instead. What he typed was saved, shown back to him in the
   * editor, and never seen by one visitor.
   */
  for (const lang of LANGS) {
    it(`shows his footerDescription and not the dictionary's, in ${lang}`, async () => {
      mockSite(HIS);
      renderFooter(lang);

      expect(await screen.findByText(`HIS footerDescription ${lang.toUpperCase()}`)).toBeInTheDocument();
      expect(screen.queryByText(DICTIONARIES[lang].nav.footer.description)).not.toBeInTheDocument();
    });
  }

  /** Emptied in the dashboard: no line, rather than the shipped one back. */
  it("draws no line at all when he has cleared it", async () => {
    mockSite({ ...HIS, footerDescription: { en: "", ar: "" } });
    const { container } = renderFooter("en");

    await screen.findByRole("navigation", { name: "Course" });
    await waitFor(() => {
      expect(container.querySelectorAll("footer p")).toHaveLength(0);
    });
    expect(screen.queryByText(DICTIONARIES.en.nav.footer.description)).not.toBeInTheDocument();
  });

  /**
   * While the answer is on its way, the footer keeps its own words.
   *
   * The footer is on every page. A blank under the name for the length of
   * one request reads as a broken page; the dictionary's line for that same
   * moment reads as nothing at all.
   */
  it("uses its own line only until the answer arrives", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) =>
        isOfferRequest(input)
          ? Promise.resolve(offerResponse())
          : new Promise<Response>(() => {
              /* never answers */
            }),
      ),
    );
    renderFooter("en");

    expect(await screen.findByText(DICTIONARIES.en.nav.footer.description)).toBeInTheDocument();
  });

  /** And the rest of the footer is still the software's own words. */
  it("keeps the links' labels out of the dashboard's reach", async () => {
    mockSite(HIS);
    renderFooter("en");

    const help = await screen.findByRole("navigation", { name: "Help" });
    expect(within(help).getByRole("link", { name: "FAQ" })).toBeInTheDocument();
  });
});

/**
 * An answer that does not carry the line at all.
 *
 * The type promises it, and the server sends it. But this reading happens in
 * the footer, which is on every page, and an API one version behind would
 * hand it an answer with no `footerDescription` in it — enough, before this,
 * to throw while reading `[lang]` of nothing and take down every page of the
 * site at once. The same shape of fault has been met once already on the
 * dashboard, which is why it is pinned here rather than trusted.
 */
describe("an answer from an older API", () => {
  it("keeps the page, and the footer's own line", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) => {
        if (isOfferRequest(input)) return Promise.resolve(offerResponse());
        const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        if (url.includes("/api/site")) {
          return Promise.resolve(
            new Response(JSON.stringify({ home: {}, settings: { socials: [] } }), {
              status: 200,
              headers: { "Content-Type": "application/json" },
            }),
          );
        }
        return Promise.resolve(new Response("{}", { status: 401 }));
      }),
    );

    renderFooter("en");

    expect(await screen.findByRole("navigation", { name: "Course" })).toBeInTheDocument();
    expect(screen.getByText(DICTIONARIES.en.nav.footer.description)).toBeInTheDocument();
  });
});
