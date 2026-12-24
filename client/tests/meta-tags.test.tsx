import { render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { usePageMeta, type PageMeta } from "../src/lib/use-page-meta";
import { WithLanguage } from "./helpers/i18n";

/**
 * The head, while a page is open.
 *
 * `index.html` ships a description, the `og:` tags, the canonical link and
 * the two `hreflang` links of its own, written in at build time so the apps
 * that draw link previews — none of which run JavaScript — have something to
 * read. The risk that creates is two of each in the head, one from the build
 * and one from the page, with nothing saying which a reader should believe.
 * So the count is what these tests watch, on the way in and on the way out,
 * together with the built values coming back when a page leaves.
 */

const SELECTORS = [
  'meta[name="description"]',
  'meta[property="og:description"]',
  'meta[property="og:title"]',
  'meta[property="og:image"]',
  'meta[property="og:url"]',
  'link[rel="canonical"]',
  'link[rel="alternate"][hreflang="ar"]',
  'link[rel="alternate"][hreflang="en"]',
  'link[rel="alternate"][hreflang="x-default"]',
] as const;

function Page(props: PageMeta) {
  usePageMeta(props);
  return <p>a page</p>;
}

function show(props: PageMeta, lang: "ar" | "en" = "en") {
  return render(
    <WithLanguage lang={lang}>
      <Page {...props} />
    </WithLanguage>,
  );
}

/**
 * What the built `index.html` carries before the app has mounted anything:
 * the approved copy and picture, and every address pointing at the home page
 * in the language the file was built for.
 */
function shipBuiltTags() {
  document.head.innerHTML = [
    '<meta name="description" content="site description">',
    '<meta property="og:title" content="site title">',
    '<meta property="og:description" content="site description">',
    '<meta property="og:image" content="https://example.com/share-en.jpg">',
    '<meta property="og:url" content="https://example.com/en">',
    '<link rel="canonical" href="https://example.com/en">',
    '<link rel="alternate" hreflang="ar" href="https://example.com/ar">',
    '<link rel="alternate" hreflang="en" href="https://example.com/en">',
    '<link rel="alternate" hreflang="x-default" href="https://example.com/ar">',
  ].join("");
}

function count(selector: string): number {
  return document.head.querySelectorAll(selector).length;
}

function contentOf(selector: string): string | null {
  const tag = document.head.querySelector(selector);
  return tag?.getAttribute("content") ?? tag?.getAttribute("href") ?? null;
}

/** jsdom's own address, which is what a page's canonical is built from. */
const HERE = "http://localhost:3000";

afterEach(() => {
  document.head.innerHTML = "";
});

describe("the tags a page sets", () => {
  it("changes the tags the build wrote rather than adding its own", () => {
    shipBuiltTags();
    show({ description: "the refund policy", title: "Refunds", page: "refund" });

    for (const selector of SELECTORS) expect(count(selector), selector).toBe(1);
    expect(contentOf('meta[name="description"]')).toBe("the refund policy");
    expect(contentOf('meta[property="og:description"]')).toBe("the refund policy");
    expect(contentOf('meta[property="og:title"]')).toBe("Refunds");
  });

  it("puts the built values back on the way out", () => {
    shipBuiltTags();
    const page = show({ description: "the refund policy", title: "Refunds", page: "refund" });
    page.unmount();

    for (const selector of SELECTORS) expect(count(selector), selector).toBe(1);
    expect(contentOf('meta[name="description"]')).toBe("site description");
    expect(contentOf('meta[property="og:title"]')).toBe("site title");
    expect(contentOf('meta[property="og:description"]')).toBe("site description");
    expect(contentOf('meta[property="og:url"]')).toBe("https://example.com/en");
    expect(contentOf('link[rel="canonical"]')).toBe("https://example.com/en");
    expect(contentOf('link[rel="alternate"][hreflang="ar"]')).toBe("https://example.com/ar");
    expect(contentOf('link[rel="alternate"][hreflang="en"]')).toBe("https://example.com/en");
    expect(contentOf('link[rel="alternate"][hreflang="x-default"]')).toBe(
      "https://example.com/ar",
    );
  });

  /** The dev server leaves the address-carrying tags out, and a head could
   *  reach this hook with nothing in it at all. */
  it("creates a tag that is missing, and takes that one away again", () => {
    const page = show({ description: "the refund policy", title: "Refunds", page: "refund" });

    for (const selector of SELECTORS) {
      // No page passes a picture, so og:image is the one tag not created.
      if (selector === 'meta[property="og:image"]') continue;
      expect(count(selector), selector).toBe(1);
    }

    page.unmount();
    for (const selector of SELECTORS) expect(count(selector), selector).toBe(0);
  });

  it("leaves one of each however many pages have been opened", () => {
    shipBuiltTags();

    for (const name of ["refund", "terms", "privacy"] as const) {
      const page = show({ description: `the ${name} policy`, title: name, page: name });
      for (const selector of SELECTORS) expect(count(selector), selector).toBe(1);
      page.unmount();
      for (const selector of SELECTORS) expect(count(selector), selector).toBe(1);
    }

    expect(contentOf('meta[property="og:title"]')).toBe("site title");
  });

  /** A page with no title of its own leaves og:title alone entirely. */
  it("touches og:title only when it was given one", () => {
    shipBuiltTags();
    show({ description: "the refund policy", title: "Refunds", brand: true, page: "refund" });

    expect(count('meta[property="og:title"]')).toBe(1);
    expect(contentOf('meta[property="og:title"]')).toContain("Refunds");
  });
});

/**
 * The approved share picture.
 *
 * It used to be replaced on every page by the trailer's poster, which is a
 * still from a film and not the 1200×630 card the copy was approved with —
 * so every link anyone pasted, from any page, unfurled with the wrong
 * picture. A page keeps it by saying nothing.
 */
describe("the picture a shared link shows", () => {
  it("is left exactly as the build wrote it when a page brings none", () => {
    shipBuiltTags();
    show({ description: "the refund policy", title: "Refunds", page: "refund" });

    expect(count('meta[property="og:image"]')).toBe(1);
    expect(contentOf('meta[property="og:image"]')).toBe("https://example.com/share-en.jpg");
  });

  it("is replaced, absolutely, by a page that brings its own", () => {
    shipBuiltTags();
    show({
      description: "the refund policy",
      title: "Refunds",
      page: "refund",
      image: "/home/trailer.jpg",
    });

    expect(count('meta[property="og:image"]')).toBe(1);
    expect(contentOf('meta[property="og:image"]')).toBe(`${HERE}/home/trailer.jpg`);
  });
});

/**
 * The address a page claims.
 *
 * The built head names the home page in all four tags, because it is written
 * before there is an address to be on. Every public page rewrites them, or
 * /ar/course and the three policies all tell a search engine that they are
 * the home page — which is the one thing that makes a search engine drop
 * them.
 */
describe("the address a page claims", () => {
  it("is its own, not the home page's", () => {
    shipBuiltTags();
    show({ description: "the course", title: "Course", page: "course" }, "ar");

    expect(contentOf('link[rel="canonical"]')).toBe(`${HERE}/ar/course`);
    expect(contentOf('meta[property="og:url"]')).toBe(`${HERE}/ar/course`);
  });

  it("names the same page in the other language, not its front door", () => {
    shipBuiltTags();
    show({ description: "the course", title: "Course", page: "course" }, "ar");

    expect(contentOf('link[rel="alternate"][hreflang="ar"]')).toBe(`${HERE}/ar/course`);
    expect(contentOf('link[rel="alternate"][hreflang="en"]')).toBe(`${HERE}/en/course`);
    expect(contentOf('link[rel="alternate"][hreflang="x-default"]')).toBe(`${HERE}/ar/course`);
  });

  it("is the language's own root on the home page", () => {
    shipBuiltTags();
    show({ description: "the site", title: "Mohamed Fayed", page: "home" }, "en");

    expect(contentOf('link[rel="canonical"]')).toBe(`${HERE}/en`);
    expect(contentOf('link[rel="alternate"][hreflang="ar"]')).toBe(`${HERE}/ar`);
  });

  /**
   * A page that asks not to be indexed has none at all: the built canonical
   * would have it claiming to be the home page, which is worse than silence.
   */
  it("is absent on a page that asks not to be indexed", () => {
    shipBuiltTags();
    const page = show({ description: "not found", title: "Not found" });

    expect(count('link[rel="canonical"]')).toBe(0);
    expect(count('link[rel="alternate"][hreflang="ar"]')).toBe(0);
    expect(count('link[rel="alternate"][hreflang="en"]')).toBe(0);
    expect(count('link[rel="alternate"][hreflang="x-default"]')).toBe(0);

    /* And the build's are back the moment it leaves, for the page after it. */
    page.unmount();
    expect(contentOf('link[rel="canonical"]')).toBe("https://example.com/en");
    expect(contentOf('link[rel="alternate"][hreflang="en"]')).toBe("https://example.com/en");
  });
});
