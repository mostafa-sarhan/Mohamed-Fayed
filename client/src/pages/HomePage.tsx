import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { SOCIALS } from "../config/site";
import { Audiences } from "../features/home/Audiences";
import { Curriculum } from "../features/home/Curriculum";
import { Faq } from "../features/home/Faq";
import { Gallery } from "../features/home/Gallery";
import { Facts, Hero, Trailer } from "../features/home/Hero";
import { Mentor } from "../features/home/Mentor";
import { Price } from "../features/home/Price";
import { Scene } from "../features/home/Scene";
import { useSiteContent } from "../features/home/use-site-content";
import { joinCourse } from "../features/auth/destinations";
import { useAuth } from "../features/auth/useAuth";
import { useI18n } from "../i18n/useI18n";

/**
 * The home page: nine sections, in the order the design has them.
 *
 * **It is the only file that reads the content.** Every section below takes
 * what it says as a prop and knows nothing about where the words came from —
 * which is why the owner's editor turned out to be a change to this one
 * line: `homeContent(lang)` became `useSiteContent(lang)`, a fetch with the
 * built-in copy as its fallback, and not one section was touched.
 *
 * The same is true of where the buttons go. Every "Join the course" on the
 * page is handed a path worked out once, here, by the one function that
 * decides it everywhere on the site.
 */
export function HomePage() {
  const { t, lang } = useI18n();
  const { user } = useAuth();
  const { pathname, search } = useLocation();
  /*
   * The built-in page, with what the owner has saved laid over it — and,
   * inside the dashboard's preview frame, with what they are typing laid
   * over that. The sections below still take their words as props and still
   * know nothing about where they came from, which is what stage C promised.
   */
  const content = useSiteContent(lang);

  /*
   * The title is the brand on its own — no "page — brand", because this is
   * the page the brand names — and the description is this language's.
   *
   * Set here rather than in index.html because index.html is one file and
   * this site is two languages: an Arabic page whose description is English
   * is what a search engine and a shared link would both show.
   */
  useEffect(() => {
    const previousTitle = document.title;
    document.title = t.common.brand;

    const tags = [
      ensureMeta("name", "description"),
      ensureMeta("property", "og:title"),
      ensureMeta("property", "og:description"),
      ensureMeta("property", "og:type"),
      ensureMeta("property", "og:image"),
      ensureMeta("name", "twitter:card"),
    ];
    const previous = tags.map((tag) => tag.content);

    tags[0]!.content = content.meta.description;
    tags[1]!.content = content.meta.title;
    tags[2]!.content = content.meta.description;
    tags[3]!.content = "website";
    // An absolute URL: a relative one is not followed by the services that
    // unfurl a shared link.
    tags[4]!.content = new URL("/home/trailer.jpg", window.location.origin).href;
    tags[5]!.content = "summary_large_image";

    return () => {
      document.title = previousTitle;
      tags.forEach((tag, index) => {
        tag.content = previous[index] ?? "";
      });
    };
  }, [t.common.brand, content.meta]);

  const from = pathname + search;
  const joinHref = joinCourse({ user, lang }, from);
  /*
   * "Pay with InstaPay on WhatsApp" and "Contact us" both need a number, and
   * there is not one yet. A link to nowhere beside a price is worse than no
   * link, so each is simply not drawn until the number is filled in — the
   * settings stage puts it in the dashboard, and the same `null` becomes a
   * string.
   */
  const instapayHref = SOCIALS.find((social) => social.name === "whatsapp")?.href ?? null;

  return (
    <>
      <Hero content={content} joinHref={joinHref} instapayHref={instapayHref} />
      <Trailer content={content} />
      <Facts facts={content.facts} />
      <Scene content={content} />
      <Gallery content={content} />
      <Audiences content={content} />
      <Curriculum content={content} />
      <Mentor content={content} />
      <Price content={content} joinHref={joinHref} instapayHref={instapayHref} />
      <Faq content={content} contactHref={instapayHref} />
    </>
  );
}

/** Finds a meta tag, or makes one, so the page works from any index.html. */
function ensureMeta(attribute: "name" | "property", value: string): HTMLMetaElement {
  const existing = document.head.querySelector<HTMLMetaElement>(
    `meta[${attribute}="${value}"]`,
  );
  if (existing) return existing;

  const tag = document.createElement("meta");
  tag.setAttribute(attribute, value);
  document.head.append(tag);
  return tag;
}
