import { Link } from "react-router-dom";
import { useI18n } from "../i18n/useI18n";
import { formatNumber } from "../lib/relative-time";
import { usePageMeta } from "../lib/use-page-meta";
import { useAuth } from "../features/auth/useAuth";
import { isLearner, payHref } from "../features/auth/destinations";
import { useLinks } from "../routes/use-links";
import { hrefTo } from "../routes/links";
import { Modules, WaitingRows } from "../features/content/Contents";
import { buildModules } from "../features/content/rows";
import { spoken } from "../features/course/lengths";
import { useWay } from "../features/course/use-outline";
import { useCourse } from "../features/learn/use-course";
import { lessonHref } from "../features/learn/learn.api";
import "../features/content/content.css";
import "../features/course/course.css";

/**
 * The whole course written out, at `/ar/content` and `/en/content`.
 *
 * It exists because the course page's module list is a sideways row built
 * for a glance, and the question "what is actually in it?" deserves a page
 * somebody can read top to bottom, search with ctrl-F and send to a friend.
 *
 * **It is the same outline, drawn differently.** No new server route: the
 * public outline the course page already asks for is what fills this, and
 * for a student who has the course his own outline is asked for as well, for
 * the ticks. Nothing is invented and nothing is hidden — a name is printed
 * exactly as the owner typed it.
 *
 * **The padlocks are a picture.** Every locked row is a link to the payment
 * section of the course page, never to a lesson, and this page asks the
 * server for no film at all. What keeps a lesson shut is the server, exactly
 * as before; `paid-content.test.ts` is where that is proved and this page
 * changes nothing about it.
 */
export function ContentPage() {
  const { t, lang, locale } = useI18n();
  const { user } = useAuth();
  const { to } = useLinks();
  const enrolled = isLearner(user);

  usePageMeta({
    title: t.content.meta.title,
    description: t.content.meta.description,
    page: "content",
  });

  const way = useWay(lang);

  /*
   * The student's own outline, and only his.
   *
   * Asked for only when the session says he has the course, so a visitor
   * never makes a request the server would refuse. It carries one thing this
   * page wants that the public outline cannot have: which lessons he has
   * finished.
   */
  const course = useCourse({ enabled: enrolled });

  const completed = new Set(
    (course.outline?.modules ?? []).flatMap((module) =>
      module.lessons.filter((lesson) => lesson.isCompleted).map((lesson) => lesson.id),
    ),
  );

  const modules = buildModules({
    modules: way.modules,
    enrolled,
    completed,
    // A free lesson opens on the course page, in the doors, with the film
    // already chosen. The id is a public lesson id and the doors refuse
    // anything that is not one of the free ones.
    freeHref: (lessonId) => hrefTo(lang, "course", { lesson: lessonId }, "lessons"),
    lockedHref: payHref(lang),
    lessonHref: (lessonId) => lessonHref(lang, lessonId),
  });

  const time = spoken(way.secondsTotal, locale, t.content);
  const summary =
    way.isLive && way.lessonsTotal > 0 && time !== null
      ? t.content.summary(
          way.modules.length,
          formatNumber(way.modules.length, locale),
          way.lessonsTotal,
          formatNumber(way.lessonsTotal, locale),
          time,
        )
      : t.content.summaryModulesOnly(
          way.modules.length,
          formatNumber(way.modules.length, locale),
        );

  /*
   * Nothing to list, and the asking is over.
   *
   * The course is not published, or the server did not answer. From the
   * browser those look the same and the honest sentence covers both: the
   * lessons are not listed yet, and here is the way back. Not an empty page,
   * and not eight headings with nothing under them.
   */
  const nothing = !way.loading && !way.isLive;

  return (
    <main className="co" data-page="content">
      <section className="co-head co-wide">
        <h1>{t.content.heading}</h1>
        {/* No count is claimed while it is still being fetched: a figure
            that changes a moment later is worse than one that waits. */}
        {way.loading ? null : <p>{summary}</p>}
      </section>

      {way.loading ? (
        <WaitingRows />
      ) : nothing ? (
        <section className="co-empty co-wide">
          <h2>{t.content.empty.heading}</h2>
          <p>{t.content.empty.detail}</p>
          <Link className="cp-join" to={to("course")}>
            <span>{t.content.empty.back}</span>
            <i aria-hidden="true">
              <ArrowGlyph />
            </i>
          </Link>
        </section>
      ) : (
        <>
          <Modules modules={modules} />

          {/* Not drawn for a student who has the course: there is nothing
              left to sell him, and a green box asking him to join one he is
              already in reads as the site not knowing who he is. */}
          {enrolled ? null : (
            <div className="co-wide">
              <div className="co-join-box">
                <div>
                  <h2>{t.content.end.heading}</h2>
                  <p>{t.content.end.detail}</p>
                </div>
                <Link className="cp-join" to={payHref(lang)}>
                  <span>{t.content.end.join}</span>
                  <i aria-hidden="true">
                    <ArrowGlyph />
                  </i>
                </Link>
              </div>
            </div>
          )}
        </>
      )}
    </main>
  );
}

function ArrowGlyph() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 20 20"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M4 10h12M11.5 5.5 16 10l-4.5 4.5" />
    </svg>
  );
}
