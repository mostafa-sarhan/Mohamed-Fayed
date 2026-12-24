import { describe, expect, it } from "vitest";
import {
  robotsTxt,
  shareHead,
  siteOrigin,
  sitemapXml,
  toEnglish,
} from "../scripts/share-head";
import { LANGS, type Lang } from "../src/i18n/lang";

/**
 * The head the build writes, and the two files beside it.
 *
 * This is the part of the site no browser of ours ever renders: it is read
 * by crawlers and by the apps that draw a link preview, none of which run
 * JavaScript. Opening the page proves nothing about it, so it is checked
 * here, tag by tag, in both languages and in the dev server's addressless
 * form.
 */

const ORIGIN = "https://mohamedfayed.test";

/** `attr` of every tag of that kind in the block, in the order they appear. */
function values(html: string, key: "name" | "property"): Map<string, string> {
  const found = new Map<string, string>();
  const pattern = new RegExp(`<meta ${key}="([^"]+)" content="([^"]*)" />`, "g");
  for (const [, tag, content] of html.matchAll(pattern)) {
    found.set(tag as string, content as string);
  }
  return found;
}

function links(html: string): { rel: string; hreflang: string | null; href: string }[] {
  const pattern = /<link rel="([^"]+)"(?: hreflang="([^"]+)")? href="([^"]+)" \/>/g;
  return [...html.matchAll(pattern)].map(([, rel, hreflang, href]) => ({
    rel: rel as string,
    hreflang: hreflang ?? null,
    href: href as string,
  }));
}

function titleOf(html: string): string | null {
  return /<title>([^<]*)<\/title>/.exec(html)?.[1] ?? null;
}

