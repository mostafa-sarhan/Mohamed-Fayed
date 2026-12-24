import { Audiences } from "../features/home/Audiences";
import { Curriculum } from "../features/home/Curriculum";
import { Faq } from "../features/home/Faq";
import { Gallery } from "../features/home/Gallery";
import { Facts, Hero, Trailer } from "../features/home/Hero";
import { Mentor } from "../features/home/Mentor";
import { Price } from "../features/home/Price";
import { Scene } from "../features/home/Scene";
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
  /*
   * The built-in page, with what the owner has saved laid over it — and,
   * inside the dashboard's preview frame, with what they are typing laid
   * over that. The sections below still take their words as props and still
   * know nothing about where they came from, which is what stage C promised.
   */
  const content = useSiteContent(lang);
  usePreviewFrame();

  /*
   * The title is the brand on its own — no "page — brand", because this is
   * the page the brand names — and the description is this language's.
   */
  usePageMeta({
    title: t.common.brand,
    shareTitle: content.meta.title,
    description: content.meta.description,
    page: "home",
  });

  const joinHref = joinCourse({ user, lang });
  // Both wait for the owner's number: one is a chat with him, and the other
  // ends in one. The second is for somebody who has not bought the course.
  const contactHref = useWhatsAppHref();
  const { instapay } = usePaySettings();
  const instapayHref = instapay && !isLearner(user) ? `${joinHref}?pay=instapay` : null;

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
