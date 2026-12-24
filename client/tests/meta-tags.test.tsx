import { render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { useMetaDescription } from "../src/lib/use-meta-description";

/**
 * The description tags, while a page is open.
 *
 * `index.html` now ships `description`, `og:title` and `og:description` of
 * its own, written in at build time so the apps that draw link previews —
 * none of which run JavaScript — have something to read. The risk that
 * creates is two of each tag in the head, one from the build and one from
 * the page, with nothing saying which a reader should believe. So the count
 * is what these tests watch, on the way in and on the way out.
 */

const SELECTORS = [
  'meta[name="description"]',
  'meta[property="og:description"]',
  'meta[property="og:title"]',
] as const;

function Page({ description, title }: { description: string; title?: string }) {
  useMetaDescription(description, title);
  return <p>a page</p>;
}

/** What the built `index.html` carries before the app has mounted anything. */
function shipBuiltTags() {
  document.head.innerHTML = [
    '<meta name="description" content="site description">',
    '<meta property="og:title" content="site title">',
    '<meta property="og:description" content="site description">',
  ].join("");
}

function count(selector: string): number {
  return document.head.querySelectorAll(selector).length;
}

function contentOf(selector: string): string | null {
  return document.head.querySelector(selector)?.getAttribute("content") ?? null;
}

afterEach(() => {
  document.head.innerHTML = "";
});

describe("the description a page sets", () => {
  it("changes the tags the build wrote rather than adding its own", () => {
    shipBuiltTags();
    render(<Page description="the refund policy" title="Refunds" />);

    for (const selector of SELECTORS) expect(count(selector)).toBe(1);
    expect(contentOf('meta[name="description"]')).toBe("the refund policy");
    expect(contentOf('meta[property="og:description"]')).toBe("the refund policy");
    expect(contentOf('meta[property="og:title"]')).toBe("Refunds");
  });

  it("puts the built values back on the way out", () => {
    shipBuiltTags();
    const page = render(<Page description="the refund policy" title="Refunds" />);
    page.unmount();

    for (const selector of SELECTORS) expect(count(selector)).toBe(1);
    expect(contentOf('meta[name="description"]')).toBe("site description");
    expect(contentOf('meta[property="og:title"]')).toBe("site title");
    expect(contentOf('meta[property="og:description"]')).toBe("site description");
  });

  /** The dev server leaves the address-carrying tags out, and a head could
   *  reach this hook with nothing in it at all. */
  it("creates a tag that is missing, and takes that one away again", () => {
    const page = render(<Page description="the refund policy" title="Refunds" />);

    for (const selector of SELECTORS) expect(count(selector)).toBe(1);

    page.unmount();
    for (const selector of SELECTORS) expect(count(selector)).toBe(0);
  });

  it("leaves one of each however many pages have been opened", () => {
    shipBuiltTags();

    for (const name of ["Refunds", "Terms", "Privacy"]) {
      const page = render(<Page description={`the ${name} policy`} title={name} />);
      for (const selector of SELECTORS) expect(count(selector)).toBe(1);
      page.unmount();
      for (const selector of SELECTORS) expect(count(selector)).toBe(1);
    }

    expect(contentOf('meta[property="og:title"]')).toBe("site title");
  });

  /** A page with no title of its own leaves og:title alone entirely. */
  it("touches og:title only when it was given one", () => {
    shipBuiltTags();
    render(<Page description="the refund policy" />);

    expect(count('meta[property="og:title"]')).toBe(1);
    expect(contentOf('meta[property="og:title"]')).toBe("site title");
  });
});
