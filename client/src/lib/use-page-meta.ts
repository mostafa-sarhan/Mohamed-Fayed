import { useEffect } from "react";
import { useBrandedTitle } from "./use-page-title";

/**
 * The title and the description a shared link shows, for the length of a
 * page's stay.
 *
 * Set here rather than in index.html because index.html is one file and this
 * site is two languages: an Arabic page whose description is English is what
 * a search engine and a pasted link would both show. Every tag is put back
 * the way it was found on the way out, so a page that sets none of this is
 * never left wearing another page's.
 *
 * This is the only hook that writes a description or an `og:` tag. There was
 * briefly a second one beside it, setting the description half of this while
 * `usePageTitle` set the title — two hooks writing the same three tags, which
 * on a page that used both meant whichever ran last won. One hook sets all of
 * it, or a page sets only its tab with `usePageTitle`.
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
  /** Path to the picture a shared link shows, from the site's root. */
  image?: string;
};

export function usePageMeta({
  title,
  shareTitle,
  description,
  brand = false,
  image = "/home/trailer.jpg",
}: PageMeta): void {
  const branded = useBrandedTitle(title);
  const tab = brand ? branded : title;
  const shared = shareTitle ?? tab;

  useEffect(() => {
    const previousTitle = document.title;
    document.title = tab;

    const tags = [
      ensureMeta("name", "description"),
      ensureMeta("property", "og:title"),
      ensureMeta("property", "og:description"),
      ensureMeta("property", "og:type"),
      ensureMeta("property", "og:image"),
      ensureMeta("name", "twitter:card"),
    ];
    const previous = tags.map((tag) => tag.content);

    tags[0]!.content = description;
    tags[1]!.content = shared;
    tags[2]!.content = description;
    tags[3]!.content = "website";
    // An absolute URL: a relative one is not followed by the services that
    // unfurl a shared link.
    tags[4]!.content = new URL(image, window.location.origin).href;
    tags[5]!.content = "summary_large_image";

    return () => {
      document.title = previousTitle;
      tags.forEach((tag, index) => {
        tag.content = previous[index] ?? "";
      });
    };
  }, [tab, shared, description, image]);
}

function ensureMeta(attribute: "name" | "property", value: string): HTMLMetaElement {
  const existing = document.head.querySelector<HTMLMetaElement>(`meta[${attribute}="${value}"]`);
  if (existing) return existing;

  const tag = document.createElement("meta");
  tag.setAttribute(attribute, value);
  document.head.append(tag);
  return tag;
}
