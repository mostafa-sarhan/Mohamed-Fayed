import { useEffect } from "react";
import { useI18n } from "../i18n/useI18n";
import { LANGS } from "../i18n/lang";
import { pagePath, type PageKey } from "../routes/paths";
import { useBrandedTitle } from "./use-page-title";

/**
 * The title, the description and the address a page claims, for the length
 * of its stay.
 *
 * Set here rather than in index.html because index.html is one file and this
 * site is two languages and several pages: an Arabic page whose description
 * is English is what a search engine and a pasted link would both show, and
 * a canonical link written at build time says "home page" on every address
 * the app answers on. Every tag is put back the way it was found on the way
 * out — a tag that was in the built head gets its value back, one this hook
 * had to create is taken away again — so a page that sets none of this is
 * never left wearing another page's.
 *
 * This is the only hook that writes a description, an `og:` tag or the
 * address tags. There was briefly a second one beside it, setting the
 * description half of this while `usePageTitle` set the title — two hooks
 * writing the same three tags, which on a page that used both meant
 * whichever ran last won. One hook sets all of it, or a page sets only its
 * tab with `usePageTitle`.
 *
 * `brand` is how a page says which kind of title it has. The home page and
 * the course page are named by the brand already — "Mohamed Fayed — Mohamed
 * Fayed" is not a tab anybody wants — so they pass the complete sentence and
 * leave it off. A policy is "Refund policy" and wants the brand after it,
 * exactly as every page that uses `usePageTitle` does.
 */
export type PageMeta = {
  /** The tab's title. */
  title: string;
  /**
   * The title a shared link unfurls with, when it is not the tab's.
   *
   * The home page's tab says "Mohamed Fayed" and nothing else, because that
   * is the page the brand names; a link to it pasted into WhatsApp has room
   * to say what the site is, and should. Everywhere else the two are the
   * same sentence and this is left out.
   */
  shareTitle?: string;
  description: string;
  /** Put the brand after the title, the way `usePageTitle` does. */
  brand?: boolean;
  /**
   * Which page this is, for the canonical link, `og:url` and the two
   * `hreflang` links.
   *
   * The built head carries one of each, and every one of them names the home
   * page: it is written once, before there is an address to be on. So each
   * public page says which it is and those tags are rewritten to its own
   * address — `/ar/course` claims `/ar/course`, and points at `/en/course`
   * as its English twin.
   *
   * **Left out by a page that asks not to be indexed**, which is what makes
   * this optional. A page carrying `noindex` has no canonical at all: the
   * built one would have it claiming to be the home page, and a page that is
   * not in the index has nothing to be the canonical of. Those four tags are
   * taken out of the head while such a page is open and put back on the way
   * out.
   *
   * It is a `PageKey` rather than a path so that the addresses still come
   * from `routes/paths.ts` and nowhere else, and so a page cannot claim one
   * that does not exist.
   */
  page?: PageKey;
  /**
   * Path to the picture a shared link shows, from the site's root.
   *
   * Left out by every page there is today, and that is the point: the build
   * writes the approved share picture, 1200×630 with its own dimensions and
   * alt beside it, and a page that says nothing keeps it. Passing one here
   * replaces the picture only — the dimensions in the built head still
   * describe the approved one, so a page that brings its own wants the same
   * shape.
   */
  image?: string;
};

export function usePageMeta({
  title,
  shareTitle,
  description,
  brand = false,
  page,
  image,
}: PageMeta): void {
  const { lang } = useI18n();
  const branded = useBrandedTitle(title);
  const tab = brand ? branded : title;
  const shared = shareTitle ?? tab;

  useEffect(() => {
    const previousTitle = document.title;
    document.title = tab;

    /* How to put the head back, collected as it is changed. */
    const undo: (() => void)[] = [];

    /** Change a tag, remembering what it said, or make one and own it. */
    const write = (
      selector: string,
      make: () => HTMLElement,
      attribute: string,
      value: string,
    ): void => {
      const existing = document.head.querySelector<HTMLElement>(selector);
      if (existing) {
        const previous = existing.getAttribute(attribute);
        existing.setAttribute(attribute, value);
        undo.push(() => {
          if (previous === null) existing.removeAttribute(attribute);
          else existing.setAttribute(attribute, previous);
        });
        return;
      }

      const tag = make();
      tag.setAttribute(attribute, value);
      document.head.append(tag);
      undo.push(() => {
        tag.remove();
      });
    };

    /** Take a tag out of the head for as long as this page is open. */
    const withdraw = (selector: string): void => {
      const tag = document.head.querySelector<HTMLElement>(selector);
      if (!tag) return;
      const next = tag.nextSibling;
      tag.remove();
      undo.push(() => {
        document.head.insertBefore(tag, next);
      });
    };

    const metaTag = (attribute: "name" | "property", value: string) => (): HTMLElement => {
      const tag = document.createElement("meta");
      tag.setAttribute(attribute, value);
      return tag;
    };

    const linkTag = (rel: string, hreflang?: string) => (): HTMLElement => {
      const tag = document.createElement("link");
      tag.setAttribute("rel", rel);
      if (hreflang !== undefined) tag.setAttribute("hreflang", hreflang);
      return tag;
    };

    const setMeta = (attribute: "name" | "property", value: string, content: string): void => {
      write(`meta[${attribute}="${value}"]`, metaTag(attribute, value), "content", content);
    };

    setMeta("name", "description", description);
    setMeta("property", "og:title", shared);
    setMeta("property", "og:description", description);
    setMeta("property", "og:type", "website");
    setMeta("name", "twitter:card", "summary_large_image");

    if (image !== undefined) {
      // An absolute URL: a relative one is not followed by the services that
      // unfurl a shared link.
      setMeta("property", "og:image", new URL(image, window.location.origin).href);
    }

    if (page === undefined) {
      /* noindex: see `page` above. */
      withdraw('link[rel="canonical"]');
      withdraw('link[rel="alternate"][hreflang="x-default"]');
      for (const other of LANGS) withdraw(`link[rel="alternate"][hreflang="${other}"]`);
    } else {
      const { origin } = window.location;
      const here = `${origin}${pagePath(lang, page)}`;

      write('link[rel="canonical"]', linkTag("canonical"), "href", here);
      setMeta("property", "og:url", here);

      for (const other of LANGS) {
        write(
          `link[rel="alternate"][hreflang="${other}"]`,
          linkTag("alternate", other),
          "href",
          `${origin}${pagePath(other, page)}`,
        );
      }
      /* Arabic is the default, and this page's Arabic form — not the site's
         front door, which is what the built head says. */
      write(
        'link[rel="alternate"][hreflang="x-default"]',
        linkTag("alternate", "x-default"),
        "href",
        `${origin}${pagePath("ar", page)}`,
      );
    }

    return () => {
      document.title = previousTitle;
      /* Backwards: a tag withdrawn before another was changed goes back
         into the head it came out of. */
      for (const step of undo.reverse()) step();
    };
  }, [tab, shared, description, image, page, lang]);
}
