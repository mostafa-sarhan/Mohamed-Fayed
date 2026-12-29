import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { Audiences } from "../features/home/Audiences";
import { Curriculum } from "../features/home/Curriculum";
import { Faq } from "../features/home/Faq";
import { Gallery } from "../features/home/Gallery";
import { Facts, Hero, Trailer } from "../features/home/Hero";
import { Mentor } from "../features/home/Mentor";
import { Price } from "../features/home/Price";
import { Scene } from "../features/home/Scene";
import { pageWords } from "../features/home/page-words";
import { usePreviewFrame } from "../features/home/preview-frame";
import { useSiteContent } from "../features/home/use-site-content";
import { useWhatsAppHref } from "../features/home/use-site-settings";
import { isLearner, joinCourse } from "../features/auth/destinations";
import { usePaySettings } from "../features/course/use-pay-settings";
import { useAuth } from "../features/auth/useAuth";
import { useI18n } from "../i18n/useI18n";
import { usePageMeta } from "../lib/use-page-meta";
import "../features/home/home.css";

/**
 * The home page: nine sections, in the order the design has them.
 *
 * **It is the only file that reads the content.** Every section below takes
 * what it says as a prop and knows nothing about where the words came from.
 *
 * The same is true of where the buttons go. Every "Join the course" on the
 * page is handed a path worked out once, here, by the one function that
 * decides it everywhere on the site.
 */
export function HomePage() {
  const { t, lang } = useI18n();
  const { user } = useAuth();
  // What the owner saved and nothing else, so there is nothing older to see
  // while it is on its way.
  const { content, failed, retry } = useSiteContent(lang);
  usePreviewFrame();

  // A link to one section is followed once there are sections: `SiteLayout`
  // looked for it before the content had come.
  const { hash } = useLocation();
  const ready = content !== null;
  useEffect(() => {
    if (ready && hash !== "") document.getElementById(hash.slice(1))?.scrollIntoView();
    // Only on arrival. After that the layout sees every change of the hash.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  /*
   * The title is the brand on its own — no "page — brand", because this is
   * the page the brand names — and the description is this language's.
   */
  const { meta } = pageWords(lang);
  usePageMeta({
    title: t.common.brand,
    shareTitle: meta.title,
    description: meta.description,
    page: "home",
  });

  const joinHref = joinCourse({ user, lang });
  // Both wait for the owner's number: one is a chat with him, and the other
  // ends in one. The second is for somebody who has not bought the course.
  const contactHref = useWhatsAppHref();
  const { instapay } = usePaySettings();
  const instapayHref = instapay && !isLearner(user) ? `${joinHref}?pay=instapay` : null;

  if (content === null) {
    return (
      <div className="hm hm-wait" aria-busy={!failed}>
        {failed ? (
          <p role="alert">
            {t.common.notLoaded}
            <button type="button" className="hm-again" onClick={retry}>
              {t.common.tryAgain}
            </button>
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <div className="hm">
      <Hero content={content} joinHref={joinHref} instapayHref={instapayHref} />
      <Trailer content={content} />
      <Facts facts={content.facts} />
      <Scene content={content} />
      <Gallery content={content} />
      <Audiences content={content} />
      <Curriculum content={content} />
      <Mentor content={content} />
      <Price content={content} joinHref={joinHref} instapayHref={instapayHref} />
      <Faq content={content} contactHref={contactHref} />
    </div>
  );
}