describe("the head a link preview reads", () => {
  const head: Record<Lang, string> = {
    ar: shareHead("ar", ORIGIN),
    en: shareHead("en", ORIGIN),
  };

  it("carries every tag the design asks for, in both languages", () => {
    for (const lang of LANGS) {
      const meta = values(head[lang], "property");
      const named = values(head[lang], "name");

      expect(titleOf(head[lang])).toBeTruthy();
      expect(named.get("description")).toBeTruthy();
      expect(named.get("twitter:card")).toBe("summary_large_image");

      for (const tag of [
        "og:title",
        "og:description",
        "og:type",
        "og:url",
        "og:locale",
        "og:locale:alternate",
        "og:site_name",
        "og:image",
        "og:image:width",
        "og:image:height",
        "og:image:type",
        "og:image:alt",
      ]) {
        expect(meta.get(tag), `${lang} is missing ${tag}`).toBeTruthy();
      }

      expect(meta.get("og:type")).toBe("website");
      expect(meta.get("og:image:width")).toBe("1200");
      expect(meta.get("og:image:height")).toBe("630");
      expect(meta.get("og:image:type")).toBe("image/jpeg");
    }
  });

  it("says the approved words", () => {
    expect(titleOf(head.ar)).toBe("كورس صناعة الإعلانات بالذكاء الاصطناعي | محمد فايد");
    expect(titleOf(head.en)).toBe("Making commercials with AI | Mohamed Fayed");

    expect(values(head.ar, "name").get("description")).toBe(
      "من أول برومبت لحد إعلان كامل تقدمه لعميل. اتفرج على دروس مجانية قبل ما تدفع.",
    );
    expect(values(head.en, "name").get("description")).toBe(
      "From your first prompt to a finished commercial you can hand to a client. " +
        "Watch free lessons before you pay.",
    );

    // The title and og:title cannot drift: they are the same string.
    for (const lang of LANGS) {
      expect(values(head[lang], "property").get("og:title")).toBe(titleOf(head[lang]));
    }
  });

  /** A preview is kept and re-shown by other apps for weeks. A price in one
   *  outlives the price itself. */
  it("names no price anywhere", () => {
    for (const lang of LANGS) {
      // The words, not the whole block: the only numbers in a head that
      // belongs to a picture are that picture's own 1200 by 630.
      const words = [
        titleOf(head[lang]),
        values(head[lang], "name").get("description"),
        values(head[lang], "property").get("og:image:alt"),
      ].join(" ");

      expect(words).not.toMatch(/\d/);
      for (const word of ["جنيه", "EGP", "£", "$"]) {
        expect(words).not.toContain(word);
      }
    }
  });

  it("gives each language its own picture and its own locale", () => {
    expect(values(head.ar, "property").get("og:image")).toBe(`${ORIGIN}/share-ar.jpg`);
    expect(values(head.en, "property").get("og:image")).toBe(`${ORIGIN}/share-en.jpg`);

    expect(values(head.ar, "property").get("og:locale")).toBe("ar_EG");
    expect(values(head.ar, "property").get("og:locale:alternate")).toBe("en_GB");
    expect(values(head.en, "property").get("og:locale")).toBe("en_GB");
    expect(values(head.en, "property").get("og:locale:alternate")).toBe("ar_EG");

    expect(values(head.ar, "property").get("og:image:alt")).toMatch(/[\u0600-\u06FF]/);
    expect(values(head.en, "property").get("og:image:alt")).not.toMatch(/[\u0600-\u06FF]/);
  });

  /** A preview app has no page to resolve "/share-ar.jpg" against. */
  it("writes every address in full", () => {
    for (const lang of LANGS) {
      const all = [
        ...values(head[lang], "property").entries(),
      ].filter(([tag]) => tag === "og:url" || tag === "og:image");

      for (const [tag, value] of all) {
        expect(value, `${lang} ${tag}`).toMatch(/^https:\/\//);
      }

      for (const link of links(head[lang])) {
        expect(link.href, `${lang} ${link.rel}`).toMatch(/^https:\/\//);
      }
    }
  });

  it("points each page at itself and names the other language", () => {
    for (const lang of LANGS) {
      const all = links(head[lang]);
      const canonical = all.find((link) => link.rel === "canonical");
      expect(canonical?.href).toBe(`${ORIGIN}/${lang}`);
      expect(values(head[lang], "property").get("og:url")).toBe(`${ORIGIN}/${lang}`);

      const alternates = all.filter((link) => link.rel === "alternate");
      expect(alternates.map((link) => link.hreflang)).toEqual(["ar", "en", "x-default"]);
      // Arabic is the default: it is what a visitor with no choice recorded gets.
      expect(alternates.at(-1)?.href).toBe(`${ORIGIN}/ar`);
    }
  });

  /** The dev server has no public address, and half an address is a claim
   *  about the site that happens to be false. */
  it("leaves the addresses out in development, and keeps the words", () => {
    const dev = shareHead("ar", null);

    expect(titleOf(dev)).toBe(titleOf(head.ar));
    expect(values(dev, "name").get("description")).toBeTruthy();
    expect(values(dev, "property").get("og:title")).toBeTruthy();

    expect(links(dev)).toEqual([]);
    for (const tag of ["og:url", "og:image", "og:image:width", "og:image:alt"]) {
      expect(values(dev, "property").get(tag)).toBeUndefined();
    }
  });
});

describe("the English copy of the built page", () => {
  const built = `<!doctype html>\n<html lang="ar">\n  <head>\n${shareHead("ar", ORIGIN)}  </head>\n  <body><div id="root"></div></body>\n</html>\n`;

  it("differs from the Arabic one in the head and nowhere else", () => {
    const english = toEnglish(built, ORIGIN);

    expect(english).toContain(shareHead("en", ORIGIN));
    expect(english).not.toContain(shareHead("ar", ORIGIN));
    // Same markup, same bundle: only the one block moved.
    expect(english.replace(shareHead("en", ORIGIN), "")).toBe(
      built.replace(shareHead("ar", ORIGIN), ""),
    );
  });

  it("refuses to guess if the block is not where it was written", () => {
    expect(() => toEnglish("<html><head></head></html>", ORIGIN)).toThrow(/English page/);
  });

  /**
   * The dev server's block is the words without the addresses — which is the
   * first ten lines of the build's block, and nothing else. Matching on that
   * text would swap those ten and leave the Arabic canonical, og:url and
   * og:image sitting underneath them. The markers are why it cannot.
   *
   * `npm run dev` found this one: Vite calls the same hook when its server
   * shuts down, and it rewrote a dist/ left over from an earlier build.
   */
  it("swaps the whole block even when handed the other origin", () => {
    const english = toEnglish(built, null);

    expect(english).not.toContain("share-ar.jpg");
    expect(english).not.toContain(`${ORIGIN}/ar`);
    expect(english).toContain("Making commercials with AI");
  });
});

describe("the site's address", () => {
  it("is required, and says what it is for", () => {
    expect(() => siteOrigin(undefined)).toThrow(/VITE_SITE_URL is not set/);
    expect(() => siteOrigin("   ")).toThrow(/VITE_SITE_URL is not set/);
  });

  it("is https anywhere that is not this machine", () => {
    expect(siteOrigin("https://mohamedfayed.com")).toBe("https://mohamedfayed.com");
    expect(() => siteOrigin("http://mohamedfayed.com")).toThrow(/must be https/);
  });

  it("lets localhost be plain http, which has no certificate to have", () => {
    expect(siteOrigin("http://localhost:4173")).toBe("http://localhost:4173");
    expect(siteOrigin("http://127.0.0.1:4173")).toBe("http://127.0.0.1:4173");
  });

  it("is the root, and keeps no trailing slash", () => {
    expect(siteOrigin("https://mohamedfayed.com/")).toBe("https://mohamedfayed.com");
    expect(() => siteOrigin("https://mohamedfayed.com/ar")).toThrow(/must be the site's root/);
    expect(() => siteOrigin("mohamedfayed.com")).toThrow(/not an address/);
  });
});

describe("robots.txt", () => {
  const text = robotsTxt(ORIGIN);

  it("names the sitemap", () => {
    expect(text).toContain(`Sitemap: ${ORIGIN}/sitemap.xml`);
  });

  it("keeps crawlers out of the dashboard, the doors and the lessons", () => {
    expect(text).toContain("Disallow: /admin");
    for (const segment of ["login", "register", "account", "devices", "learn", "coming-soon"]) {
      expect(text).toContain(`Disallow: /${segment}`);
      for (const lang of LANGS) expect(text).toContain(`Disallow: /${lang}/${segment}`);
    }
  });

  it("leaves the public pages alone", () => {
    for (const path of ["/ar", "/en", "/ar/course", "/en/privacy"]) {
      expect(text).not.toContain(`Disallow: ${path}\n`);
    }
  });
});

describe("sitemap.xml", () => {
  const xml = sitemapXml(ORIGIN);

  it("holds every public page in both languages", () => {
    for (const lang of LANGS) {
      for (const path of ["", "/course", "/content", "/privacy", "/terms", "/refund"]) {
        expect(xml).toContain(`<loc>${ORIGIN}/${lang}${path}</loc>`);
      }
    }
    expect(xml.match(/<loc>/g)).toHaveLength(12);
  });

  it("holds nothing a crawler is told to stay out of", () => {
    for (const path of ["/admin", "/login", "/learn", "/account", "/coming-soon"]) {
      expect(xml).not.toContain(path);
    }
  });
});
