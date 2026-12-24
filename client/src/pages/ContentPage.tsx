import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useAuth } from "../features/auth/useAuth";
import { isLearner, joinCourse } from "../features/auth/destinations";
import { Drawers, WaitingDrawers } from "../features/content/Contents";
import { buildModules, moduleFromHash } from "../features/content/rows";
import { ArrowGlyph } from "../features/course/glyphs";
import { spoken } from "../features/course/lengths";
import { moduleHash } from "../features/course/numbering";
import { Reach } from "../features/course/Reach";
import { useWay } from "../features/course/use-outline";
import { useSelling } from "../features/course/use-selling";
import { lessonHref } from "../features/learn/learn.api";
import { useCourse } from "../features/learn/use-course";
import { useI18n } from "../i18n/useI18n";
import { prefersReducedMotion } from "../lib/motion";
import { formatNumber } from "../lib/relative-time";
import { usePageMeta } from "../lib/use-page-meta";
import "../features/course/course.css";
import "../features/content/content.css";

/**
 * Everything inside the course, at `/ar/content` and `/en/content`.
 *
 * Before the lessons are published it is the same page with the built-in
 * list in it: everything locked, no lengths, nothing called free. It is never
 * an empty page.
 */
export function ContentPage() {
  const { t, lang, locale } = useI18n();
  const { user } = useAuth();
  const { hash } = useLocation();

  usePageMeta({
    title: t.content.meta.title,
    description: t.content.meta.description,
    page: "content",
  });

  const way = useWay(lang);
  const enrolled = isLearner(user);
  const selling = useSelling();

  /* The student's own outline, for the one thing the public one cannot have:
     which lessons he has finished. A visitor never makes this request. */
  const course = useCourse({ enabled: enrolled });
  const completed = new Set(
    (course.outline?.modules ?? []).flatMap((module) =>
      module.lessons.filter((lesson) => lesson.isCompleted).map((lesson) => lesson.id),
    ),
  );

  const modules = buildModules({
    modules: way.modules,
    // Before the lessons are out there is nothing for a student to open.
    enrolled: enrolled && way.isLive,
    completed,
    lockedHref: joinCourse({ user, lang }),
    lessonHref: (lessonId) => lessonHref(lang, lessonId),
  });

  /* Which drawers are open. The first, unless the address names another. */
  const count = way.modules.length;
  const named = moduleFromHash(hash, count);
  const [open, setOpen] = useState<ReadonlySet<number>>(() => new Set([named ?? 0]));

  useEffect(() => {
    if (way.loading || named === null) return;
    setOpen((was) => (was.has(named) ? was : new Set([...was, named])));
    document.getElementById(moduleHash(named))?.scrollIntoView({
      behavior: prefersReducedMotion() ? "auto" : "smooth",
      block: "start",
    });
  }, [named, way.loading]);

  const toggle = (index: number): void => {
    setOpen((was) => {
      const next = new Set(was);
      if (!next.delete(index)) next.add(index);
      return next;
    });
  };

  const time = spoken(way.secondsTotal, locale, t.content);
  const counts = [count, formatNumber(count, locale)] as const;
  const lessons = [way.lessonsTotal, formatNumber(way.lessonsTotal, locale)] as const;
  const summary =
    way.lessonsTotal === 0
      ? t.content.summaryModulesOnly(...counts)
      : time === null
        ? t.content.summaryNoTime(...counts, ...lessons)
        : t.content.summary(...counts, ...lessons, time);

  const reachable = selling.settings.whatsappHref !== null || selling.settings.emailHref !== null;

  return (
    <div className="co">
      <header className="co-head">
        <h1>{t.content.heading}</h1>
        {/* No count while it is still being fetched, or could not be. */}
        {way.loading || way.failed ? null : <p>{summary}</p>}
      </header>

      {way.loading ? (
        <WaitingDrawers />
      ) : way.failed ? (
        <section className="co-failed" role="alert">
          <h2>{t.content.failed.heading}</h2>
          <p>{t.content.failed.detail}</p>
          <button type="button" className="cp-join" onClick={way.retry}>
            <span>{t.content.failed.again}</span>
            <i aria-hidden="true">
              <ArrowGlyph />
            </i>
          </button>
        </section>
      ) : (
        <>
          <Drawers modules={modules} open={open} onToggle={toggle} />

          {/* The green box only when pressing it can really end in the course:
              for a student there is nothing left to sell, and while nobody
              can buy yet it would be a promise the next page takes back. */}
          {enrolled || selling.state === "loading" ? null : selling.state === "open" ? (
            <div className="co-join-box">
              <div>
                <h2>{t.content.end.heading}</h2>
                <p>{t.content.end.detail}</p>
              </div>
              <Link className="cp-join" to={joinCourse({ user, lang })}>
                <span>{t.content.end.join}</span>
                <i aria-hidden="true">
                  <ArrowGlyph />
                </i>
              </Link>
            </div>
          ) : reachable ? (
            <div className="co-soon">
              <div>
                <h2>{t.content.soon.heading}</h2>
                <p>{t.content.soon.detail}</p>
              </div>
              <Reach settings={selling.settings} />
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
